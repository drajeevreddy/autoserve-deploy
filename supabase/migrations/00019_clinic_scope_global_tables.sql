-- ============================================================
-- Migration: 00019_clinic_scope_global_tables.sql
--
-- Closes the last three policies that used a bare role check without a tenant
-- predicate. 00017 fixed profiles / clinic_settings / activity_logs, but
-- lab_tests, auto_reminder_config and auto_reminder_logs still read
-- `public.is_admin()` on its own, so in a multi-clinic deployment any
-- clinic_admin could edit the shared test catalog and another clinic's
-- reminder configuration. (Found by re-running the tenant-isolation audit
-- procedure over the migration set.)
--
-- These tables are clinic-owned operational data, so they get the same
-- treatment as doctors/medicines: a clinic_id column, a default-on-insert
-- trigger, and policies gated on membership + role.
-- ============================================================

ALTER TABLE public.lab_tests            ADD COLUMN IF NOT EXISTS clinic_id uuid REFERENCES public.clinics(id);
ALTER TABLE public.auto_reminder_config ADD COLUMN IF NOT EXISTS clinic_id uuid REFERENCES public.clinics(id);
ALTER TABLE public.auto_reminder_logs   ADD COLUMN IF NOT EXISTS clinic_id uuid REFERENCES public.clinics(id);

-- Attribute existing rows to the only active clinic where that is unambiguous.
DO $$
DECLARE only_clinic uuid; moved int := 0; n int;
BEGIN
  IF (SELECT count(*) FROM public.clinics WHERE is_active) = 1 THEN
    SELECT id INTO only_clinic FROM public.clinics WHERE is_active;
    UPDATE public.lab_tests            SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT; moved := moved + n;
    UPDATE public.auto_reminder_config SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT; moved := moved + n;
    UPDATE public.auto_reminder_logs   SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT; moved := moved + n;
    RAISE NOTICE '00019: attributed % row(s) to the only clinic.', moved;
  ELSE
    RAISE NOTICE '00019: multiple clinics exist; existing rows left unattributed (super-admin only).';
  END IF;
END $$;

-- Default the tenant on insert. Non-raising: the cron writes with the service
-- role and has no session, so an unresolvable clinic must stay NULL rather than
-- abort the job.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['lab_tests','auto_reminder_config','auto_reminder_logs'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_clinic_id_before_insert ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER set_clinic_id_before_insert BEFORE INSERT ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION public.set_clinic_id_if_known()', t);
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_lab_tests_clinic ON public.lab_tests (clinic_id);
CREATE INDEX IF NOT EXISTS idx_auto_reminder_config_clinic ON public.auto_reminder_config (clinic_id);
CREATE INDEX IF NOT EXISTS idx_auto_reminder_logs_clinic ON public.auto_reminder_logs (clinic_id);

-- ---- lab_tests: clinic-scoped catalog --------------------------------
DROP POLICY IF EXISTS "Staff can view lab tests" ON public.lab_tests;
DROP POLICY IF EXISTS "Admins can manage lab tests" ON public.lab_tests;

CREATE POLICY "Staff can view lab tests in their clinic" ON public.lab_tests
  FOR SELECT TO authenticated
  USING (public.is_staff() AND clinic_id IS NOT NULL AND public.can_access_clinic(clinic_id));

CREATE POLICY "Admins can manage lab tests in their clinic" ON public.lab_tests
  FOR ALL TO authenticated
  USING (clinic_id IS NOT NULL AND public.can_access_clinic(clinic_id) AND public.is_admin())
  WITH CHECK (clinic_id IS NOT NULL AND public.can_access_clinic(clinic_id) AND public.is_admin());

-- ---- auto_reminder_config: one row per clinic ------------------------
DROP POLICY IF EXISTS "Admins can manage auto reminder config" ON public.auto_reminder_config;

CREATE POLICY "Clinic admins can manage their reminder config" ON public.auto_reminder_config
  FOR ALL TO authenticated
  USING (clinic_id IS NOT NULL AND public.can_access_clinic(clinic_id) AND public.is_admin())
  WITH CHECK (clinic_id IS NOT NULL AND public.can_access_clinic(clinic_id) AND public.is_admin());

-- ---- auto_reminder_logs: clinic-scoped run history -------------------
DROP POLICY IF EXISTS "Admins can view auto reminder logs" ON public.auto_reminder_logs;
DROP POLICY IF EXISTS "Admins can manage auto reminder logs" ON public.auto_reminder_logs;

CREATE POLICY "Clinic admins can view their reminder logs" ON public.auto_reminder_logs
  FOR SELECT TO authenticated
  USING (clinic_id IS NOT NULL AND public.can_access_clinic(clinic_id) AND public.is_admin());

CREATE POLICY "Clinic admins can manage their reminder logs" ON public.auto_reminder_logs
  FOR ALL TO authenticated
  USING (clinic_id IS NOT NULL AND public.can_access_clinic(clinic_id) AND public.is_admin())
  WITH CHECK (clinic_id IS NOT NULL AND public.can_access_clinic(clinic_id) AND public.is_admin());
