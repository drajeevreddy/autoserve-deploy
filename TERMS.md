> **DRAFT — NOT FOR PUBLICATION. This document is a working draft that has not
> been reviewed by qualified legal counsel. It must be reviewed and approved by a
> lawyer admitted in the relevant jurisdiction before it is published or shown to
> any user. Bracketed placeholders such as `[LEGAL ENTITY]` must be filled in
> first.**

# Terms of Service — DocCare / EndoCare

**Version:** DRAFT (unreviewed)
**Effective date:** `[EFFECTIVE DATE — to be set at publication]`

These terms govern use of the DocCare/EndoCare application ("the App") by clinics
and their staff. By using the App you agree to these terms. If you do not agree,
do not use the App.

---

## 1. Who these terms are between

| Field | Value |
|---|---|
| Provider (operating entity) | `[LEGAL ENTITY — to be filled in]` |
| Registered address | `[REGISTERED ADDRESS — to be filled in]` |
| Registration / incorporation number | `[REGISTRATION NUMBER — to be filled in]` |
| Contact email | `[PRIVACY CONTACT EMAIL — to be filled in]` |
| Governing law | `[GOVERNING LAW — to be determined by counsel; presumed India]` |
| Jurisdiction for disputes | `[JURISDICTION — to be determined by counsel]` |

Every bracketed field must be completed before publication. Whether the clinic
using the App is a customer, a co-controller of patient data, or otherwise is not
yet documented and is flagged for counsel (see `docs/data-processing.md`).

---

## 2. Definitions

- **App** — the DocCare/EndoCare web application and its APIs.
- **User** — a person given access by a clinic, such as a doctor, nurse,
  receptionist, pharmacist, lab technician or accountant.
- **Patient data** — personal and health data relating to a patient, as described
  in `PRIVACY.md`.
- **AI Analysis** — the optional feature on the report-comparison page that sends
  patient data to a third-party AI provider (NVIDIA) for a comparison summary.

---

## 3. Eligibility and authorised use

The App is intended for use by licensed healthcare professionals and their
authorised staff, and by patients through the patient portal. You must use the App
only for lawful clinical, administrative and billing purposes, and only in
accordance with applicable law, including the DPDP Act and any rules under it.

---

## 4. Acceptable use

You must **not**:

- use the App to store, transmit or process data you are not authorised to
  handle;
- upload malicious code, or attempt to probe, scan, or breach the App's security
  or access controls;
- access, or attempt to access, another clinic's data, or any data outside your
  role and clinic membership;
- share credentials, or use another person's account;
- use the App to make automated decisions about patients without appropriate
  clinical oversight (see section 6);
- copy, export or reuse patient data for purposes unrelated to the care of that
  patient without a lawful basis;
- use the App in a way that disables or overloads it, or that violates the rights
  of others;
- remove or obscure disclaimers, attribution or notices shown in the App.

---

## 5. Accounts and credential responsibility

- Access is by invitation and clinic membership. A self-registered account with no
  clinic membership is granted no access to patient data by the database's
  row-level security.
- You are responsible for keeping your credentials confidential and for all
  activity under your account. Do not share passwords.
- You must notify `[PRIVACY CONTACT EMAIL — to be filled in]` promptly if you
  suspect your account or credentials have been compromised.
- The provider may suspend or revoke access to protect the App or patients, or
  where these terms are breached.

---

## 6. Clinical responsibility and the AI disclaimer

This section is important.

- **The clinician remains solely responsible for all clinical decisions.** The App
  is a record-keeping and support tool; it does not practise medicine.
- **AI Analysis output is decision support only. It is not a diagnosis, not a
  treatment recommendation, and not a substitute for professional judgement.**
  The output may be incomplete, out of date, or wrong. It must not be relied upon
  as the sole basis for any clinical decision. Every AI-generated summary must be
  reviewed and independently verified by a qualified clinician before it is used.
- **The AI feature transmits patient data to a third party.** Running AI Analysis
  sends the patient's name, laboratory results, vitals, assessment and plan, and
  diabetes records to NVIDIA's hosted API, which may process it outside India. A
  staff member must acknowledge this transfer in the App before it runs. See
  `PRIVACY.md` sections 3 and 6, and `docs/data-processing.md`.
- Users must ensure that any required patient consent is obtained before running
  AI Analysis. The App does not currently keep a patient-facing consent record;
  users must not treat the in-App acknowledgement as a substitute for consent
  where consent is legally required.

---

## 7. Patient data and privacy

- Patient data is processed as described in `PRIVACY.md`. Use of the App is
  subject to that notice.
- Users must follow their clinic's policies on data protection, least-privilege
  access, and handling of health records.
- The provider's security controls are described in `SECURITY.md`. The provider
  does not warrant that the App is free of defects or that data cannot be lost;
  users should maintain their own backups of records they are legally required to
  keep.

---

## 8. Third-party services

The App relies on third-party services, including Supabase, Vercel, Resend and
NVIDIA. Their availability and behaviour are outside the provider's direct
control. See `docs/data-processing.md` for the sub-processor list and current
contractual status (no data-processing agreements are in place at the time of
drafting).

---

## 9. Availability and no warranty

- The App is provided **"as is" and "as available"**. To the extent permitted by
  law, the provider disclaims all warranties, express or implied, including
  merchantability, fitness for a particular purpose and non-infringement.
- **There is currently no service-level agreement (SLA) and no guaranteed uptime.**
  The App may be unavailable during maintenance, outages or third-party failures.
  The App must not be relied upon as the only copy of any record that must be
  preserved.
- No warranty is given that the App will be error-free or uninterrupted.

---

## 10. Limitation of liability

`[LIMITATION OF LIABILITY CLAUSE — to be drafted and capped by counsel in line
with applicable law. This draft does not set a liability cap because doing so
requires a legal determination. Any such clause must be consistent with
non-excludable liability under Indian law.]`

Nothing in these terms excludes liability that cannot lawfully be excluded.

---

## 11. Intellectual property

The App, its source code, design and trademarks remain the property of
`[LEGAL ENTITY]` or its licensors. These terms grant a limited, non-exclusive,
non-transferable right to use the App; they do not transfer ownership. Patient
data belongs to the relevant patients and/or clinics as provided by law.

---

## 12. Suspension and termination

Access may be suspended or terminated for breach of these terms, for security
reasons, or where required by law. On termination, provisions that by their nature
should survive (including sections 6, 7, 10 and 11) will continue to apply.
Retention and deletion of data on termination is described in
`docs/retention-and-deletion.md`.

---

## 13. Changes to these terms

These terms are a draft and will change. Material changes will be dated and
communicated in the App or to the clinic. Continued use after a change takes
effect constitutes acceptance.

---

## 14. Legal entity block

| Field | Value |
|---|---|
| Legal entity | `[LEGAL ENTITY — to be filled in]` |
| Registered address | `[REGISTERED ADDRESS — to be filled in]` |
| Registration number | `[REGISTRATION NUMBER — to be filled in]` |
| Contact email | `[PRIVACY CONTACT EMAIL — to be filled in]` |
| Governing law | `[GOVERNING LAW — to be confirmed by counsel]` |
| Jurisdiction | `[JURISDICTION — to be confirmed by counsel]` |

*Placeholder checklist — fill in before publication: `[LEGAL ENTITY]`,
`[REGISTERED ADDRESS]`, `[REGISTRATION NUMBER]`, `[PRIVACY CONTACT EMAIL]`,
`[GOVERNING LAW]`, `[JURISDICTION]`, `[EFFECTIVE DATE]`, and the limitation-of-
liability clause.*
