-- ============================================================
-- Migration: 00018_audit_attribution_and_membership_repair.sql
--
-- Corrects two over-broad actions taken by 00017 on a database that turns out
-- to be shared by more than one application:
--
--   1. 00017 attributed every actor-less activity_logs row to the only clinic.
--      "Only clinic" is not "only application": an audit row with no actor
--      cannot be attributed to a tenant, and doing so put other applications'
--      rows (Dizi/Dizi Trends/BHANU K REDDY/...) in front of this clinic's
--      users - the leak that was reported. Actor-less rows go back to NULL and
--      are therefore super-admin-only.
--
--   2. 00017 linked every non-patient profile to the only clinic. That was a
--      guess about which accounts are staff; it posted several other
--      applications' administrators into this clinic. Those rows are reverted
--      to the pre-00017 state, keeping only the operator account that needs
--      access to run the app.
--
-- Part 2 is a one-off data repair, written to be a no-op unless it can prove it
-- is looking at 00017's bulk insert (every staff profile linked in a single
-- statement). On any other deployment it does nothing.
-- ============================================================

-- ============================================================
-- 1. Actor-less audit rows are not attributable to a tenant
-- ============================================================

UPDATE public.activity_logs
   SET clinic_id = NULL
 WHERE user_id IS NULL
   AND clinic_id IS NOT NULL;

-- ============================================================
-- 2. Revert 00017's bulk membership link
-- ============================================================

DO $$
DECLARE
  n_staff int;
  n_linked int;
  n_signatures int;
  keep_email text := 'drajeevreddy15@gmail.com';
  keep_id uuid;
  keep_clinic uuid;
  removed int;
BEGIN
  SELECT count(*) INTO n_staff FROM public.profiles WHERE role <> 'patient';

  SELECT count(*), count(DISTINCT cs.created_at)
    INTO n_linked, n_signatures
    FROM public.clinic_staff cs
    JOIN public.profiles p ON p.id = cs.user_id AND p.role <> 'patient';

  -- 00017's signature: one row per staff profile, all created in one statement.
  IF n_staff > 1 AND n_linked = n_staff AND n_signatures = 1 THEN
    DELETE FROM public.clinic_staff
     WHERE created_at = (SELECT max(created_at) FROM public.clinic_staff);
    GET DIAGNOSTICS removed = ROW_COUNT;
    RAISE NOTICE '00018: reverted % bulk-linked clinic_staff row(s) created by 00017.', removed;

    SELECT id INTO keep_id FROM public.profiles WHERE email = keep_email;
    SELECT id INTO keep_clinic FROM public.clinics WHERE is_active ORDER BY created_at LIMIT 1;

    IF keep_id IS NOT NULL AND keep_clinic IS NOT NULL THEN
      INSERT INTO public.clinic_staff (clinic_id, user_id, role, is_primary)
      VALUES (keep_clinic, keep_id, 'clinic_admin', true)
      ON CONFLICT (clinic_id, user_id) DO NOTHING;
      RAISE NOTICE '00018: kept a clinic membership for the deployment operator.';
    END IF;
  ELSE
    RAISE NOTICE '00018: 00017 bulk-link signature not detected; memberships left untouched.';
  END IF;
END $$;
