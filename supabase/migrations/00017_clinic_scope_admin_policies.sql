-- ============================================================
-- Migration: 00017_clinic_scope_admin_policies.sql
--
-- Follow-up to 00016. The audit brief's rule was "a role is not a tenant",
-- but 00016 still used `public.is_admin()` (role IN ('super_admin',
-- 'clinic_admin')) as a *standalone* predicate in several policies. Because
-- is_admin() has no clinic in it, any clinic_admin - including one with no
-- clinic membership at all - could read other tenants' rows:
--
--   * activity_logs : every row in the table (verified live: 18 rows,
--                     including legacy rows from other applications).
--   * profiles      : every account in every clinic (verified live: 6
--                     profiles incl. other tenants' super_admin).
--   * clinic_settings: the settings row AND its plaintext nvidia_api_key
--                     (verified live: key readable by a clinic_admin).
--
-- This migration gives activity_logs and clinic_settings a tenant column and
-- makes every remaining admin predicate clinic-scoped, so a role only ever
-- grants authority *inside* a clinic the caller is actually a member of.
-- ============================================================

-- ============================================================
-- 1. activity_logs gets a real tenant column
-- ============================================================

ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS clinic_id uuid REFERENCES public.clinics(id);

-- Attribute what we safely can: rows authored by a known staff member inherit
-- that member's primary clinic. Rows with no actor (legacy/system) stay NULL
-- and are therefore visible only to a super admin, which is the correct
-- default for an unattributable audit row.
UPDATE public.activity_logs al
   SET clinic_id = sub.clinic_id
  FROM (
    SELECT DISTINCT ON (cs.user_id) cs.user_id, cs.clinic_id
      FROM public.clinic_staff cs
     WHERE cs.clinic_id IS NOT NULL
     ORDER BY cs.user_id, cs.is_primary DESC, cs.created_at ASC
  ) sub
 WHERE al.clinic_id IS NULL
   AND al.user_id IS NOT NULL
   AND al.user_id = sub.user_id;

-- If the deployment has exactly one clinic, the remaining rows belong to it.
DO $$
DECLARE only_clinic uuid; moved int;
BEGIN
  IF (SELECT count(*) FROM public.clinics WHERE is_active) = 1 THEN
    SELECT id INTO only_clinic FROM public.clinics WHERE is_active;
    UPDATE public.activity_logs SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    GET DIAGNOSTICS moved = ROW_COUNT;
    RAISE NOTICE '00017: attributed % activity_logs row(s) to the only clinic.', moved;
  END IF;
END $$;

-- Non-raising companion to set_clinic_id(): cron writes have no session, so an
-- unresolvable clinic must leave the column NULL rather than abort the job.
CREATE OR REPLACE FUNCTION public.set_clinic_id_if_known()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.clinic_id IS NULL THEN
    NEW.clinic_id := public.current_clinic_id();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_clinic_id_before_insert ON public.activity_logs;
CREATE TRIGGER set_clinic_id_before_insert
  BEFORE INSERT ON public.activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.set_clinic_id_if_known();

CREATE INDEX IF NOT EXISTS idx_activity_logs_clinic ON public.activity_logs (clinic_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user ON public.activity_logs (user_id);

DROP POLICY IF EXISTS "Staff can read activity logs in their clinic" ON public.activity_logs;
CREATE POLICY "Staff can read activity logs in their clinic" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin()
    OR user_id = auth.uid()
    OR (clinic_id IS NOT NULL AND public.is_clinic_member(clinic_id))
  );

DROP POLICY IF EXISTS "Authenticated can append activity logs" ON public.activity_logs;
CREATE POLICY "Authenticated can append activity logs" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (clinic_id IS NULL OR public.is_super_admin() OR public.is_clinic_member(clinic_id))
  );

-- ============================================================
-- 2. profiles: an admin sees/manages staff of their own clinic only
-- ============================================================

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admins can manage profiles" ON public.profiles;

CREATE POLICY "Admins can view profiles in their clinic" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.clinic_staff cs
      WHERE cs.user_id = profiles.id
        AND public.is_clinic_member(cs.clinic_id)
    )
  );

-- NOTE: no admin write policy on profiles. Role changes are privilege changes,
-- so they stay out of reach of RLS entirely (server-side / super admin only)
-- rather than letting a clinic_admin promote an account to super_admin.

-- ============================================================
-- 3. clinic_settings gets a tenant column (it stores the NVIDIA key)
-- ============================================================

ALTER TABLE public.clinic_settings
  ADD COLUMN IF NOT EXISTS clinic_id uuid REFERENCES public.clinics(id);

DO $$
DECLARE only_clinic uuid;
BEGIN
  IF (SELECT count(*) FROM public.clinics WHERE is_active) = 1 THEN
    SELECT id INTO only_clinic FROM public.clinics WHERE is_active;
    UPDATE public.clinic_settings SET clinic_id = only_clinic WHERE clinic_id IS NULL;
  END IF;
END $$;

DROP TRIGGER IF EXISTS set_clinic_id_before_insert ON public.clinic_settings;
CREATE TRIGGER set_clinic_id_before_insert
  BEFORE INSERT ON public.clinic_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_clinic_id_if_known();

CREATE INDEX IF NOT EXISTS idx_clinic_settings_clinic ON public.clinic_settings (clinic_id);

DROP POLICY IF EXISTS "Admins can view clinic settings" ON public.clinic_settings;
DROP POLICY IF EXISTS "Admins can manage clinic settings" ON public.clinic_settings;

CREATE POLICY "Clinic admins can view their clinic settings" ON public.clinic_settings
  FOR SELECT TO authenticated
  USING (
    public.is_super_admin()
    OR (
      clinic_id IS NOT NULL
      AND public.user_role() = 'clinic_admin'
      AND public.is_clinic_member(clinic_id)
    )
  );

CREATE POLICY "Clinic admins can manage their clinic settings" ON public.clinic_settings
  FOR ALL TO authenticated
  USING (
    public.is_super_admin()
    OR (
      clinic_id IS NOT NULL
      AND public.user_role() = 'clinic_admin'
      AND public.is_clinic_member(clinic_id)
    )
  )
  WITH CHECK (
    public.is_super_admin()
    OR (
      clinic_id IS NOT NULL
      AND public.user_role() = 'clinic_admin'
      AND public.is_clinic_member(clinic_id)
    )
  );

-- ============================================================
-- 4. Repair: staff accounts with no clinic membership
--
-- 00016 made clinic membership load-bearing, but accounts created before it
-- (e.g. the original clinic_admin) have no clinic_staff row, so under RLS they
-- legitimately see nothing at all. When the deployment has exactly one clinic
-- there is no ambiguity about where they belong, so link them. With more than
-- one clinic this is left alone on purpose - guessing would hand someone
-- another tenant's data.
-- ============================================================

DO $$
DECLARE linked int;
BEGIN
  IF (SELECT count(*) FROM public.clinics WHERE is_active) = 1 THEN
    INSERT INTO public.clinic_staff (clinic_id, user_id, role, is_primary)
    SELECT c.id, p.id, p.role, true
      FROM public.profiles p
      CROSS JOIN (SELECT id FROM public.clinics WHERE is_active LIMIT 1) c
     WHERE p.role <> 'patient'
       AND NOT EXISTS (SELECT 1 FROM public.clinic_staff cs WHERE cs.user_id = p.id);
    GET DIAGNOSTICS linked = ROW_COUNT;
    RAISE NOTICE '00017: linked % staff account(s) to the only clinic.', linked;
  ELSE
    RAISE NOTICE '00017: multiple clinics exist; staff without a clinic_staff row were left unassigned.';
  END IF;
END $$;
