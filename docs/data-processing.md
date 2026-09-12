> **DRAFT — NOT FOR PUBLICATION. This is an internal working document, not a
> patient-facing notice. It is a draft that has not been reviewed by qualified
> legal counsel and must be before any data-processing agreement is signed or any
> claim of compliance is made. Bracketed placeholders such as `[LEGAL ENTITY]`
> must be filled in first.**

# Data Processing Notes — DocCare / EndoCare

This document records how personal data flows through the DocCare/EndoCare
application, who processes it, and what must be fixed before public launch. It is
the technical companion to `PRIVACY.md` (patient-facing notice) and
`docs/retention-and-deletion.md` (retention and deletion), and it references the
existing technical notes `SECURITY.md` and `docs/phi-disclosure.md`.

Last reviewed on branch `fix/tenant-isolation`.

---

## 1. Roles

| Role | Who | Notes |
|---|---|---|
| Data fiduciary (controller) | `[LEGAL ENTITY]` | Determines the purpose and means of processing. To be confirmed. |
| Clinic | Individual clinics using the App | May also be a data fiduciary for data it enters. The split of responsibilities is **not yet documented**. |
| Data processors | Supabase, Vercel, Resend, NVIDIA | Process data on the fiduciary's instructions. **No processing contracts are in place.** |
| Data principal (data subject) | Patients | The individuals whose data is processed. |

Under the DPDP Act, a data fiduciary must have a valid contract with each data
processor governing the processor's processing. None of those contracts exists
today. This is the single most significant compliance gap and is listed again in
section 7.

---

## 2. Sub-processor register

| Sub-processor | Purpose | Data categories | Storage / processing location | DPA status |
|---|---|---|---|---|
| **Supabase** | Postgres database, authentication, file storage | Demographics; appointments; SOAP notes; vitals; prescriptions; lab orders/results; invoices/payments; uploaded documents; HbA1c and blood-sugar records; account data; activity/audit log | Project region **ap-southeast-1 (Singapore)** | **NOT IN PLACE** |
| **Vercel** | Hosting of the Next.js app; edge and serverless functions | All data submitted to or returned by the App, including patient data in requests; server logs | Global edge network; primary processing region **not confirmed** | **NOT IN PLACE** |
| **Resend** | Transactional email — appointment reminders (**being added**) | Patient name and email address; appointment details included in a reminder | **Not confirmed** (Resend operates globally) | **NOT IN PLACE** |
| **NVIDIA** | Third-party AI inference for the "AI Analysis" report-comparison feature; endpoint `https://integrate.api.nvidia.com/v1/chat/completions`; model `meta/llama-3.1-70b-instruct` | Patient **name**; laboratory results with values, units and reference ranges; vitals; clinical assessment and plan; HbA1c history; blood-sugar logs; result dates | NVIDIA-hosted; may include the **United States** | **NOT IN PLACE** |

**NVIDIA — detail required for the AI feature.** The prompt sent to NVIDIA is
assembled in `src/app/api/ai/analyze/route.ts` (`buildComparisonPrompt`) from
`comparisonData` plus `patientName`. It includes the patient name, laboratory
results (latest and previous, with units and reference ranges), latest and
previous vitals (blood pressure, pulse, glucose, temperature, SpO2, respiratory
rate), assessment and plan, HbA1c history and blood-sugar logs. The route is
staff-only (`requireStaff()`), applies a best-effort per-instance rate limit, and
runs only when a staff member clicks "AI Analysis". The data sent is
**identifiable patient data**, and the receiving model is a third-party generative
AI model. Neither the retention behaviour of NVIDIA's API nor its sub-processors
are documented. This must be established in a DPA and, if patient data must not
leave the country, the feature must be re-architected, disabled, or moved to a
processor with an appropriate arrangement.

Underlying infrastructure: Supabase itself runs on a cloud provider within the
Singapore region. The upstream cloud sub-processor chain has not been enumerated
and should be requested from Supabase as part of the DPA process.

---

## 3. Data-flow summary

**Record-keeping path (all normal use):**

```
Patient / clinic staff
        |
        v
Browser  --- HTTPS --->  Vercel (Next.js app, edge + serverless)
        |                      |
        |                      +--> Supabase Auth (sessions)
        |                      |
        |                      +--> Supabase Postgres (RLS-scoped via anon key;
        |                      |     service-role only in authorized server code)
        |                      |
        +-- direct browser upload --> Supabase Storage (patient document buckets)
```

**AI path (staff-initiated only):**

```
Staff browser (clicks "AI Analysis")
        |
        v
POST /api/ai/analyze  --->  Vercel serverless function
        |                        |
        |                        +--> authorized via requireStaff()
        |                        +--> reads NVIDIA key from clinic_settings (service role)
        |                        v
        |                 NVIDIA hosted API
        |                 https://integrate.api.nvidia.com/v1/chat/completions
        |                 model: meta/llama-3.1-70b-instruct
        v
AI summary returned to staff browser
```

**Reminder path (planned, Resend being added):**

```
Vercel cron (/api/cron/process-reminders, CRON_SECRET-gated)
        |
        v
Selects appointments due for reminder
        |
        v
Resend  --->  Patient email (name + appointment details)
```

**Authentication email path:** Supabase Auth sends verification and
password-reset emails. Confirm whether Supabase's SMTP configuration routes these
through Resend or another provider and record it here.

Access to stored data is enforced by Row-Level Security at the database layer and
by server-side authorization in `src/lib/auth.ts`; both are described in
`SECURITY.md`. PHI handling details already written up in the repo are in
`docs/phi-disclosure.md`.

---

## 4. DPDP-oriented mapping

| DPDP obligation | Where it applies here | Current state |
|---|---|---|
| **Purpose limitation** | Data collected for clinical care and administration should not be reused for unrelated purposes. AI Analysis is a new purpose. | The AI purpose is disclosed but is not separately consented or recorded. **Gap.** |
| **Data minimisation** | Only necessary fields should be collected and sent. The AI prompt sends the patient name and a broad clinical extract. | The prompt includes the patient name, which is not strictly required for a lab comparison. Review whether the name can be removed or pseudonymised. **Gap.** |
| **Consent** | Consent must be free, specific, informed, unconditional, unambiguous, by clear affirmative action, limited to the purpose. | No patient-facing consent capture exists; the only control is a non-persisted staff acknowledgement. **Gap.** |
| **Security safeguards** | Appropriate technical and organisational measures. | Layered controls exist (default-deny routing, per-action auth, RLS, security headers). Documented residual risks remain in `SECURITY.md` §4. **Partial.** |
| **Breach notification** | Notify the Data Protection Board and each affected data principal, in the prescribed manner. | **No documented incident-response or breach-notification procedure exists.** **Gap.** |
| **Data-processor contracts** | A valid contract with each processor. | **None in place.** **Gap.** |
| **Retention and erasure** | Erase data when the purpose is no longer served, subject to legal retention. | Manual, unverified, no automation. **Gap.** See `docs/retention-and-deletion.md`. |
| **Children's data** | Verifiable parental consent below age 18. | **Not implemented.** **Gap.** |
| **Grievance redressal** | A mechanism for data principals to complain. | No grievance-officer details or process are published. **Gap.** |

---

## 5. International transfers

| Recipient | Destination | Status |
|---|---|---|
| Supabase | Singapore (`ap-southeast-1`) | Outside India. Not currently restricted under section 16 of the DPDP Act, but a DPA and (where relevant) transfer safeguards are missing. |
| NVIDIA | Likely United States (not confirmed) | Outside India. Highest-risk transfer because it carries identifiable patient data to a generative AI service with no contract. |
| Vercel | Not confirmed | To be confirmed. |
| Resend | Not confirmed | To be confirmed. |

The DPDP Act's transfer regime is a blacklist model: transfers are permitted
unless the Central Government restricts a destination. No restrictions have been
notified at the time of writing. This position depends on future rules and must be
re-checked by counsel before launch.

---

## 6. If US patients are onboarded (HIPAA)

If the App processes data of US patients, HIPAA may apply. That would require
Business Associate Agreements with the same sub-processors, a HIPAA-compliant
Security Rule programme, and breach notification under the HIPAA Breach
Notification Rule (which differs from the DPDP timeline). None of this is in
place. This is a separate legal workstream and is out of scope for the DPDP work
above.

---

## 7. Required before public launch (prioritised)

1. **Do not enable the AI Analysis feature for identifiable patient data until a
   DPA with NVIDIA is in place, or the feature is re-architected to remove or
   pseudonymise the patient name.** This is the highest-priority item: it is the
   one flow that sends identifiable patient data to a third-party generative AI
   service with no contract.
2. **Implement and persist patient consent** for the AI purpose, and store a
   patient-facing consent record (who consented, when, to what). The current
   in-App acknowledgement is not persisted.
3. **Sign data-processing agreements** with Supabase, Vercel, Resend and NVIDIA,
   covering purpose limitation, confidentiality, sub-processors, security,
   breach notification and deletion.
4. **Confirm and document processing locations** for Vercel and Resend.
5. **Adopt and publish a retention schedule** and implement enforcement; see
   `docs/retention-and-deletion.md`.
6. **Write and adopt an incident-response / breach-notification procedure** with
   defined roles, timelines and the prescribed notification content.
7. **Implement verifiable parental consent** for patients under 18.
8. **Publish the grievance-officer details and a data-subject request process**
   (access, correction, erasure).
9. **Decide and document the controller/processor allocation** between
   `[LEGAL ENTITY]` and individual clinics.
10. **Remove or pseudonymise the patient name** in the AI prompt if a legal basis
    for sending it cannot be established.
11. **Fill in every placeholder** in `PRIVACY.md`, `TERMS.md` and this document.
12. **Obtain legal review** of all four documents before publication.

---

## 8. References

- `PRIVACY.md` — patient-facing privacy notice.
- `TERMS.md` — terms of service.
- `docs/retention-and-deletion.md` — retention schedule and deletion workflow.
- `docs/phi-disclosure.md` — existing technical note on PHI handling.
- `SECURITY.md` — enforcement layers, service-role policy, residual risks.
