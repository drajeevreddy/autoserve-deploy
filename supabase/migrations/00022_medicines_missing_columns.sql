-- ============================================================
-- Migration: 00022_medicines_missing_columns.sql
--
-- The production `medicines` table has `dosage_form`, `strength` and `brand`
-- columns that no migration in this repository creates - they were added
-- out of band (dashboard SQL), so the repo could not reproduce production and
-- a freshly migrated database behaved differently from the live one.
--
-- Concretely: `addMedicine` does not send `dosage_form`/`strength`, and because
-- production declares them NOT NULL, adding a medicine from the Pharmacy page
-- failed with 23502 ("null value in column \"dosage_form\"").
--
-- This brings the repository in line with production. On the live database
-- `ADD COLUMN IF NOT EXISTS` is a no-op.
-- ============================================================

ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS brand text;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS dosage_form text;
ALTER TABLE public.medicines ADD COLUMN IF NOT EXISTS strength text;

-- Defaults so an insert that omits them cannot fail. Production is stricter
-- (NOT NULL, no default); the application always supplies both.
UPDATE public.medicines SET dosage_form = 'tablet' WHERE dosage_form IS NULL;
UPDATE public.medicines SET strength = '-' WHERE strength IS NULL;

ALTER TABLE public.medicines ALTER COLUMN dosage_form SET NOT NULL;
ALTER TABLE public.medicines ALTER COLUMN strength SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_attrdef d
                 JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
                 WHERE d.adrelid = 'public.medicines'::regclass AND a.attname = 'dosage_form') THEN
    ALTER TABLE public.medicines ALTER COLUMN dosage_form SET DEFAULT 'tablet';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_attrdef d
                 JOIN pg_attribute a ON a.attrelid = d.adrelid AND a.attnum = d.adnum
                 WHERE d.adrelid = 'public.medicines'::regclass AND a.attname = 'strength') THEN
    ALTER TABLE public.medicines ALTER COLUMN strength SET DEFAULT '-';
  END IF;
END $$;
