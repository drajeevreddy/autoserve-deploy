> **DRAFT — NOT FOR PUBLICATION. This is an internal working document, not a
> patient-facing notice. It is a draft that has not been reviewed by qualified
> legal counsel. The proposed retention periods are practice-based and must be
> confirmed by counsel before they are relied upon. Bracketed placeholders such as
> `[LEGAL ENTITY]` must be filled in first.**

# Retention and Deletion — DocCare / EndoCare

This document sets out a **proposed** retention schedule per data category, the
**current reality** (there is no automation), the manual deletion workflow, how to
service a data-subject access or erasure request, and the audit-log gap. It is the
companion to `PRIVACY.md` and `docs/data-processing.md`, and it references
`SECURITY.md` and `docs/phi-disclosure.md`.

Last reviewed on branch `fix/tenant-isolation`.

---

## 1. Scope and caveats

- The retention periods below are **proposals**, not current system behaviour.
  Nothing in the App enforces them today.
- India does not currently have a single comprehensive statutory retention period
  for private outpatient medical records. The proposed periods are based on common
  clinical-record, limitation-period and tax practice and **must be confirmed by
  counsel**.
- Where a period is required by law (for example, tax or medical-records rules),
  that requirement overrides a deletion request; the data is retained under a
  legal-hold exemption and the rest is deleted.
- All deletion is subject to legal hold and to any ongoing clinical need.

---

## 2. Proposed retention schedule

| Data category | Examples | Proposed period | Rationale | Enforced today? |
|---|---|---|---|---|
| Patient demographics | Name, DOB, gender, contact, address | Life of the clinical record (below) | Needed to identify the record and to support ongoing care | No |
| Clinical records — adults | SOAP notes, vitals, diagnoses, assessments | **7 years** from the date of the last entry | Practice-based; aligned with common medical-record and limitation periods. **Confirm with counsel.** | No |
| Clinical records — minors | Same, for patients under 18 | **Until the patient turns 18, plus 7 years** | Protects a longer window for patients who may bring claims well after adulthood | No |
| Prescriptions | Medicines, dosage, items | Same as the linked clinical record | Part of the clinical record | No |
| Laboratory data | Lab orders, results, values, units, reference ranges | Same as the linked clinical record | Part of the clinical record | No |
| Diabetes records | HbA1c history, blood-sugar logs, assessments | Same as the linked clinical record | Part of the clinical record | No |
| Uploaded documents | Lab reports, prescriptions, consent/ID scans | Same as the record they support | Supporting evidence; deletion must include the storage object | No |
| Appointments and queue | Booking, queue tokens, reminders | **3 years** | Operational/scheduling; shorter-lived than clinical data | No |
| Invoices and payments | Invoices, invoice items, payments | **8 years** | Aligned with tax/accounting records (Income-tax Act books of account; GST). **Confirm with counsel.** | No |
| Account and access data | Login identity, role, clinic membership | Life of the account, plus **1 year** | Security and administration | No |
| Activity/audit log | User, action, resource, timestamp | **3 years** (or aligned to the clinical record) | Auditability while the record exists; see section 7 on immutability | No |
| Reminder / email logs (Resend) | Delivery status, recipient | **90 days** | Operational only | No (provider-side) |
| AI prompts / responses | Prompt sent to NVIDIA, returned summary | **No DocCare retention beyond the request**; the returned summary is shown to staff but is not stored as a record | The route does not persist the prompt or response | Partly — NVIDIA-side retention is **unknown** and must be established in a DPA |
| Backups | Database and storage backups | Provider default, to be documented | Disaster recovery; deleted data may persist in backups until they age out | No |

**Open question on AI:** because the App does not persist AI prompts or responses,
the only copy may live with NVIDIA. NVIDIA's retention and training-use policy is
not documented and must be confirmed in a DPA before the feature handles
identifiable patient data.

---

## 3. Current reality

Be clear about the gap: **there is no automated retention or deletion.**

- No scheduled job deletes data when a retention period elapses.
- Deletion is performed **manually** by an operator.
- Manual deletion is **unverified**: there is no automated check that every
  related row and every storage object was removed.
- The application's document-delete action (`deletePatientDocument` in
  `src/lib/queries.ts`) removes the **database row only**. It does **not** delete
  the underlying object in Supabase Storage, so uploaded files can be **orphaned**
  in the storage bucket after the reference is deleted.
- There is **no deletion log** that records what was deleted, by whom, or when,
  beyond the general activity log.

Consequences: personal data may be retained longer than necessary and may remain
in storage after the user believes it was deleted. Both are compliance gaps.

---

## 4. Deletion workflow (manual, step by step)

The following is a proposed, repeatable manual workflow. It must be validated on a
**non-production copy** first, executed only by an authorized operator with a
service-role/maintenance credential, in a controlled window, with a backup taken
beforehand, and the action recorded in the audit log. It must never be run by an
automated agent and must never target production without approval.

**Step 1 — Inventory.** Enumerate every table with a `patient_id` column and every
storage bucket object under the patient's prefix. Confirm the current table list
against the migrations, because it changes over time.

**Step 2 — Storage objects (do this first).** Delete every object under the
patient's prefix in each bucket. The patient portal uploads to the
`patient_uploads` bucket using the path `{patient_id}/...`; the migrations also
define `patient_documents`, `lab_reports`, `prescriptions` and `avatars` buckets.
Enumerate the buckets rather than assuming one. A database-row delete alone leaves
the file behind.

**Step 3 — Delete rows in foreign-key-safe order.** Some tables cascade from
`patients`; others reference it **without** `ON DELETE CASCADE` and will block a
patient delete or be left behind. Deleting only the `patients` row is therefore
not sufficient.

Cascading from `patients` (deleted automatically when the patient row is deleted):
`patient_allergies`, `patient_medical_history`, `patient_timeline`,
`appointments`, `soap_notes`, `prescriptions`, `patient_documents`,
`patient_notification_prefs`, `hba1c_records`, `blood_sugar_logs`,
`diabetes_assessments`.

**Not** cascading from `patients` (must be handled explicitly): `queue`,
`invoices`, `lab_orders`.

Indicative order for a single patient `P`:

1. Delete storage objects for `P` (step 2).
2. Delete `payments` linked to `P`'s invoices (subject to the financial-retention
   legal hold — if retained, stop and document the exemption).
3. Delete `invoice_items` for `P`'s invoices, then `invoices` where
   `patient_id = P`.
4. Delete `hba1c_records` for `P` **before** `lab_orders`, because
   `hba1c_records.lab_order_id` references `lab_orders` without a cascade.
5. Delete `lab_orders` where `patient_id = P` (this cascades `lab_results`).
6. Delete `prescriptions` where `patient_id = P` (this cascades
   `prescription_items`) **before** deleting appointments, because
   `prescriptions.appointment_id` references `appointments` without a cascade.
7. Delete `queue` rows where `patient_id = P`.
8. Delete `appointments` where `patient_id = P` (this cascades
   `scheduled_reminders`).
9. Delete the `patients` row for `P` (this cascades the remaining child tables in
   the list above).

The order and the exact table set are **indicative** and must be re-verified
against the live schema before use.

**Step 4 — Verify.** Re-run the inventory queries and confirm zero rows and zero
storage objects remain for the patient, across every table and bucket.

**Step 5 — Record.** Append an `activity_logs` entry recording that a deletion was
performed, for which patient identifier (minimally), by whom, and when. The audit
entry itself must not contain the deleted clinical content.

**Step 6 — Backups.** Note that the deleted data may persist in provider backups
until they age out. Document the backup retention period so the deletion can be
described accurately.

---

## 5. Storage objects

- Uploads are stored in Supabase Storage and referenced by
  `patient_documents.storage_path` (and the portal's `patient_uploads` bucket).
- Deleting the row does **not** delete the object. The object must be deleted
  separately through the Storage API.
- `avatars` is a **public** bucket (see `00001_schema.sql`); confirm whether it
  ever holds patient imagery and whether that is appropriate.
- Any future automated deletion must delete storage objects and database rows
  together, in one transaction-like operation, and verify both.

---

## 6. Servicing a data-subject request

**Access (right to a summary of data and processing):**

1. Receive the request at `[PRIVACY CONTACT EMAIL — to be filled in]`.
2. Verify the requester's identity before disclosing anything. Do not disclose to
   an unverified requester.
3. Confirm the request relates to a patient record the requester is entitled to
   access.
4. Compile the personal data held for that patient across the tables in section 4,
   plus the categories of processing and the recipients (sub-processors) from
   `docs/data-processing.md`.
5. Provide the summary in a portable form, redacting other people's data.
6. Respond within the period the DPDP Act and its rules require, or as advised by
   counsel. Record the request and the response.

**Erasure (right to erasure):**

1. Verify identity and the record, as above.
2. Check for a legal-hold exemption: financial records within their retention
   period, an ongoing clinical need, or another legal requirement. If an exemption
   applies, erase what is not exempt and explain what is retained and why.
3. Perform the section 4 deletion workflow, including storage objects.
4. Confirm to the data principal what was erased and what (if anything) was
   retained and why.
5. Record the action in the audit log (section 4, step 5).

**Correction:** update the inaccurate field, record the change, and preserve an
auditable trail without keeping the superseded clinical content longer than the
retention schedule allows.

There is currently **no tooling, template or SLA** for these requests. The process
above is manual and must be written up, owned by a named person, and tested before
launch.

---

## 7. The audit-log gap (intentional immutability)

`activity_logs` is designed to be **append-only**. The migrations (`00016`,
`00017`) grant only read and insert policies — there is no update or delete
policy — so through the application an audit row cannot be altered or removed.

This creates a direct conflict with the right to erasure:

- An audit row may contain a `user_id` and a `resource_id` that refer to a data
  principal, and free-text `details`.
- Because the log cannot be edited, an erasure request **cannot** remove a data
  principal's reference from the audit log through the App.
- The log can only be cleaned, if at all, by a privileged operator or database
  owner, which would defeat the tamper-evidence the log exists to provide.

Proposed handling (to be confirmed by counsel):

1. Keep audit data **minimal and pseudonymous** where possible — prefer
   identifiers over names, and avoid patient content in `details`.
2. Adopt a defined retention period for the log (section 2) after which entries are
   removed in bulk, rather than per-request.
3. Document in `PRIVACY.md` that audit records are retained under a legal/audit
   basis and are exempt, in part, from erasure.
4. Ensure the erasure action itself is logged, so the log remains complete.

This tension is unresolved and is a documented open item.

---

## 8. Open gaps blocking public launch

1. **No automation:** nothing enforces retention or triggers deletion.
2. **Unverified manual deletion:** no check that all rows and all storage objects
   are removed.
3. **Orphaned storage objects:** row deletion leaves files behind.
4. **No deletion tooling or log** for data-subject requests, and no SLA.
5. **Audit-log immutability** cannot satisfy a full erasure request (section 7).
6. **Backup retention** is undocumented, so "deletion" cannot be described
   accurately.
7. **NVIDIA retention is unknown**, so the AI feature's data lifecycle cannot be
   described.
8. **No legal-hold rules** defined, so operators cannot reliably tell which data
   must be kept.
9. **Retention periods are proposals**, not approved policy.

---

## 9. References

- `PRIVACY.md` — patient-facing notice (retention and rights).
- `docs/data-processing.md` — sub-processor register and pre-launch action list.
- `docs/phi-disclosure.md` — existing technical note on PHI handling.
- `SECURITY.md` — enforcement layers and service-role policy.
