-- ============================================================
-- Migration: 00021_consultation_completion.sql
--
-- The consultation workspace had no way to distinguish a finished
-- consultation from a work in progress: "Save Draft" and "Complete" performed
-- the identical write, so nothing downstream could tell them apart.
--
-- Adds an explicit lifecycle to a SOAP note.
-- ============================================================

ALTER TABLE public.soap_notes
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'draft';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'soap_notes_status_check'
      AND conrelid = 'public.soap_notes'::regclass
  ) THEN
    ALTER TABLE public.soap_notes
      ADD CONSTRAINT soap_notes_status_check
      CHECK (status IN ('draft', 'completed'));
  END IF;
END $$;

-- Notes written before this migration were saved as final by the old flow
-- (there was no draft concept), so they are completed.
UPDATE public.soap_notes SET status = 'completed' WHERE status = 'draft';

CREATE INDEX IF NOT EXISTS idx_soap_notes_status ON public.soap_notes (status);
CREATE INDEX IF NOT EXISTS idx_soap_notes_patient_created
  ON public.soap_notes (patient_id, created_at DESC);
