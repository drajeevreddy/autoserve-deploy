-- Seed for the POST-00016 schema.
--
-- Builds a two-tenant fixture plus the adversarial cases the RLS suite asserts on:
--   * Clinic A and Clinic B, each with staff (Clinic A also has a clinic_admin);
--   * a self-registered "attacker" who claimed role=super_admin in signup metadata
--     (handle_new_user() must downgrade that to 'patient');
--   * an orphan clinic_admin with NO clinic membership (the 00017 regression case);
--   * clinic-scoped patients / appointments / invoices / directories;
--   * one attributable activity_log (Clinic A) and one legacy row with no actor.
-- Requires: stub.sql + all supabase/migrations applied against a fresh DB.
\set QA '11111111-1111-1111-1111-111111111111'
\set QB '22222222-2222-2222-2222-222222222222'
\set UA 'aaaaaaaa-0000-0000-0000-000000000001'
\set UB 'bbbbbbbb-0000-0000-0000-000000000002'
\set UC 'cccccccc-0000-0000-0000-000000000003'
\set US 'dddddddd-0000-0000-0000-000000000004'

INSERT INTO public.clinics (id, name) VALUES
  (:'QA', 'Clinic A'), (:'QB', 'Clinic B');

-- The profile role is produced by handle_new_user(); the attacker's requested
-- role must NOT survive.
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  (:'UA', 'dr.a@clinica.test',     '{"full_name":"Dr A","role":"doctor"}',          now()),
  (:'UB', 'dr.b@clinicb.test',     '{"full_name":"Dr B","role":"doctor"}',          now()),
  (:'UC', 'admin.a@clinica.test',  '{"full_name":"Admin A","role":"clinic_admin"}',  now()),
  (:'US', 'attacker@evil.test',    '{"full_name":"Attacker","role":"super_admin"}',  now());

INSERT INTO public.clinic_staff (clinic_id, user_id, role, is_primary) VALUES
  (:'QA', :'UA', 'doctor', true), (:'QB', :'UB', 'doctor', true), (:'QA', :'UC', 'clinic_admin', true);

-- A clinic_admin with NO clinic membership: the real-world case that leaked
-- every row of activity_logs / profiles / clinic_settings before 00017.
\set UO 'eeeeeeee-0000-0000-0000-000000000005'
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  (:'UO', 'orphan.admin@test', '{"full_name":"Orphan Admin","role":"clinic_admin"}', now());

-- The signup trigger only permits unprivileged self-selection, so every
-- privileged account above lands as 'patient'. Grant the elevated roles the way
-- an administrator would (server-side), so the capability checks in the
-- policies are genuinely exercised rather than trivially passing.
UPDATE public.profiles SET role = 'clinic_admin' WHERE id = :'UC';
UPDATE public.profiles SET role = 'clinic_admin' WHERE id = :'UO';

-- One attributable audit row (Clinic A) and one legacy row with no actor.
INSERT INTO public.activity_logs (clinic_id, user_id, action, resource_type, created_at) VALUES
  (:'QA', :'UA', 'Clinic A activity', 'activity', now()),
  (NULL, NULL, 'Legacy unattributed activity', 'activity', now());

INSERT INTO public.doctors (clinic_id, name, specialization) VALUES
  (:'QA', 'Dr A', 'Endocrinology'), (:'QB', 'Dr B', 'Endocrinology');

-- Clinic-owned operational data that must not leak across tenants (00019).
INSERT INTO public.lab_tests (clinic_id, name, category, price) VALUES
  (:'QA', 'Clinic A Panel', 'Blood', 100),
  (:'QB', 'Clinic B Panel', 'Blood', 200);

INSERT INTO public.auto_reminder_config (clinic_id, enabled, default_channel) VALUES
  (:'QA', true,  'both'),
  (:'QB', false, 'email');

INSERT INTO public.auto_reminder_logs (clinic_id, reminders_queued, reminders_sent, errors) VALUES
  (:'QA', 1, 1, 0),
  (:'QB', 2, 2, 0);

INSERT INTO public.patients (clinic_id, first_name, last_name, date_of_birth, phone) VALUES
  (:'QA', 'Rajesh', 'Kumar', '1980-01-01', '+919999000001'),
  (:'QB', 'Rajesh', 'Kumar', '1990-02-02', '+919999000002'),
  (:'QB', 'Secret', 'PatientOfB', '1975-03-03', '+919999000003');

-- Portal access is an explicit account link (00020), not an email match.
-- UZ is a real patient account linked to the Clinic A record; the attacker (US)
-- is an account with no link at all.
\set UZ 'ffffffff-0000-0000-0000-000000000006'
INSERT INTO auth.users (id, email, raw_user_meta_data, email_confirmed_at) VALUES
  (:'UZ', 'rajesh.patient@test', '{"full_name":"Rajesh Kumar","role":"patient"}', now());
UPDATE public.patients SET auth_user_id = :'UZ'
 WHERE clinic_id = :'QA' AND last_name = 'Kumar';


INSERT INTO public.appointments
  (clinic_id, patient_name, appointment_date, start_time, end_time, doctor_name, type, title, status)
VALUES
  (:'QA', 'Rajesh Kumar',   CURRENT_DATE, '09:00', '09:30', 'Dr A', 'consultation', 'Appointment - Rajesh Kumar', 'scheduled'),
  (:'QB', 'Secret PatientOfB', CURRENT_DATE, '09:00', '09:30', 'Dr B', 'consultation', 'Appointment - Secret PatientOfB', 'scheduled');

INSERT INTO public.invoices (clinic_id, invoice_number, patient_name, total, status, status_text, date) VALUES
  (:'QA', 'INV-A-0001', 'Rajesh Kumar', 500, 'pending', 'pending', CURRENT_DATE),
  (:'QB', 'INV-B-0001', 'Secret PatientOfB', 900, 'pending', 'pending', CURRENT_DATE);

SELECT 'seeded clinics=' || (SELECT count(*) FROM public.clinics)
    || ' staff=' || (SELECT count(*) FROM public.clinic_staff)
    || ' patients=' || (SELECT count(*) FROM public.patients)
    || ' appointments=' || (SELECT count(*) FROM public.appointments)
    || ' unscoped_patients=' || (SELECT count(*) FROM public.patients WHERE clinic_id IS NULL);
