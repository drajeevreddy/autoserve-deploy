-- ============================================================
-- Migration: 00023_one_open_draft_per_patient.sql
--
-- saveSOAPNotes inserted a new row on every save, so pressing Save Draft twice
-- left two identical drafts for the same patient, and Save Draft followed by
-- Complete left a stale draft beside the completed note. There was no way to
-- tell which row was current.
--
-- The action now updates the patient's open draft in place (and promotes it on
-- Complete). This index makes the invariant true in the database as well, so a
-- second tab, a retry or a race cannot reintroduce the duplicates.
--
-- Scope: one *open draft* per patient. Completed notes are unconstrained, so a
-- later visit still gets its own row.
-- ============================================================

-- Deduplicate first: keep the most recently created draft per patient.
DELETE FROM public.soap_notes a
USING public.soap_notes b
WHERE a.patient_id = b.patient_id
  AND a.status = 'draft'
  AND b.status = 'draft'
  AND (
    a.created_at < b.created_at
    OR (a.created_at = b.created_at AND a.id < b.id)
  );

CREATE UNIQUE INDEX IF NOT EXISTS soap_notes_one_open_draft_per_patient
  ON public.soap_notes (patient_id)
  WHERE status = 'draft';
