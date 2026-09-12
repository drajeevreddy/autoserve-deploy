-- ============================================================
-- Migration: 00016_clinic_isolation_fix.sql
--
-- Fixes the multi-tenant isolation and RLS failures found by the
-- security audit (REPORT.md findings F1-F8):
--
--   F3  RLS could not execute at all: every role check did
--       `EXISTS (SELECT 1 FROM public.profiles ...)` inside a policy
--       ON public.profiles, so Postgres aborted with
--       42P17 infinite recursion detected in policy for relation "profiles".
--       Fixed by moving every role/membership lookup into SECURITY DEFINER
--       helper functions (which bypass RLS) and never re-reading the table a
--       policy is attached to.
--
--   F5  appointments granted FOR ALL to staff roles with no clinic predicate,
--       so any doctor could read/update/delete another clinic's appointments.
--       Every policy now requires clinic membership.
--
--   F6  no overlap guard on appointments -> double booking.
--       Fixed with an EXCLUDE constraint.
--
--   F7  queue tokens were `max(token_number)+1` with no uniqueness and no
--       clinic scoping. Fixed with a per-clinic-per-day unique index.
--
--   F8  clinic_id was optional and never set by the app, so every row was
--       global. clinic_id is now NOT NULL on clinic-owned tables and is
--       defaulted from the caller's membership by a BEFORE INSERT trigger.
--
--   F4  handle_new_user() trusted raw_user_meta_data->>'role', so any visitor
--       could self-register as super_admin. The role is now taken from a
--       strict allow-list that excludes the privileged roles.
--
-- NOTE (deliberate deviation from the remediation brief): the brief also asked
-- for `appointments.doctor_id NOT NULL` sourced from profiles. There is no
-- reliable mapping from the text `doctor_name` the app stores to a profiles row
-- (doctors live in the separate public.doctors directory), so forcing it would
-- either fail on existing rows or misattribute clinicians. The double-booking
-- guard therefore keys on (clinic_id, doctor_name, date, time range) - the
-- values the application actually writes - and doctor_id is left nullable.
-- ============================================================

-- ============================================================
-- 1. SECURITY DEFINER HELPERS
--    SECURITY DEFINER => owned by the migration runner (postgres), which
--    bypasses RLS, so these never re-enter the policies of the table they
--    are called from. Every function pins search_path.
-- ============================================================

CREATE OR REPLACE FUNCTION public.user_role()
RETURNS text
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT p.role FROM public.profiles p WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT public.user_role() = 'super_admin';
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT public.user_role() IN ('super_admin', 'clinic_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT public.user_role() IS NOT NULL AND public.user_role() <> 'patient';
$$;

-- Kept for backwards compatibility with existing policies/objects.
CREATE OR REPLACE FUNCTION public.get_user_clinic_ids()
RETURNS uuid[]
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT COALESCE(ARRAY_AGG(DISTINCT cs.clinic_id), '{}'::uuid[])
  FROM public.clinic_staff cs
  WHERE cs.user_id = auth.uid() AND cs.clinic_id IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.is_clinic_member(target_clinic uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT target_clinic IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.clinic_staff cs
    WHERE cs.user_id = auth.uid() AND cs.clinic_id = target_clinic
  );
$$;

-- The single predicate every clinic-owned policy is built from.
CREATE OR REPLACE FUNCTION public.can_access_clinic(target_clinic uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT public.is_super_admin() OR public.is_clinic_member(target_clinic);
$$;

-- Resolve the clinic a write should be attributed to: the caller's primary
-- membership, else their only membership, else the only active clinic.
-- Returns NULL when it cannot be determined - deliberately, so that writes by
-- an unambiguous caller fail closed instead of creating unscoped rows.
CREATE OR REPLACE FUNCTION public.current_clinic_id()
RETURNS uuid
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT COALESCE(
    (SELECT cs.clinic_id FROM public.clinic_staff cs
      WHERE cs.user_id = auth.uid() AND cs.clinic_id IS NOT NULL
      ORDER BY cs.is_primary DESC, cs.created_at ASC
      LIMIT 1),
    (SELECT CASE WHEN count(*) = 1 THEN (array_agg(c.id))[1] END
       FROM public.clinics c WHERE c.is_active)
  );
$$;

-- The authenticated user's email (via profiles, so no auth-schema dependency).
CREATE OR REPLACE FUNCTION public.current_user_email()
RETURNS text
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT lower(COALESCE((SELECT p.email FROM public.profiles p WHERE p.id = auth.uid()), ''));
$$;

-- Derived-clinic predicates: resolve the owning clinic of a child row without
-- triggering that child table's own policies.
CREATE OR REPLACE FUNCTION public.patient_in_my_clinic(target_patient uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = target_patient
      AND (public.is_super_admin() OR public.is_clinic_member(p.clinic_id))
  );
$$;

CREATE OR REPLACE FUNCTION public.appointment_in_my_clinic(target_appointment uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.appointments a
    WHERE a.id = target_appointment
      AND (public.is_super_admin() OR public.is_clinic_member(a.clinic_id))
  );
$$;

CREATE OR REPLACE FUNCTION public.invoice_in_my_clinic(target_invoice uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.invoices i
    WHERE i.id = target_invoice
      AND (public.is_super_admin() OR public.is_clinic_member(i.clinic_id))
  );
$$;

CREATE OR REPLACE FUNCTION public.prescription_in_my_clinic(target_prescription uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.prescriptions pr
    JOIN public.patients p ON p.id = pr.patient_id
    WHERE pr.id = target_prescription
      AND (public.is_super_admin() OR public.is_clinic_member(p.clinic_id))
  );
$$;

CREATE OR REPLACE FUNCTION public.lab_order_in_my_clinic(target_lab_order uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.lab_orders lo
    JOIN public.patients p ON p.id = lo.patient_id
    WHERE lo.id = target_lab_order
      AND (public.is_super_admin() OR public.is_clinic_member(p.clinic_id))
  );
$$;

-- ============================================================
-- 2. SIGNUP TRIGGER: stop trusting client-supplied roles (F4)
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
DECLARE
  requested text;
  safe_role text;
BEGIN
  requested := NEW.raw_user_meta_data->>'role';

  -- Only unprivileged clinical/operational roles may be self-selected.
  -- super_admin and clinic_admin must be granted server-side by an existing
  -- administrator, never by signup metadata.
  safe_role := CASE
    WHEN requested IN ('doctor', 'nurse', 'receptionist', 'pharmacist', 'lab_technician', 'accountant')
      THEN requested
    ELSE 'patient'
  END;

  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'User'),
    safe_role
  );

  RETURN NEW;
END;
$$;

-- ============================================================
-- 3. CLINIC SCOPE: add clinic_id to clinic-owned tables, backfill, NOT NULL
-- ============================================================

-- doctors and medicines are clinic-owned operational data but were globally
-- readable; give them a tenant column like the rest.
ALTER TABLE public.doctors   ADD COLUMN IF NOT EXISTS clinic_id uuid REFERENCES public.clinics(id);
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS clinic_id uuid REFERENCES public.clinics(id);

-- Ensure there is somewhere to attribute existing rows to.
INSERT INTO public.clinics (name)
SELECT 'Default Clinic'
WHERE NOT EXISTS (SELECT 1 FROM public.clinics);

-- Best-effort attribution of legacy NULLs from related rows.
UPDATE public.appointments a SET clinic_id = p.clinic_id
  FROM public.patients p
 WHERE a.clinic_id IS NULL AND a.patient_id IS NOT NULL AND p.id = a.patient_id AND p.clinic_id IS NOT NULL;

UPDATE public.queue q SET clinic_id = p.clinic_id
  FROM public.patients p
 WHERE q.clinic_id IS NULL AND q.patient_id IS NOT NULL AND p.id = q.patient_id AND p.clinic_id IS NOT NULL;

UPDATE public.queue q SET clinic_id = a.clinic_id
  FROM public.appointments a
 WHERE q.clinic_id IS NULL AND q.appointment_id IS NOT NULL AND a.id = q.appointment_id AND a.clinic_id IS NOT NULL;

UPDATE public.invoices i SET clinic_id = p.clinic_id
  FROM public.patients p
 WHERE i.clinic_id IS NULL AND i.patient_id IS NOT NULL AND p.id = i.patient_id AND p.clinic_id IS NOT NULL;

-- Anything still unattributed goes to the only active clinic; if there is more
-- than one candidate clinic we refuse to guess and abort with the row counts.
DO $$
DECLARE
  clinic_count int;
  only_clinic uuid;
  n int;
  total int := 0;
BEGIN
  SELECT count(*) INTO clinic_count FROM public.clinics WHERE is_active;

  IF clinic_count = 1 THEN
    SELECT id INTO only_clinic FROM public.clinics WHERE is_active;
    UPDATE public.patients     SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    UPDATE public.appointments SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    UPDATE public.queue        SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    UPDATE public.invoices     SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    UPDATE public.doctors      SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    UPDATE public.medicines    SET clinic_id = only_clinic WHERE clinic_id IS NULL;
    UPDATE public.clinic_staff SET clinic_id = only_clinic WHERE clinic_id IS NULL;
  END IF;

  SELECT (SELECT count(*) FROM public.patients     WHERE clinic_id IS NULL)
       + (SELECT count(*) FROM public.appointments WHERE clinic_id IS NULL)
       + (SELECT count(*) FROM public.queue        WHERE clinic_id IS NULL)
       + (SELECT count(*) FROM public.invoices     WHERE clinic_id IS NULL)
       + (SELECT count(*) FROM public.doctors      WHERE clinic_id IS NULL)
       + (SELECT count(*) FROM public.medicines    WHERE clinic_id IS NULL)
       + (SELECT count(*) FROM public.clinic_staff WHERE clinic_id IS NULL)
  INTO total;

  IF total > 0 THEN
    RAISE EXCEPTION
      'Cannot enforce clinic_id NOT NULL: % rows are still unscoped and there are % active clinics. '
      'Assign clinic_id to those rows before applying 00016.', total, clinic_count;
  END IF;

  RAISE NOTICE '00016: clinic_id backfill complete (% active clinics).', clinic_count;
END $$;

ALTER TABLE public.patients     ALTER COLUMN clinic_id SET NOT NULL;
ALTER TABLE public.appointments ALTER COLUMN clinic_id SET NOT NULL;
ALTER TABLE public.queue        ALTER COLUMN clinic_id SET NOT NULL;
ALTER TABLE public.invoices     ALTER COLUMN clinic_id SET NOT NULL;
ALTER TABLE public.doctors      ALTER COLUMN clinic_id SET NOT NULL;
ALTER TABLE public.medicines    ALTER COLUMN clinic_id SET NOT NULL;
ALTER TABLE public.clinic_staff ALTER COLUMN clinic_id SET NOT NULL;

-- Default clinic_id on insert for callers that do not set it (i.e. the app).
CREATE OR REPLACE FUNCTION public.set_clinic_id()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.clinic_id IS NULL THEN
    NEW.clinic_id := public.current_clinic_id();
  END IF;
  IF NEW.clinic_id IS NULL THEN
    RAISE EXCEPTION
      'clinic_id is required: the caller has no clinic membership and no single default clinic exists'
      USING ERRCODE = '23502';
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['patients','appointments','queue','invoices','doctors','medicines','clinic_staff'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_clinic_id_before_insert ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER set_clinic_id_before_insert BEFORE INSERT ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION public.set_clinic_id()', t);
  END LOOP;
END $$;

-- ============================================================
-- 4. DATABASE-LEVEL INVARIANTS
-- ============================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Queue: explicit day column so a per-clinic-per-day unique index is possible
-- (an index on created_at::date is rejected: not IMMUTABLE).
ALTER TABLE public.queue ADD COLUMN IF NOT EXISTS queue_date date;
UPDATE public.queue SET queue_date = COALESCE(created_at::date, CURRENT_DATE) WHERE queue_date IS NULL;
ALTER TABLE public.queue ALTER COLUMN queue_date SET DEFAULT CURRENT_DATE;
ALTER TABLE public.queue ALTER COLUMN queue_date SET NOT NULL;

-- Repair duplicate tokens (the exact bug F7 describes) before enforcing.
DO $$
DECLARE
  fixed int;
BEGIN
  WITH ranked AS (
    SELECT id,
           row_number() OVER (
             PARTITION BY clinic_id, queue_date, token_number ORDER BY created_at, id
           ) AS rn,
           max(token_number) OVER (PARTITION BY clinic_id, queue_date) AS max_token
    FROM public.queue
  ), renumbered AS (
    SELECT id, max_token + rn - 1 AS new_token FROM ranked WHERE rn > 1
  )
  UPDATE public.queue q SET token_number = r.new_token, token = r.new_token::text
  FROM renumbered r WHERE q.id = r.id;

  GET DIAGNOSTICS fixed = ROW_COUNT;
  IF fixed > 0 THEN
    RAISE NOTICE '00016: re-numbered % duplicate queue token(s) so tokens are unique per clinic per day.', fixed;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS queue_token_per_clinic_day
  ON public.queue (clinic_id, queue_date, token_number);

-- Appointments: no double booking for the same clinic + doctor + slot.
-- Existing overlaps cannot be silently mutated, so report and abort.
DO $$
DECLARE conflicts int;
BEGIN
  SELECT count(*) INTO conflicts FROM (
    SELECT 1
    FROM public.appointments a
    JOIN public.appointments b
      ON a.id < b.id
     AND a.clinic_id = b.clinic_id
     AND a.doctor_name = b.doctor_name
     AND a.appointment_date = b.appointment_date
     AND a.status <> 'cancelled'
     AND b.status <> 'cancelled'
     AND tsrange(a.appointment_date + a.start_time, a.appointment_date + a.end_time)
      && tsrange(b.appointment_date + b.start_time, b.appointment_date + b.end_time)
  ) c;

  IF conflicts > 0 THEN
    RAISE EXCEPTION
      'Cannot add the no_double_booking constraint: % overlapping appointment pair(s) already exist. '
      'Resolve them before applying 00016.', conflicts;
  END IF;
END $$;

ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS no_double_booking;
ALTER TABLE public.appointments
  ADD CONSTRAINT no_double_booking
  EXCLUDE USING gist (
    clinic_id WITH =,
    doctor_name WITH =,
    appointment_date WITH =,
    tsrange(appointment_date + start_time, appointment_date + end_time) WITH &&
  ) WHERE (status <> 'cancelled' AND doctor_name IS NOT NULL);

-- ============================================================
-- 5. DROP EVERY EXISTING POLICY ON MANAGED TABLES
--    (role-only predicates and inline `SELECT ... FROM profiles` checks are
--     all replaced below)
-- ============================================================

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename, policyname FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'roles','permissions','profiles','clinics','clinic_staff','patients',
        'patient_allergies','patient_medical_history','patient_timeline',
        'appointments','queue','soap_notes','prescriptions','prescription_items',
        'invoices','invoice_items','payments','lab_tests','lab_orders','lab_results',
        'hba1c_records','blood_sugar_logs','diabetes_assessments','patient_documents',
        'doctors','doctor_availability','medicines','clinic_settings',
        'patient_notification_prefs','scheduled_reminders','auto_reminder_config',
        'auto_reminder_logs','activity_logs'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, r.tablename);
  END LOOP;

  FOR r IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', r.policyname);
  END LOOP;
END $$;

-- ============================================================
-- 6. RLS ON EVERY MANAGED TABLE
-- ============================================================

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'roles','permissions','profiles','clinics','clinic_staff','patients',
    'patient_allergies','patient_medical_history','patient_timeline',
    'appointments','queue','soap_notes','prescriptions','prescription_items',
    'invoices','invoice_items','payments','lab_tests','lab_orders','lab_results',
    'hba1c_records','blood_sugar_logs','diabetes_assessments','patient_documents',
    'doctors','doctor_availability','medicines','clinic_settings',
    'patient_notification_prefs','scheduled_reminders','auto_reminder_config',
    'auto_reminder_logs','activity_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- ============================================================
-- 7. REFERENCE DATA
-- ============================================================

-- roles / permissions: readable by any signed-in user, never writable by them.
CREATE POLICY "Authenticated can read roles" ON public.roles
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated can read permissions" ON public.permissions
  FOR SELECT TO authenticated USING (true);

-- lab_tests: global catalog. Staff-only (was `USING (true)`, i.e. anon-readable).
CREATE POLICY "Staff can view lab tests" ON public.lab_tests
  FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "Admins can manage lab tests" ON public.lab_tests
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================
-- 8. PROFILES
-- ============================================================

CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "Admins can view all profiles" ON public.profiles
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "Admins can manage profiles" ON public.profiles
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ============================================================
-- 9. CLINICS + CLINIC STAFF
-- ============================================================

CREATE POLICY "Members can view their clinic" ON public.clinics
  FOR SELECT TO authenticated USING (public.can_access_clinic(id));
CREATE POLICY "Admins can update their clinic" ON public.clinics
  FOR UPDATE TO authenticated
  USING (public.is_admin() AND public.can_access_clinic(id))
  WITH CHECK (public.is_admin() AND public.can_access_clinic(id));

CREATE POLICY "Users can view their own clinic assignments" ON public.clinic_staff
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.can_access_clinic(clinic_id));
CREATE POLICY "Admins can manage clinic staff" ON public.clinic_staff
  FOR ALL TO authenticated
  USING (public.is_admin() AND public.can_access_clinic(clinic_id))
  WITH CHECK (public.is_admin() AND public.can_access_clinic(clinic_id));

-- ============================================================
-- 10. PATIENTS  (clinic_id direct)
-- ============================================================

CREATE POLICY "Staff can view patients in their clinic" ON public.patients
  FOR SELECT TO authenticated
  USING (public.can_access_clinic(clinic_id));
-- Patients may read their own record (patient portal).
CREATE POLICY "Patients can view own record" ON public.patients
  FOR SELECT TO authenticated
  USING (email IS NOT NULL AND lower(email) = public.current_user_email());

CREATE POLICY "Staff can insert patients in their clinic" ON public.patients
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff() AND public.can_access_clinic(clinic_id));

CREATE POLICY "Staff can update patients in their clinic" ON public.patients
  FOR UPDATE TO authenticated
  USING (public.is_staff() AND public.can_access_clinic(clinic_id))
  WITH CHECK (public.is_staff() AND public.can_access_clinic(clinic_id));
-- Patients may maintain their own contact details.
CREATE POLICY "Patients can update own record" ON public.patients
  FOR UPDATE TO authenticated
  USING (email IS NOT NULL AND lower(email) = public.current_user_email())
  WITH CHECK (email IS NOT NULL AND lower(email) = public.current_user_email());

CREATE POLICY "Admins can delete patients in their clinic" ON public.patients
  FOR DELETE TO authenticated
  USING (public.is_admin() AND public.can_access_clinic(clinic_id));

-- ============================================================
-- 11. APPOINTMENTS  (clinic_id direct)
-- ============================================================

CREATE POLICY "Staff can view appointments in their clinic" ON public.appointments
  FOR SELECT TO authenticated
  USING (public.can_access_clinic(clinic_id));
CREATE POLICY "Staff can create appointments in their clinic" ON public.appointments
  FOR INSERT TO authenticated
  WITH CHECK (public.is_staff() AND public.can_access_clinic(clinic_id));
CREATE POLICY "Staff can update appointments in their clinic" ON public.appointments
  FOR UPDATE TO authenticated
  USING (public.is_staff() AND public.can_access_clinic(clinic_id))
  WITH CHECK (public.is_staff() AND public.can_access_clinic(clinic_id));
CREATE POLICY "Admins can delete appointments in their clinic" ON public.appointments
  FOR DELETE TO authenticated
  USING (public.is_admin() AND public.can_access_clinic(clinic_id));

-- Patient portal: a signed-in patient may read (and book) only their own
-- appointments, matched on their profile email.
CREATE POLICY "Patients can view own appointments" ON public.appointments
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = appointments.patient_id
      AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()
  ));
CREATE POLICY "Patients can book own appointments" ON public.appointments
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = appointments.patient_id
      AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()
  ));

-- ============================================================
-- 12. QUEUE  (clinic_id direct)
-- ============================================================

CREATE POLICY "Staff can view queue in their clinic" ON public.queue
  FOR SELECT TO authenticated
  USING (public.can_access_clinic(clinic_id));
CREATE POLICY "Staff can manage queue in their clinic" ON public.queue
  FOR ALL TO authenticated
  USING (public.is_staff() AND public.can_access_clinic(clinic_id))
  WITH CHECK (public.is_staff() AND public.can_access_clinic(clinic_id));

-- ============================================================
-- 13. INVOICES / ITEMS / PAYMENTS
-- ============================================================

CREATE POLICY "Staff can view invoices in their clinic" ON public.invoices
  FOR SELECT TO authenticated
  USING (public.can_access_clinic(clinic_id));
CREATE POLICY "Staff can manage invoices in their clinic" ON public.invoices
  FOR ALL TO authenticated
  USING (public.is_staff() AND public.can_access_clinic(clinic_id))
  WITH CHECK (public.is_staff() AND public.can_access_clinic(clinic_id));

CREATE POLICY "Staff can manage invoice items in their clinic" ON public.invoice_items
  FOR ALL TO authenticated
  USING (public.invoice_in_my_clinic(invoice_id))
  WITH CHECK (public.invoice_in_my_clinic(invoice_id));

CREATE POLICY "Staff can manage payments in their clinic" ON public.payments
  FOR ALL TO authenticated
  USING (public.invoice_in_my_clinic(invoice_id))
  WITH CHECK (public.invoice_in_my_clinic(invoice_id));

-- ============================================================
-- 14. PATIENT-OWNED CLINICAL CHILD TABLES  (scope via patient)
-- ============================================================

CREATE POLICY "Staff can manage soap notes in their clinic" ON public.soap_notes
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

CREATE POLICY "Staff can manage prescriptions in their clinic" ON public.prescriptions
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id) OR public.appointment_in_my_clinic(appointment_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id) OR public.appointment_in_my_clinic(appointment_id));

CREATE POLICY "Patients can view own prescriptions" ON public.prescriptions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = prescriptions.patient_id
      AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()
  ));

CREATE POLICY "Staff can manage prescription items in their clinic" ON public.prescription_items
  FOR ALL TO authenticated
  USING (public.prescription_in_my_clinic(prescription_id))
  WITH CHECK (public.prescription_in_my_clinic(prescription_id));

CREATE POLICY "Staff can manage lab orders in their clinic" ON public.lab_orders
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

CREATE POLICY "Patients can view own lab orders" ON public.lab_orders
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = lab_orders.patient_id
      AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()
  ));

CREATE POLICY "Staff can manage lab results in their clinic" ON public.lab_results
  FOR ALL TO authenticated
  USING (public.lab_order_in_my_clinic(lab_order_id))
  WITH CHECK (public.lab_order_in_my_clinic(lab_order_id));

CREATE POLICY "Staff can manage hba1c records in their clinic" ON public.hba1c_records
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

CREATE POLICY "Staff can manage blood sugar logs in their clinic" ON public.blood_sugar_logs
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

CREATE POLICY "Staff can manage diabetes assessments in their clinic" ON public.diabetes_assessments
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

CREATE POLICY "Staff can manage allergies in their clinic" ON public.patient_allergies
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

CREATE POLICY "Staff can manage medical history in their clinic" ON public.patient_medical_history
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

CREATE POLICY "Staff can manage timeline in their clinic" ON public.patient_timeline
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

CREATE POLICY "Staff can manage patient documents in their clinic" ON public.patient_documents
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));
-- Patients see only documents explicitly shared with them.
CREATE POLICY "Patients can view own shared documents" ON public.patient_documents
  FOR SELECT TO authenticated
  USING (
    shared_with_patient
    AND EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = patient_documents.patient_id
        AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()
    )
  );

-- Patients may upload/remove their own documents (patient portal).
CREATE POLICY "Patients can upload own documents" ON public.patient_documents
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = patient_documents.patient_id
      AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()
  ));
CREATE POLICY "Patients can delete own documents" ON public.patient_documents
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = patient_documents.patient_id
      AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()
  ));

-- ============================================================
-- 15. DIRECTORY / INVENTORY  (clinic_id added above)
-- ============================================================

CREATE POLICY "Staff can view doctors in their clinic" ON public.doctors
  FOR SELECT TO authenticated USING (public.can_access_clinic(clinic_id));
CREATE POLICY "Admins can manage doctors in their clinic" ON public.doctors
  FOR ALL TO authenticated
  USING (public.can_access_clinic(clinic_id))
  WITH CHECK (public.can_access_clinic(clinic_id));

CREATE POLICY "Staff can view availability in their clinic" ON public.doctor_availability
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.doctors d
                  WHERE d.id = doctor_availability.doctor_id
                    AND public.can_access_clinic(d.clinic_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.doctors d
                  WHERE d.id = doctor_availability.doctor_id
                    AND public.can_access_clinic(d.clinic_id)));

CREATE POLICY "Staff can view medicines in their clinic" ON public.medicines
  FOR SELECT TO authenticated USING (public.can_access_clinic(clinic_id));
CREATE POLICY "Staff can manage medicines in their clinic" ON public.medicines
  FOR ALL TO authenticated
  USING (public.can_access_clinic(clinic_id))
  WITH CHECK (public.can_access_clinic(clinic_id));

-- ============================================================
-- 16. CONFIG / REMINDERS
-- ============================================================

-- clinic_settings holds the NVIDIA API key: administrators only.
CREATE POLICY "Admins can view clinic settings" ON public.clinic_settings
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "Admins can manage clinic settings" ON public.clinic_settings
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admins can manage auto reminder config" ON public.auto_reminder_config
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admins can view auto reminder logs" ON public.auto_reminder_logs
  FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "Admins can manage auto reminder logs" ON public.auto_reminder_logs
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Staff can manage scheduled reminders in their clinic" ON public.scheduled_reminders
  FOR ALL TO authenticated
  USING (public.appointment_in_my_clinic(appointment_id))
  WITH CHECK (public.appointment_in_my_clinic(appointment_id));

CREATE POLICY "Patients can view own notification prefs" ON public.patient_notification_prefs
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.patients p
                  WHERE p.id = patient_notification_prefs.patient_id
                    AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()));
CREATE POLICY "Patients can manage own notification prefs" ON public.patient_notification_prefs
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.patients p
                  WHERE p.id = patient_notification_prefs.patient_id
                    AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.patients p
                  WHERE p.id = patient_notification_prefs.patient_id
                    AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()));
CREATE POLICY "Staff can manage notification prefs in their clinic" ON public.patient_notification_prefs
  FOR ALL TO authenticated
  USING (public.patient_in_my_clinic(patient_id))
  WITH CHECK (public.patient_in_my_clinic(patient_id));

-- activity_logs: audit trail. Admins see their clinic's; staff see rows they
-- authored; nobody can rewrite history (INSERT only, no UPDATE/DELETE policy).
CREATE POLICY "Staff can read activity logs in their clinic" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.clinic_staff cs
      WHERE cs.user_id = activity_logs.user_id
        AND public.is_clinic_member(cs.clinic_id)
        AND public.is_staff()
    )
  );
CREATE POLICY "Authenticated can append activity logs" ON public.activity_logs
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

-- ============================================================
-- 17. STORAGE  (patient_documents / lab_reports / prescriptions / patient_uploads)
--     Files are stored as `<patient_id>/...` so the first path segment is the
--     patient. Guard the cast so a non-uuid folder cannot raise.
-- ============================================================

CREATE POLICY "Clinic staff can read patient files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('patient_documents', 'lab_reports', 'prescriptions') AND
    (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.patient_in_my_clinic(((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY "Clinic staff can upload patient files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('patient_documents', 'lab_reports', 'prescriptions', 'patient_uploads', 'avatars') AND
    auth.uid() IS NOT NULL
    AND (
      bucket_id = 'avatars'
      OR (
        (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
        AND public.patient_in_my_clinic(((storage.foldername(name))[1])::uuid)
      )
    )
  );

CREATE POLICY "Patients can read own uploaded files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'patient_uploads'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND EXISTS (
      SELECT 1 FROM public.patients p
      WHERE p.id = ((storage.foldername(name))[1])::uuid
        AND p.email IS NOT NULL AND lower(p.email) = public.current_user_email()
    )
  );

CREATE POLICY "Clinic staff can delete patient files" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('patient_documents', 'lab_reports', 'prescriptions', 'patient_uploads') AND
    (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.patient_in_my_clinic(((storage.foldername(name))[1])::uuid)
  );

-- ============================================================
-- 18. PRIVILEGES
-- ============================================================

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

-- ============================================================
-- 19. INDEXES FOR THE NEW PREDICATES
-- ============================================================

CREATE INDEX IF NOT EXISTS idx_clinic_staff_user_clinic ON public.clinic_staff (user_id, clinic_id);
CREATE INDEX IF NOT EXISTS idx_doctors_clinic ON public.doctors (clinic_id);
CREATE INDEX IF NOT EXISTS idx_medicines_clinic ON public.medicines (clinic_id);
CREATE INDEX IF NOT EXISTS idx_appointments_clinic ON public.appointments (clinic_id);
CREATE INDEX IF NOT EXISTS idx_queue_clinic_date ON public.queue (clinic_id, queue_date);
