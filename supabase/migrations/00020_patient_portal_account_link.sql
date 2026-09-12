-- ============================================================
-- Migration: 00020_patient_portal_account_link.sql
--
-- Patient self-access was bound to `patients.email` - a value typed by
-- reception staff and never verified. Anyone who controlled that email address
-- could sign up and read that patient's record (appointments, labs,
-- prescriptions, documents). A typo was enough to hand one person another
-- person's medical history.
--
-- Self-access is now bound to an explicit, administrator-created link between
-- the patient row and a real auth account:
--
--     patients.auth_user_id -> auth.users(id)
--
-- Nothing is linked automatically: staff must attach the account on the patient
-- record. Existing rows are deliberately left unlinked so the old email-matched
-- access cannot survive the migration.
-- ============================================================

ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- One patient record per account.
CREATE UNIQUE INDEX IF NOT EXISTS patients_auth_user_id_key
  ON public.patients (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_patients_auth_user ON public.patients (auth_user_id);

-- Resolve "is this patient the caller?" without re-entering the patients
-- policies from a policy attached to patients (42P17).
CREATE OR REPLACE FUNCTION public.patient_is_me(target_patient uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.patients p
    WHERE p.id = target_patient
      AND p.auth_user_id IS NOT NULL
      AND p.auth_user_id = auth.uid()
  );
$$;

GRANT EXECUTE ON FUNCTION public.patient_is_me(uuid) TO authenticated, service_role;

-- ============================================================
-- Rewrite every patient self-access policy (email -> account link)
-- ============================================================

-- patients ---------------------------------------------------
DROP POLICY IF EXISTS "Patients can view own record" ON public.patients;
CREATE POLICY "Patients can view own record" ON public.patients
  FOR SELECT TO authenticated
  USING (auth_user_id IS NOT NULL AND auth_user_id = auth.uid());

DROP POLICY IF EXISTS "Patients can update own record" ON public.patients;
CREATE POLICY "Patients can update own record" ON public.patients
  FOR UPDATE TO authenticated
  USING (auth_user_id IS NOT NULL AND auth_user_id = auth.uid())
  WITH CHECK (auth_user_id IS NOT NULL AND auth_user_id = auth.uid());

-- appointments -----------------------------------------------
DROP POLICY IF EXISTS "Patients can view own appointments" ON public.appointments;
CREATE POLICY "Patients can view own appointments" ON public.appointments
  FOR SELECT TO authenticated
  USING (public.patient_is_me(patient_id));

DROP POLICY IF EXISTS "Patients can book own appointments" ON public.appointments;
CREATE POLICY "Patients can book own appointments" ON public.appointments
  FOR INSERT TO authenticated
  WITH CHECK (public.patient_is_me(patient_id));

-- prescriptions ----------------------------------------------
DROP POLICY IF EXISTS "Patients can view own prescriptions" ON public.prescriptions;
CREATE POLICY "Patients can view own prescriptions" ON public.prescriptions
  FOR SELECT TO authenticated
  USING (public.patient_is_me(patient_id));

-- lab orders -------------------------------------------------
DROP POLICY IF EXISTS "Patients can view own lab orders" ON public.lab_orders;
CREATE POLICY "Patients can view own lab orders" ON public.lab_orders
  FOR SELECT TO authenticated
  USING (public.patient_is_me(patient_id));

-- documents --------------------------------------------------
DROP POLICY IF EXISTS "Patients can view own shared documents" ON public.patient_documents;
CREATE POLICY "Patients can view own shared documents" ON public.patient_documents
  FOR SELECT TO authenticated
  USING (shared_with_patient AND public.patient_is_me(patient_id));

DROP POLICY IF EXISTS "Patients can upload own documents" ON public.patient_documents;
CREATE POLICY "Patients can upload own documents" ON public.patient_documents
  FOR INSERT TO authenticated
  WITH CHECK (public.patient_is_me(patient_id));

DROP POLICY IF EXISTS "Patients can delete own documents" ON public.patient_documents;
CREATE POLICY "Patients can delete own documents" ON public.patient_documents
  FOR DELETE TO authenticated
  USING (public.patient_is_me(patient_id));

-- notification preferences -----------------------------------
DROP POLICY IF EXISTS "Patients can view own notification prefs" ON public.patient_notification_prefs;
CREATE POLICY "Patients can view own notification prefs" ON public.patient_notification_prefs
  FOR SELECT TO authenticated
  USING (public.patient_is_me(patient_id));

DROP POLICY IF EXISTS "Patients can manage own notification prefs" ON public.patient_notification_prefs;
CREATE POLICY "Patients can manage own notification prefs" ON public.patient_notification_prefs
  FOR ALL TO authenticated
  USING (public.patient_is_me(patient_id))
  WITH CHECK (public.patient_is_me(patient_id));

-- storage ----------------------------------------------------
DROP POLICY IF EXISTS "Patients can read own uploaded files" ON storage.objects;
CREATE POLICY "Patients can read own uploaded files" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'patient_uploads'
    AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F-]{36}$'
    AND public.patient_is_me(((storage.foldername(name))[1])::uuid)
  );
