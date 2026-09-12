-- Migration: 00004 - Add pharmacy/inventory columns to existing medicines table
-- ============================================================

-- Add columns to existing medicines table if they don't exist
DO $$
BEGIN
  -- This migration predates the CREATE TABLE for public.medicines (which only
  -- arrives in 00007). On a database migrated from scratch the table does not
  -- exist yet, so the ALTERs below would abort the whole migration sequence
  -- with `relation "public.medicines" does not exist`. On prod (where this
  -- migration is already recorded as applied) this branch is inert, because a
  -- migration is never re-run. Skipping is correct: 00007 creates the table
  -- with every column below already present.
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'medicines'
  ) THEN
    RAISE NOTICE '00004: public.medicines does not exist yet; nothing to alter (00007 creates it).';
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'stock_quantity') THEN
    ALTER TABLE public.medicines ADD COLUMN stock_quantity INTEGER DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'reorder_level') THEN
    ALTER TABLE public.medicines ADD COLUMN reorder_level INTEGER DEFAULT 10;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'selling_price') THEN
    ALTER TABLE public.medicines ADD COLUMN selling_price NUMERIC(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'unit_price') THEN
    ALTER TABLE public.medicines ADD COLUMN unit_price NUMERIC(10,2) DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'generic_name') THEN
    ALTER TABLE public.medicines ADD COLUMN generic_name TEXT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'is_active') THEN
    ALTER TABLE public.medicines ADD COLUMN is_active BOOLEAN DEFAULT true;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'medicines' AND column_name = 'requires_prescription') THEN
    ALTER TABLE public.medicines ADD COLUMN requires_prescription BOOLEAN DEFAULT true;
  END IF;
END $$;
