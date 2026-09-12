> **DRAFT — NOT FOR PUBLICATION. This document is a working draft that has not
> been reviewed by qualified legal counsel. It must be reviewed, corrected and
> approved by a lawyer admitted in the relevant jurisdiction before it is
> published or shown to any patient. Bracketed placeholders such as
> `[LEGAL ENTITY]` must be filled in first.**

# Privacy Notice — DocCare / EndoCare

**Version:** DRAFT (unreviewed)
**Effective date:** `[EFFECTIVE DATE — to be set at publication]`
**Applies to:** the DocCare/EndoCare clinic management application used by
`[LEGAL ENTITY]` and its affiliated clinics.

This notice explains, in plain language, what personal and health data the
DocCare/EndoCare application ("the App", "we") collects about patients, why we
collect it, who it is shared with, and what rights patients have over it.

---

## 1. Who we are

The entity responsible for the personal data described in this notice is:

| Field | Value |
|---|---|
| Legal entity (data fiduciary) | `[LEGAL ENTITY — to be filled in]` |
| Registered address | `[REGISTERED ADDRESS — to be filled in]` |
| Registration / incorporation number | `[REGISTRATION NUMBER — to be filled in]` |
| Privacy contact email | `[PRIVACY CONTACT EMAIL — to be filled in]` |
| Grievance officer (name and contact) | `[GRIEVANCE OFFICER NAME AND CONTACT — to be filled in]` |
| Data Protection Officer (if appointed) | `[DPO — not yet appointed; to be decided]` |

Every bracketed field above must be completed before this notice is published.
Where a clinic operates the App as its own practice, the clinic may also be a
data fiduciary for the data it enters; the allocation of responsibilities between
`[LEGAL ENTITY]` and individual clinics is not yet documented and is one of the
items flagged for counsel (see `docs/data-processing.md`).

---

## 2. Scope

This notice covers personal data processed through the App, including patient
records, appointments, clinical documentation, billing, uploads, and the
AI-assisted report comparison feature. It does **not** cover paper records kept
outside the App or data processed by third parties under their own notices.

The App is designed for use in India and is localised for India (`en-IN`,
currency INR). The primary legal framework is therefore India's **Digital
Personal Data Protection Act, 2023 ("DPDP Act")** together with any rules issued
under it. A short note on the position if patients in the United States are
onboarded appears in section 14.

---

## 3. Key disclosures you should read first

> **1. AI Analysis sends patient data to a third party.**
> The "AI Analysis" button on the report-comparison page transmits the patient's
> **name**, laboratory results (values, units and reference ranges), vitals,
> clinical assessment and plan, HbA1c history and blood-sugar logs to **NVIDIA's
> hosted API** for processing by a third-party large language model
> (`meta/llama-3.1-70b-instruct`). This is **staff-initiated**, not automatic.
> NVIDIA may process this data outside India, including in the United States.
> No data-processing agreement is currently in place with NVIDIA.
>
> **2. No consent record is currently kept for this transfer.**
> A staff member must acknowledge the transfer in the App before running an
> analysis, but there is currently **no patient-facing consent record** and no
> database record of any acknowledgement. This is documented as a gap that must
> be closed before public launch.
>
> **3. No data-processing agreements are in place.**
> We do **not** currently have signed data-processing agreements with any of the
> service providers listed in section 6 (Supabase, Vercel, Resend, NVIDIA). This
> is required under the DPDP Act and is a blocker for public launch.

---

## 4. What data we collect

| Category | Examples | Source |
|---|---|---|
| Identity and demographics | Name, date of birth, gender, phone, email, postal address | Patient / clinic staff |
| Insurance and billing | Insurance provider, policy/group identifiers, invoices, payments, amounts | Patient / clinic staff |
| Appointments and scheduling | Appointment date/time, doctor, type, queue tokens, reminders | Clinic staff / patient portal |
| Clinical notes | SOAP-format consultation notes, assessments, plans | Clinicians |
| Vitals and measurements | Blood pressure, pulse, glucose, temperature, SpO2, height, weight, BMI | Clinicians / patient portal |
| Prescriptions | Medicines, dosage, prescription items | Clinicians |
| Laboratory data | Lab orders, results, values, units, reference ranges | Labs / clinicians |
| Diabetes records | HbA1c history, blood-sugar logs, diabetes assessments | Clinicians / patient portal |
| Uploaded documents | Lab reports, prescriptions, consent forms, identification, insurance scans | Clinicians / patient portal |
| Account and access data | Login identifiers, session data, role, clinic membership | Users of the App |
| Activity and audit log | Who did what and when (user, action, resource, timestamp) | Generated by the App |

The App collects health data (a form of personal data). We collect only what is
needed to deliver clinical and administrative care, and we ask that clinics avoid
entering data that is not needed for that purpose.

---

## 5. Why we collect it and the legal basis

| Purpose | Data used | Legal basis (DPDP Act) |
|---|---|---|
| Providing clinical care — records, notes, prescriptions, labs, diabetes tracking | All clinical categories | Consent of the patient (section 6). Where care is provided in a medical emergency, we may rely on the legitimate-use ground in section 7. |
| Scheduling, reminders and patient communications | Contact details, appointments | Consent; operational necessity of the care relationship |
| Billing, invoicing and payment records | Demographics, insurance, invoices, payments | Consent; and to comply with tax and accounting obligations |
| Running the App securely — authentication, access control, audit logging | Account data, activity log | Legitimate use where necessary for security; consent for account creation |
| AI-assisted report comparison | Name, labs, vitals, assessment/plan, HbA1c, blood-sugar logs | **Consent**, collected via an in-App acknowledgement and, once implemented, a patient-facing consent record. See sections 3 and 6. |

Where we rely on consent, it must be free, specific, informed, unconditional and
unambiguous, expressed by a clear affirmative action, and limited to the purpose
stated. In practice this means consent should be obtained and recorded at
onboarding and refreshed when a new purpose is introduced; the App does not yet
implement this end-to-end (see section 15).

A limited number of "legitimate uses" in section 7 of the DPDP Act allow
processing without consent in defined situations (for example, responding to a
medical emergency). Whether routine clinical care provided by a private clinic
falls within any of these grounds is a legal question for counsel; we have not
assumed that it does.

---

## 6. Who we share data with

We use the following service providers ("sub-processors") to run the App. Each
receives only the data needed for its function.

| Sub-processor | Role | Data it receives | Where it processes | DPA status |
|---|---|---|---|---|
| **Supabase** | Database, authentication, file storage | All data stored in the App: demographics, clinical records, uploads, account data | Hosted project region **ap-southeast-1 (Singapore)** | **NOT IN PLACE** |
| **Vercel** | Application hosting and edge/serverless functions | Requests and responses routed through the App, including any data submitted to the App; server logs | Global edge network (primary region not confirmed) | **NOT IN PLACE** |
| **Resend** | Transactional email — appointment reminders (being added) | Patient name and email address, appointment details included in a reminder | Not yet confirmed (Resend operates globally) | **NOT IN PLACE** |
| **NVIDIA** | Third-party AI inference for the "AI Analysis" report-comparison feature, via `https://integrate.api.nvidia.com/v1/chat/completions` (model `meta/llama-3.1-70b-instruct`) | Patient **name**, laboratory results with values/units/reference ranges, vitals, clinical assessment and plan, HbA1c history, blood-sugar logs | NVIDIA-hosted; may include the **United States** | **NOT IN PLACE** |

**The NVIDIA transfer is described here in detail because it involves
identifiable patient data leaving the application to a third party for
processing by a generative AI model.** In addition to the categories above, the
prompt sent to NVIDIA also includes the reference date of each result and a
comparison instruction. The prompt is built in
`src/app/api/ai/analyze/route.ts` (function `buildComparisonPrompt`) and the
request is staff-only (`requireStaff()`), rate-limited, and initiated by a staff
member clicking "AI Analysis".

We may also disclose data where required by law, court order, or a regulator, or
to protect someone's safety in an emergency.

---

## 7. International transfers

- **Supabase** stores data in the **ap-southeast-1 (Singapore)** region. Singapore
  is not India, so patient data is transferred outside India.
- **NVIDIA** may process data in the **United States** (and possibly other
  locations), as noted above.
- **Vercel** and **Resend** operate distributed infrastructure; their exact
  processing locations have not been confirmed.

Under the DPDP Act, cross-border transfers are governed by section 16, under
which the Central Government may restrict transfers to specified countries. At
the time of writing, no such restrictions have been notified, so these transfers
are not currently prohibited — but the absence of a data-processing agreement
(and, where applicable, standard contractual clauses or equivalents) is an open
gap.

---

## 8. How long we keep data

Retention is currently **not automated**. Data is kept until it is deleted
manually. We are proposing a per-category retention schedule; the proposed periods
and rationale are set out in `docs/retention-and-deletion.md`. Until that
schedule is approved and implemented, personal data may be retained longer than
necessary. This is documented as a gap (section 15).

As a general principle under the DPDP Act, personal data must be erased once the
purpose for which it was collected is no longer being served, unless retention is
required by law (for example, medical-record or tax requirements).

---

## 9. Security measures

The App applies layered controls, documented in detail in `SECURITY.md`:

- **Default-deny routing** — every page requires an authenticated session unless
  explicitly public (`src/middleware.ts`).
- **Per-action authorization** — each server action re-checks the caller's
  identity, role and clinic on the server side (`src/lib/auth.ts`).
- **Database Row-Level Security** — tenant tables enforce clinic membership at
  the database layer, so a user in one clinic cannot read another clinic's data.
- **Security headers** — Content-Security-Policy, HSTS, `X-Frame-Options: DENY`,
  `nosniff`, referrer and permissions policies (`next.config.ts`).
- **Secrets handling** — the NVIDIA key is read server-side only after the caller
  is authorized; cron routes fail closed without `CRON_SECRET`.

Known, documented limitations remain (for example, CSP still allows
`'unsafe-inline'`; the AI rate limit is best-effort per instance; the NVIDIA API
key is stored in the database). See `SECURITY.md` section 4 for the full list.

---

## 10. Your rights as a patient (data principal)

Under the DPDP Act you have the right to:

| Right | What it means | How to exercise it |
|---|---|---|
| **Access** | A summary of the personal data we process about you, the processing activities, and the identities of those with whom it is shared | Contact `[PRIVACY CONTACT EMAIL — to be filled in]` |
| **Correction and completion** | Ask us to correct inaccurate or misleading data, or complete incomplete data | Contact the privacy contact or your clinic |
| **Erasure** | Ask us to erase personal data that is no longer necessary for the purpose it was collected, unless retention is required by law | Contact the privacy contact |
| **Grievance redressal** | Complain about how we handle your data, and have it addressed | Contact the grievance officer at `[GRIEVANCE OFFICER NAME AND CONTACT — to be filled in]` |
| **Nomination** | Nominate another person to exercise your rights in the event of death or incapacity | Contact the privacy contact |

If you are not satisfied with our response you may complain to the **Data
Protection Board of India**. To exercise a right, contact
`[PRIVACY CONTACT EMAIL — to be filled in]` with enough detail for us to verify
your identity and locate your record. We will respond within the period required
by law. The current manual process for handling these requests is described in
`docs/retention-and-deletion.md`.

---

## 11. Children's data

Under the DPDP Act, a person under **18** is a child, and processing a child's
data requires **verifiable consent from a parent or lawful guardian**. We do not
currently have a verifiable parental-consent mechanism in the App. Until one is
implemented, clinics must not treat the App as a complete consent record for
paediatric patients. Behavioural monitoring and targeted advertising directed at
children are prohibited and are not performed by the App.

---

## 12. Cookies and similar technologies

The App uses cookies strictly to maintain authenticated sessions. These are
necessary for the App to function. The App does not currently run third-party
advertising or analytics trackers. If that changes, this notice will be updated
and, where required, consent obtained.

---

## 13. Changes to this notice

Because this notice is a draft, it will change. Material changes will be dated and
communicated in the App or to the clinic. The current version is a draft and
should not yet be relied upon.

---

## 14. Note on HIPAA (if patients in the United States are onboarded)

The App is currently India-focused. If the App is used to handle data of patients
in the United States, United States law may additionally apply. In particular,
**HIPAA** would apply to covered entities and their business associates: the
operating entity would likely need to sign **Business Associate Agreements
(BAAs)**, apply the HIPAA Privacy, Security and Breach Notification Rules, and
meet HIPAA's own breach-notification timelines and minimum-necessary standard.
None of this is in place today. This is a legal determination for counsel and
must be made before serving US patients.

---

## 15. Known gaps and honesty statement

This draft is written to describe the system as it is today, not as we would like
it to be. As of this draft:

1. **No data-processing agreements** are in place with Supabase, Vercel, Resend or
   NVIDIA.
2. **No patient-facing consent record** exists for the AI Analysis feature. The
   only control is a staff acknowledgement in the App, which is not persisted.
3. **No automated retention or deletion** exists. Deletion is manual and
   unverified; uploaded storage objects may be orphaned when a document row is
   deleted.
4. **No verifiable parental-consent** mechanism exists for children's data.
5. **The processor/target locations** for Vercel and Resend are not confirmed.
6. **The audit log is intentionally append-only** and cannot be edited, which
   means it cannot be scrubbed on an erasure request; see
   `docs/retention-and-deletion.md` section 7.

These are documented as blockers in `docs/data-processing.md`, which lists the
actions required before public launch.

---

## 16. Contact

| Purpose | Contact |
|---|---|
| Privacy questions and requests | `[PRIVACY CONTACT EMAIL — to be filled in]` |
| Grievance officer | `[GRIEVANCE OFFICER NAME AND CONTACT — to be filled in]` |
| Security reports | `[SECURITY CONTACT — to be filled in]` (see `SECURITY.md` section 5) |
| Registered entity and address | `[LEGAL ENTITY]`, `[REGISTERED ADDRESS]` |
| Registration number | `[REGISTRATION NUMBER — to be filled in]` |

*Placeholder checklist — each of the following must be filled in before
publication: `[LEGAL ENTITY]`, `[REGISTERED ADDRESS]`, `[REGISTRATION NUMBER]`,
`[PRIVACY CONTACT EMAIL]`, `[GRIEVANCE OFFICER NAME AND CONTACT]`,
`[SECURITY CONTACT]`, `[EFFECTIVE DATE]`, and the DPO decision.*
