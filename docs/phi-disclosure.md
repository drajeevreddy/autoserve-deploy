# PHI disclosure: AI Analysis feature

This note documents the AI Analysis feature on `/compare` and the protected
health information (PHI) it transmits off the clinic's own infrastructure. It is
a factual engineering record, not legal advice and not a substitute for review
by [LEGAL ENTITY].

## What the feature does

On the Patient Report Comparison screen, a staff member can click **AI
Analysis**. The app assembles a clinical summary of the selected patient's
latest and previous reports and POSTs it to the route `src/app/api/ai/analyze`
(`/api/ai/analyze`), which forwards it to NVIDIA's hosted inference API. The
returned text is rendered back on the same screen as an AI-generated comparison.
The feature is decision-support only.

## What data is sent

The request body (`comparisonData` plus `patientName`) is serialised into a
single prompt by `buildComparisonPrompt()` in
`src/app/api/ai/analyze/route.ts`. The following categories leave the clinic:

- **Patient name** — first and last name, sent verbatim as `PATIENT: <name>`.
- **Laboratory results** — test name, latest and previous values, units, and
  reference ranges, with sample dates.
- **Vitals** — blood pressure, pulse, glucose, temperature, oxygen saturation,
  and respiratory rate, for the latest and previous notes.
- **Assessment / diagnosis** — the latest and previous note assessment text.
- **Plan** — the latest and previous note plan text.
- **HbA1c history** — date and value for each record.
- **Blood sugar logs** — date, value (mg/dL), and reading type.

There is no de-identification, redaction, or field filtering between the
database and the outbound request: whatever is present in the comparison data is
sent. The patient name in particular is a direct identifier.

## To whom it is sent (sub-processor)

- **Sub-processor:** NVIDIA Corporation (hosted NVIDIA NIM / `integrate.api.nvidia.com`).
- **Endpoint:** `https://integrate.api.nvidia.com/v1/chat/completions`
- **Model:** `meta/llama-3.1-70b-instruct`
- **Transport:** HTTPS, `POST`, authenticated with the clinic's NVIDIA API key
  held in `clinic_settings.nvidia_api_key` and read server-side via the
  service-role client.

NVIDIA is a third party and processes the request outside the clinic's own
systems and outside its Supabase project. The clinic's data does not stay within
systems the clinic controls.

## How it is initiated and controlled

- **Staff-initiated only.** The route calls `requireStaff()`; a patient account
  or an anonymous caller is rejected with 401. There is no automatic or
  scheduled invocation.
- **Rate-limited** per user (5 requests per 60-second window, best effort per
  serverless instance).
- **Explicit consent acknowledgement required.** The `/compare` UI shows a
  persistent disclosure banner and a per-patient checkbox: *"I confirm the
  patient has consented to their data being sent to NVIDIA's API for AI
  analysis."* The Analyze button is disabled until it is checked, the checkbox
  resets after every analysis, and it is cleared when the selected patient
  changes.
- **Audited.** Every transmission writes a row to `activity_logs`
  (`resource_type = 'ai_analysis'`, action naming the NVIDIA model, with
  `clinic_id` and `user_id` stamped), so PHI-egress events can be reconciled.

## Contractual status — action required before public launch

**No Data Processing Agreement (DPA) is currently in place with NVIDIA.** The
clinic is sending identifiable patient data to a sub-processor under no
executed data-processing terms. This is a gap that must be resolved, at minimum
by executing a DPA with NVIDIA (or its successor for this endpoint), **before
public launch**. Until then, treat the feature as not cleared for production use
on real patient data. Confirm the applicable data-retention and training-use
terms with [LEGAL ENTITY] and the sub-processor.

This document does not assert the legal basis for the transfer, the adequacy of
any jurisdiction, or any compliance conclusion; those determinations belong to
[LEGAL ENTITY].

## Options to reduce exposure

1. **De-identify before sending.** Strip the patient name and any other direct
   identifier, and send only the clinical values needed for comparison. This
   reduces but does not eliminate exposure: a detailed longitudinal record can
   still be re-identifiable. Any de-identification step should be implemented in
   `buildComparisonPrompt()` (or upstream of it) and documented here.
2. **Self-host the model.** Run an equivalent open-weights model on
   infrastructure the clinic controls so no PHI crosses to a third party. This
   removes the sub-processor transfer entirely, at the cost of operating the
   inference stack.
3. **Disable the feature.** Remove or gate off the AI Analysis button and route
   until a DPA is executed and the exposure is acceptable. This is the safe
   default while no DPA is in place.

These options are not mutually exclusive; de-identification plus a DPA is a
common interim posture, and self-hosting is the only option that removes the
third-party transfer.
