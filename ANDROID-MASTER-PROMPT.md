# MASTER PROMPT — DocCare Android App (native, production, no AI slop)

You are building the **native Android client** for DocCare / EndoCare, an existing
and already-deployed multi-clinic EMR. This document is the complete brief: the
backend you must build against, the security invariants you may not break, the
screen inventory, and the design system with explicit anti-slop rules.

Read this entire file before writing a line of code. Where it says MUST, there
is no discretion. Where it says DECIDE, stop and ask the owner.

---

## 0. How to use this document

- Work in a **new repository** (`doccare-android`). Do not add Android code to
  the web repo.
- Deliver in the **phases** in §13, one mergeable phase at a time. Do not start
  a phase before the previous phase's acceptance criteria pass.
- If something here contradicts the live backend, **the live backend wins** —
  verify against the real schema/endpoints, then update this document in the
  same commit.
- Never guess an API shape. Introspect it (§3.6).

---

## 1. What the product is

An EMR (electronic medical records) system for endocrinology / diabetes
practices in India. Currency INR, locale `en-IN`. It is **not** a consumer
wellness app and must never look like one — see §10.

Patients are seen in a clinic; staff walk a queue, record vitals and SOAP notes,
issue prescriptions, order labs, raise invoices. A patient may log into a
read-mostly portal to see their own appointments, labs, prescriptions and
shared documents.

**Personas and roles** (from `public.roles`): `super_admin`, `clinic_admin`,
`doctor`, `nurse`, `receptionist`, `pharmacist`, `lab_technician`, `accountant`,
`patient`. Capability comes from the role; **data access comes from clinic
membership** — see §4.

---

## 2. What already exists (do not rebuild the backend)

| | |
|---|---|
| Web app repo | `github.com/drajeevreddy/doccare` (Next.js 15 App Router) |
| Supabase project ref | `cnsuyhmtbqdxsxloyljq` (Postgres, region ap-southeast-1 / Singapore) |
| Production web | `https://endocare-gold.vercel.app` (Vercel project `cardzey/endocare`) |
| Migrations | `supabase/migrations/00001…00020` — applied to production |
| RLS test suite | `tests/rls/` — 48 assertions, `npm run test:rls` |
| Edge functions | `patient-crud`, `appointment-manager` (JWT-verified, RLS-bound) |

The Android app is **a first-class client of the same backend**. It talks to
Supabase directly (PostgREST + Auth + Storage) using the **public anon key and
the signed-in user's JWT**. It is not a wrapper around the website, and there is
no bespoke REST API to build.

---

## 3. Backend facts you must build against

### 3.1 Data model (final state after migration 00020)

Tenant root is `clinics`. Membership is `clinic_staff` (user ↔ clinic, role,
`is_primary`). Every clinic-owned row carries `clinic_id` (NOT NULL on
`patients`, `appointments`, `queue`, `invoices`, `doctors`, `medicines`,
`clinic_staff`, `lab_tests`, `auto_reminder_config`, `auto_reminder_logs`).

- **Auth/tenancy:** `auth.users` → `profiles` (id, email, full_name, role), `roles`, `permissions`, `clinics`, `clinic_staff`
- **Clinical:** `patients` (+`auth_user_id` portal link), `patient_allergies`, `patient_medical_history`, `patient_timeline`, `patient_documents`, `appointments`, `queue`, `soap_notes` (vitals are a JSONB column on the note), `prescriptions` + `prescription_items`, `lab_orders`, `lab_tests`, `lab_results`, `hba1c_records`, `blood_sugar_logs`, `diabetes_assessments`, `doctors`, `doctor_availability`
- **Operations:** `invoices`, `invoice_items`, `payments`, `medicines`, `clinic_settings` (holds `nvidia_api_key`), `activity_logs`, `patient_notification_prefs`, `scheduled_reminders`, `auto_reminder_config`, `auto_reminder_logs`
- **Storage buckets:** `patient_documents`, `lab_reports`, `prescriptions` (private), `avatars` (public), `patient_uploads` (patient files, private)

Derived-clinic helper functions exist and are what policies use:
`is_clinic_member(clinic_id)`, `can_access_clinic(clinic_id)`, `is_staff()`,
`is_admin()`, `is_super_admin()`, `user_role()`, `current_clinic_id()`,
`patient_in_my_clinic()`, `appointment_in_my_clinic()`,
`invoice_in_my_clinic()`, `prescription_in_my_clinic()`,
`lab_order_in_my_clinic()`, `patient_is_me(patient_id)`.

Enums: `appointment_status` (scheduled, checked_in, in_progress, completed,
cancelled, no_show, rescheduled), `invoice_status` (draft, pending, paid,
overdue, cancelled, refunded).

### 3.2 Authorization model — read this twice

Row Level Security is the **authority**. The client's job is to authenticate and
then render exactly what the database returns. There is no client-side
permission table to maintain and no reason to pre-filter by `clinic_id` for
security (RLS already does it) — you filter for **UX**, not for safety.

- The app **MUST NOT** contain, request, or embed `SUPABASE_SERVICE_ROLE_KEY`
  or any other elevated key. Only `NEXT_PUBLIC_SUPABASE_URL` (equivalently the
  project URL) and the **anon/publishable key** ship in the app.
- A user with no `clinic_staff` row sees **nothing**. Do not "helpfully" fall
  back to a cached or previously-seen dataset for a different account.
- Do not create a second source of truth for who may see what. If a screen is
  empty, that is often correct — see §10.9 for how to present that.

### 3.3 Signup and identity

- Signup may be **invitation-only** (server flag). The web app gates it on
  `NEXT_PUBLIC_ALLOW_PUBLIC_SIGNUP`; treat signup as optional and degrade to
  "ask your clinic administrator" rather than assuming you can create accounts.
- Passwords: **minimum 10 characters, with a lowercase letter, an uppercase
  letter and a digit** (mirrors `lower_upper_letters_digits`). Enforce and
  explain the same rules client-side; the server enforces them regardless.
- Email confirmation may be required before first sign-in.
- Roles are **never** taken from client-supplied signup metadata. Never send a
  `role` during signup expecting it to stick — privileged roles are granted
  server-side.

### 3.4 Patient portal access (migration 00020) — critical

Portal access is bound to an **explicit administrator-created link**,
`patients.auth_user_id`, and **never** to `patients.email` (a staff-typed,
unverified value).

- A patient account sees its own record only when an admin has linked it.
- If unlinked, show "no record is linked to this account — contact your clinic".
  Do not attempt to claim a record by matching the signed-in email. That is
  exactly the vulnerability that was removed; re-implementing it in the app
  would reinstate it.
- Staff who are not the linked patient must not reach patient-portal screens.

### 3.5 The AI feature — PHI leaves the device and the clinic

`POST /api/ai/analyze` (web) sends the following to **NVIDIA's** hosted API
(`https://integrate.api.nvidia.com/v1/chat/completions`, model
`meta/llama-3.1-70b-instruct`):

> patient **name**; laboratory results (values, units, reference ranges);
> vitals (BP, pulse, glucose, temperature, SpO2, respiratory rate); latest and
> previous assessment/plan; HbA1c history; blood sugar logs.

**No Data Processing Agreement is in place with NVIDIA.** The Android app MUST
reproduce the web app's controls, not weaken them:

1. An **always-visible** notice naming the processor, the endpoint, the model
   and the data categories — not a toast, not a one-time dialog, not buried in
   Settings.
2. An explicit **patient-consent acknowledgement** checkbox that gates the
   action; the button stays disabled until it is ticked.
3. The acknowledgement **resets after every run** and on patient change.
4. Every egress is auditable (the web route writes an `activity_logs` row).
5. If the clinic has no NVIDIA key configured, say so plainly; do not silently
   fail or retry.

### 3.6 Introspect, do not assume

Before implementing any query, confirm the table/column/view actually exists and
what it is named. You have the anon key and a test account; use PostgREST's
OpenAPI document:

```
GET {SUPABASE_URL}/rest/v1/            # OpenAPI/Swagger for every exposed table+view
```

Treat that as the source of truth for column names and types, and mirror
`kotlinx.serialization` models from it. Never invent a column.

### 3.7 API surface the app may use

| Endpoint | Auth | Notes |
|---|---|---|
| Supabase Auth (`/auth/v1`) | anon key | password sign-in, refresh, reset, MFA-later |
| Supabase PostgREST (`/rest/v1`) | user JWT | all data access; RLS applies |
| Supabase Storage (`/storage/v1`) | user JWT | document download/upload; private buckets need signed URLs |
| `GET /api/appointments/{id}/ics` | **session required** | returns `text/calendar`; pass the user JWT |
| `POST /api/ai/analyze` | **staff session** | rate-limited (5/min/user); the PHI path in §3.5 |
| `/api/cron/*`, `/api/send-reminder` | `CRON_SECRET` | **server-only — the app must never call these** |

Appointment reminders are sent **server-side** (email, via the cron job). The
Android app does not send reminders; it displays their true state (§3.8).

### 3.8 Honesty rules (this codebase has been burned by lying UI)

- A reminder shown as "sent" must have actually been delivered. The backend now
  distinguishes sent / not sent (email not configured) / failed. Surface that
  distinction — do not collapse it into a green tick.
- Errors from writes must reach the user. Several server paths previously
  swallowed failures and returned success. Do not repeat that pattern: no
  optimistic success without confirmation from the backend.

---

## 4. Security invariants (MUST, non-negotiable)

1. **No elevated keys in the app.** Anon key + user JWT only. No service role,
   no `CRON_SECRET`, no NVIDIA key. The NVIDIA key lives in `clinic_settings`
   and is read by the server, never by a client.
2. **RLS is the boundary.** Never cache across accounts. On sign-out, wipe
   session, tokens, cached rows, images and any derived index.
3. **PHI never leaves the device into logs.** No PHI in Logcat, crash reports,
   analytics, A/B tooling or deep links. Redact in `Release` builds via a
   logging facade that drops everything above DEBUG, and verify with a test.
4. **`FLAG_SECURE` on every screen that can display PHI** (patient lists and
   detail, consultation, prescriptions, labs, billing, documents, AI analysis).
   Block screenshots and screen recording.
5. **Screen-blur / hide content in the Recents thumbnail.**
6. **Encrypted, Keystore-backed token storage.** Use
   `EncryptedSharedPreferences` (or DataStore + Keystore-wrapped key). Never
   plain SharedPreferences, never a world-readable file.
7. **Biometric (or device-credential) app lock**, re-armed on cold start and
   after a configurable idle timeout, with a short grace period.
8. **Notifications must not contain PHI.** "You have an appointment tomorrow"
   is acceptable; the patient name in the notification body is not, unless
   lock-screen redaction is explicitly configured by the user.
9. **No clipboard of clinical values** without an explicit user copy action, and
   mark sensitive clips (`ClipDescription.EXTRA_IS_SENSITIVE`).
10. **Certificate pinning** to the Supabase and app domains, with a documented
    rotation plan (pin rotation is a launch blocker if you cannot rotate).
11. **Cleartext traffic disabled** (`usesCleartextTraffic=false`, network
    security config), backups disabled for PHI cache (`allowBackup=false` or an
    explicit exclusion ruleset).
12. **Deep links** must not carry PHI or tokens in the URL; use short-lived,
    one-time handles resolved after authentication.
13. **Every write is authenticated and authorized by RLS**; the app never
    bypasses it by writing through an edge function with a broader key.
14. **No PHI in the app's own database without encryption at rest** — if you
    cache locally, use `SQLCipher`/Room with an encrypted key, or cache
    non-identifying metadata only. DECIDE with the owner before caching PHI.

---

## 5. Platform and stack decisions

**Language/UI:** Kotlin, Jetpack Compose (Material 3 as the *component* base,
with DocCare tokens overriding it — see §9.2). No XML layouts, no WebView, no
cross-platform framework. `minSdk 26`, `targetSdk` latest stable,
`compileSdk` latest stable.

**Architecture:** single-module `app` initially, or `:app` + `:core:*` +
`:feature:*` if the team is larger than one. Clean-ish layering:
`data` (Supabase + Room + DataStore) → `domain` (use cases, thin) →
`ui` (Compose screens + ViewModels, `StateFlow<UiState>`). No god-objects; no
repositories that know about Compose.

**Libraries (all current stable — check versions, do not pin from memory):**

| Concern | Use |
|---|---|
| Supabase | `supabase-kt` (postgrest-kt, auth-kt, storage-kt, realtime-kt optional), Ktor engine |
| DI | Hilt |
| Serialization | `kotlinx.serialization` |
| Async | Coroutines + Flow |
| Navigation | `androidx.navigation:navigation-compose` (type-safe routes) |
| Persistence | DataStore (prefs/tokens) + Room (only if offline cache approved) |
| Images | Coil |
| Background | WorkManager (only for non-PHI, non-critical jobs; reminders are server-side) |
| Charts | A Compose-native chart (e.g. Vico). **Do not** port `recharts`. |
| PDF export | Generate server-side or via `PdfDocument`; do not embed a JS PDF lib |
| Testing | JUnit5, Turbine, `compose-ui-test`, MockK, MockWebServer |
| Static analysis | ktlint + detekt in CI; `-Werror` on warnings you control |

**Explicitly banned:** dynamic colour / Material You theming (brand must be
stable), WebView-based screens, a second HTTP path that bypasses RLS, any
analytics SDK that is not on the owner's approved sub-processor list (§14).

---

## 6. Module blueprint

```
app/                 Application, MainActivity, DI wiring, navigation host
core/
  designsystem/      DocCareTheme (tokens from §9), typography, spacing,
                     reusable components: DcCard, DcSectionHeader, DcMetric,
                     DcStatusPill, DcEmptyState, DcTextField, DcButton,
                     DcDataTable, DcToolbar, DcKeyValueRow
  common/            Result types, dispatchers, logging facade, formatters
                     (date/₹/age/BMI — port the web's rules, see §11.4)
  security/          TokenStore (Keystore), AppLockController, SecureFlag,
                     SensitiveLog, certificate pinning config
  data/              Supabase client, DTOs, mappers, repositories
feature/
  auth/ dashboard/ patients/ appointments/ consultation/ prescriptions/
  laboratory/ billing/ analytics/ compare/ history/ reminders/ settings/
  pharmacy/ mySchedule/ kiosk/ queueboard/ portal/
```

Naming: `FeatureScreen`, `FeatureViewModel`, `FeatureUiState`,
`FeatureRepository`. One screen = one `@Composable` that takes state and
callbacks; screens never talk to repositories directly.

---

## 7. Screen inventory

Tiers are build order. Every screen lists what it must actually do — an empty
shell is not "done".

### P0 — the product is unusable without these

**Auth**
- `SignIn` — email + password, forgot-password, optional Google (DECIDE whether
  to ship Google sign-in; the web has it, the Android flow needs its own
  redirect scheme). Show server errors verbatim; do not invent friendlier lies.
- `ForgotPassword` / `ResetPassword` — same password rules as §3.3.
- `SignUp` — only if the server allows it; otherwise an invitation-only notice.
- `VerifyEmail` — resend confirmation, explain the state.

**Dashboard** — clinic overview. Metric cards (appointments today, active
patients, revenue today, follow-ups due), live queue summary, today's
appointments, recent activity, quick stats. Refresh on resume; never show stale
numbers as current.

**Patients** — searchable, filterable list (name / ID / phone), with age·gender,
blood group, diagnosis, last visit, status. Row → detail.
**New patient** — full registration: personal, contact, address, medical,
emergency contact, insurance. Required: first name, last name, date of birth.
**Patient detail** — header (demographics, BMI, blood group, diagnosis, last
visit), then tabs: **Documents · Allergies · Billing · Insurance · Timeline**.
Plus: **Start consultation**, **Edit**, and the **portal access control**
(link/revoke the account by email — admin only, §3.4).

**Appointments** — month and day views, create / reschedule / cancel, check-in
(creates a queue token), per-row **ICS export** (§3.7), doctor availability
context.

**Consultation** — queue view (waiting / in consultation / checked in), and the
SOAP workspace for a patient: vitals capture (BP sys/dia, pulse, temperature,
glucose, SpO2, respiratory rate), Subjective / Objective / Assessment / Plan,
prescription builder, lab-order selection, consultation history. Save draft and
complete.

**Prescriptions** — list (search by patient / ID / doctor), create (diagnosis +
medicine lines with dosage, frequency, duration, instructions), and export.

### P1 — needed to run a clinic day

**Laboratory** — lab orders (create, enter results with units/reference range/
abnormal flag) and the test catalog.
**Billing** — invoices (list, create, mark paid), totals and status.
**Analytics** — revenue trend, patient outcomes, activity log.
**History** — all past consultations, searchable, filterable by "has diagnosis"
/ "has vitals".
**Reminders** — today / upcoming / history, per-appointment send, honest
delivery state (§3.8).
**Settings** — clinic information, doctors, billing defaults, reminder
configuration and stats, and the AI key field (admin only, masked, never logged).
**Compare** — patient report comparison (latest vs previous labs, HbA1c trend,
previous vs latest note) **plus the AI analysis with the §3.5 disclosure and
consent gate**.

### P2 — role-specific and shared-device surfaces

**Pharmacy** — medicine inventory, stock adjustment, stock-movement history.
**My schedule** (doctors) — weekly availability editor.
**Kiosk** — staff-authenticated check-in: name → doctor → token.
**Queue board** — large-type waiting-room display; auto-refresh; no PHI beyond
first name + token (DECIDE with the owner exactly what may be shown in a public
space).
**Patient portal** — for the `patient` role and only for a linked account
(§3.4): appointments (with calendar export), lab results, prescriptions,
documents (upload/download/delete), profile, notification preferences.

---

## 8. Offline behaviour

The clinic network is not reliable; assume it drops.

- **Read:** cache the last successful response per screen, keyed by account +
  clinic. Show a clear "last updated hh:mm" and an offline indicator. Never
  present cached data as live.
- **Write:** do **not** queue clinical writes for background sync in v1. A
  prescription or SOAP note that silently syncs later is a patient-safety
  problem. Require connectivity for writes and fail loudly.
- **Cache scope:** wipe everything on sign-out and on account switch. Encrypt
  at rest if PHI is cached (§4.14).

---

## 9. Design system — port this, do not reinvent it

### 9.1 Tokens (light)

| Token | Value | Use |
|---|---|---|
| `bg` | `#FAFAFA` | app background |
| `surface` | `#FFFFFF` | cards, sheets, toolbars |
| `border` | `#E5E7EB` | the primary separator (hairline, 1dp) |
| `primary` | `#111827` | text, primary buttons, brand mark |
| `secondary` | `#6B7280` | labels, metadata, inactive |
| `success` | `#16A34A` | paid, completed, within range |
| `warning` | `#F59E0B` | due soon, low stock, borderline |
| `error` | `#DC2626` | failed, critical, out of range |
| `accent` | `#3B82F6` | interactive + selected only |
| `accentLight` | `#EFF6FF` | accent-tinted fills |
| `hover` | `#F3F4F6` | pressed/selected surface |
| `ring` | `#111827` | focus outline |

Dark mode: `bg #0F172A`, `surface #1E293B`, `border #334155`,
`primary #F1F5F9`, `secondary #94A3B8`, `success #22C55E`, `warning #FBBF24`,
`error #EF4444`, `accent #60A5FA`, `accentLight #1E3A5F`, `hover #334155`,
`ring #60A5FA`. Shadows collapse to a single subtle value in dark.

### 9.2 Compose mapping

```
Radius:  sm 4dp · md 6dp · lg 8dp · xl 12dp · 2xl 16dp
Spacing: 4dp grid — 2,4,8,12,16,20,24,32,40,48,64...
Type:    Inter (bundle the font; do not rely on system default)
         xs 12/16 · sm 14/20 · base 16/24 · lg 20/28 · xl 24/32 · 2xl 32/40
         weights: 400 regular · 500 medium · 600 semibold
Shadow:  sm 0/1/2 5% · md 0/4/6 10% · lg 0/10/15 10% (overlays only)
```

Map these into a `DocCareTheme` object and expose them through
`MaterialTheme.typography`/`shapes`, but store the **source of truth** in one
Kotlin file with the same names as the tokens above so the two platforms can be
diffed by eye.

### 9.3 Material 3 overrides

Adopt Material 3 components, override the palette entirely. **The default
Material purple must not appear anywhere.** Disable dynamic colour. Use
`Surface`/`Card` with `border` hairlines rather than default elevation.

### 9.4 Iconography

Line icons, 1.5–2dp stroke, optically aligned to the 4dp grid, 16/18/20/24dp
sizes. The web uses Lucide; use the closest Material Symbols **outlined**
equivalent, or vendor Lucide SVGs, and keep the mapping consistent. **No emoji,
ever, in any string, empty state, label or notification.**

---

## 10. Design rules — "no AI slop"

This is the part most likely to be got wrong. A generic, over-decorated,
pastel-gradient dashboard is a failed deliverable even if it compiles. The
reference is a **clinical instrument**, not a marketing site: the closest
mainstream analogues are Stripe's dashboard, Linear and a well-made medical
records terminal.

### 10.1 The aesthetic in one line

Neutral paper-and-ink, hairline structure, dense but calm, one accent colour
used as a signal, numbers that line up in columns, and nothing on screen that
does not carry information.

### 10.2 DO

- **Structure with hairlines, not shadows.** 1dp `border` lines and surface
  contrast do the separating. Shadows are for genuinely floating things only
  (dialogs, menus, FABs, bottom sheets).
- **Near-square corners.** Cards use `lg` 8dp, inputs/buttons `md` 6dp. Reach
  for `2xl` 16dp only for sheets and dialogs.
- **Tabular figures everywhere numbers appear** — lab values, dosages, tokens,
  money, dates. Columns must align digit-for-digit. Use
  `FontFeatureSetting("tnum")` / `FontVariation.Settings`.
- **Uppercase micro-labels** for section headers and field labels: 11sp,
  `secondary`, letter-spacing ~0.06em, medium weight. This is the single
  strongest "not AI-generated" signal in the existing product — keep it.
- **Dense by default.** A doctor should get a patient's identity, risk and today
  at a glance without scrolling. Prefer 12–16dp padding over 24–32dp.
- **One accent.** `accent` means "interactive / selected / linked" and nothing
  else. Semantic colours mean what they say: `success` = good outcome,
  `warning` = attention, `error` = bad. No decorative colour.
- **Typographic hierarchy over decoration.** Size and weight create structure;
  borders and whitespace create grouping.
- **Explicit states** for every async surface: loading, empty, error, offline,
  permission-denied. The empty state is one plain sentence and one action.
- **Real labels.** "Creatinine", "HbA1c 8.1% (high)", "Due 3 days ago" — not
  "Metric 1", not "No data available at this time".

### 10.3 DON'T — the slop list

- No gradients (button, card, header, background). No "mesh gradient" heroes.
- No glassmorphism, frosted/blurred cards, or translucent panels.
- No floating blobs, wavy SVGs, abstract "data" shapes, decorative dots/rings.
- No cream, beige, warm-sand or pastel-tinted app backgrounds. The paper is
  `#FAFAFA`, surfaces `#FFFFFF`.
- No purple/violet "AI product" palette, no neon, no dark-mode-only aesthetics.
- No emoji as icons, status, empty states, or in copy. Not one. Not "✨".
- No illustration of people, mascots, 3D characters, or stock photography.
- No oversized rounded cards with 40dp+ corners, and no pill-shaped everything.
- No drop shadow on every card, and no shadow used as a substitute for a border.
- No giant hero numerals with marketing microcopy ("1,024 ✦ records managed!").
- No animated shimmer skeletons, confetti, lottie celebrations, bouncing
  loaders, or carousels that move on their own.
- No chat-bubble UI invented for the AI feature — it is an analysis panel.
- No invented features to fill a screen: no streaks, no "insights" cards, no
  motivational copy, no gamification, no scores that do not exist in the data.
- No placeholder lorem ipsum, no fake sample patients in shipped builds.
- No rewriting clinical terminology into consumer language.

### 10.4 Layout

- 4dp grid. Screens are `Column`/`LazyColumn` with 16dp horizontal padding on
  phones, 24dp on ≥600dp width.
- Form fields stack; on ≥600dp they go two-up. Long forms group into labelled
  sections, never one endless column.
- Tables scroll horizontally rather than truncating clinical values.
- Support `≥600dp` (tablet/foldable) with a **list-detail** layout, and
  `ChromeOS`/desktop-class windowing. Do not just stretch the phone layout.
- Edge-to-edge with correct inset handling; the content scrolls under the bars.

### 10.5 Components to build once, reuse everywhere

`DcCard` (surface + hairline + optional section header), `DcSectionHeader`
(uppercase micro-label + optional trailing action), `DcMetric` (label, value in
tabular figures, optional trend/status), `DcStatusPill` (semantic colour, never
decorative), `DcKeyValueRow`, `DcDataTable`, `DcEmptyState`, `DcErrorState`,
`DcTextField` (label above, error below, helper text), `DcButton`
(primary/secondary/ghost/destructive), `DcToolbar`, `DcFilterBar`,
`DcConfirmSheet` for destructive actions, `DcBanner` (the PHI disclosure).

### 10.6 Motion

Purposeful and brief: 150–200ms for state changes, 200–250ms for navigation,
standard easing. Shared-element transitions for list → detail where it clarifies
continuity. No bounce, no spring overshoot, no parallax, no auto-playing
animation. Respect "remove animations" accessibility settings. Nothing moves
unless the user caused it or data changed.

### 10.7 Accessibility (treated as a design rule, not a checkbox)

- Minimum touch target 48dp; primary actions reachable one-handed.
- Body text ≥14sp; nothing below 12sp.
- Contrast ≥4.5:1 for text, ≥3:1 for UI borders against adjacent surfaces.
- Dynamic type up to 200% with no clipping or truncation of clinical values.
- `contentDescription` derived from data ("HbA1c 8.1 percent, above range"),
  not from the icon ("chart icon"). Decorative nodes are excluded.
- TalkBack traversal order matches visual order; headings are marked.
- Never encode meaning in colour alone — pair with text or an icon.
- Test with TalkBack, a screen magnifier, and the largest font setting.

### 10.8 Theme

Ship **both** light and dark, defaulting to the system setting. Dark uses the
tokens in §9.1 — it is a designed mode, not an inverted hack. No third theme.

### 10.9 Honest states (design, not just code)

- Empty because the caller has no clinic membership: say so plainly, with the
  action they need ("Your account is not attached to a clinic yet").
- Empty because there is no data yet: one sentence, one action.
- Offline: a persistent, quiet indicator plus "last updated".
- Permission denied: explain the role needed; do not show a broken screen.

---

## 11. Functional correctness requirements

1. **Dates.** The web app uses local (IST) dates in places and UTC in others —
   the `localDateKey()` helper exists because `toISOString()` shifts "today" by
   a day for India. Do the same: all date bucketing uses the device local
   calendar, and never `Instant.toString().take(10)`.
2. **Money.** INR, `₹`, no decimals where the web shows none. Never float for
   money — integer paise or `BigDecimal`.
3. **Double booking.** The database rejects overlapping appointments for the
   same clinic + doctor + slot (`23P01`). Catch it and present "that slot is
   already booked", not a generic failure.
4. **Queue tokens.** Allocated atomically server-side and unique per clinic per
   day. Retry-on-conflict is the server's job; the app just shows the token.
5. **Validation parity.** Mirror the web's required fields exactly (e.g. new
   patient requires first name, last name, date of birth) and let the server win
   when they disagree.
6. **Numeric clinical values.** No rounding for display that changes meaning
   (HbA1c 8.14 → 8.1 is fine; 8.14 → 8 is not). Show units and reference range
   together, and flag out-of-range values with the `error`/`warning` tokens.
7. **No silent truncation.** Lists paginate or say how many are hidden.

---

## 12. Testing

- **Unit:** mappers, formatters (dates in IST, money, age/BMI), validators
  (password rules, required fields), ViewModel state machines with Turbine.
- **Integration:** repositories against **MockWebServer** replaying real
  PostgREST JSON captured from the live schema (anonymised).
- **Compose UI tests:** every P0 screen — loading, populated, empty, error,
  offline; TalkBack content descriptions; 200% font scale.
- **Security tests:** assert no PHI is written to the log facade; assert
  `FLAG_SECURE` is set on PHI screens; assert sign-out clears the cache and
  tokens; assert the service-role key string appears nowhere in the APK
  (`grep` the built artifact — make it a CI gate).
- **Manual matrix:** phone, small phone, tablet/foldable, Android 26 and latest,
  light/dark, airplane mode, revoked session (expired refresh token),
  account with no clinic membership, patient role with a linked record, patient
  role with **no** linked record.
- **Regression guard:** the backend's `tests/rls/` (48 assertions) must still
  pass. If the app prompts a schema change, that change needs a migration plus
  assertions — never a client-side workaround.

---

## 13. Phases and acceptance criteria

**Phase 0 — foundation.** Project skeleton, Hilt, theme with the §9 tokens,
CI (ktlint, detekt, unit tests, assembleDebug + release), logging facade,
`DocCareTheme` preview catalogue of the §10.5 components.
*Exit:* CI green; a preview screen renders every primitive in light and dark;
no Material purple anywhere.

**Phase 1 — auth and shell.** Sign-in, refresh, sign-out, password reset,
secure token storage, app lock, `FLAG_SECURE` policy, navigation shell with the
§7 nav structure.
*Exit:* sign-in against production works; kill/relaunch keeps the session; sign-out
wipes everything; screenshot blocked on a PHI screen; session expiry returns to
sign-in with an explanation, not a crash.

**Phase 2 — read path.** Dashboard, patients (list + detail incl. tabs),
appointments, history. Read-only.
*Exit:* a real clinic account sees exactly what the web app shows for the same
account — no more, no less — and an account with no clinic membership sees the
§10.9 "not attached" state.

**Phase 3 — write path.** New patient, appointment create/reschedule/cancel,
check-in, SOAP + vitals, prescription create, lab order + results, invoice
create/mark paid.
*Exit:* every write round-trips and appears in the web app; errors surface with
real messages; double-booking shows the specific conflict.

**Phase 4 — the sensitive surfaces.** Compare + AI analysis with the §3.5
disclosure and consent gate; documents upload/download (signed URLs); billing
and analytics; settings; reminders with honest state.
*Exit:* the disclosure is always visible on the AI screen; analysis is
impossible without the acknowledgement; the acknowledgement resets after every
run; the egress is auditable; no PHI in logs (verified by test).

**Phase 5 — role and shared-device surfaces.** Pharmacy, doctor schedule,
kiosk, queue board, patient portal (§3.4).
*Exit:* each surface is correctly gated by role **and** by RLS; the portal shows
nothing for an unlinked account; the queue board shows only what the owner
approved for a public space.

**Phase 6 — hardening.** Certificate pinning with a rotation plan, offline
behaviour polish, accessibility audit, large-screen layout, performance pass
(jank <1% on the patient list and SOAP screen at 60/120Hz), release signing,
Play Store listing, privacy policy link (`PRIVACY.md`), data-safety form
(declare health data, encryption in transit, deletion available).
*Exit:* the Play data-safety declaration matches reality; a restored backup of
the signing key is proven; pinned-cert rotation is documented and rehearsed.

---

## 14. Ground rules

- **Never** run `supabase db push`, `supabase functions deploy`, or `vercel
  --prod`. The production database holds real clinical data.
- **Never** put an elevated key in the app or its CI secrets beyond what is
  needed to build.
- **Never** add a client-side permission model that duplicates RLS.
- **Never** cache PHI without the owner's decision and encryption.
- **Never** weaken the AI disclosure, the portal account link, or the honest
  reminder state.
- **Never** ship placeholder content, TODO screens or lorem ipsum.
- Report blockers honestly; do not mark a phase done because the code compiles.
- A phase is done when its acceptance criteria are **observed**, on a real
  device, against the real backend.

---

## 15. Open decisions for the owner (ask, do not assume)

1. **Google Sign-In** on Android — ship it, or email + password only?
2. **Offline PHI cache** — allowed (encrypted Room) or forbidden (metadata only)?
3. **Queue board contents** in a public waiting room — what exactly may be shown?
4. **App lock** — biometric required, optional, or off?
5. **Analytics/crash reporting** — which vendor, or none? Any new vendor is a
   sub-processor change and needs a DPA (`docs/data-processing.md`).
6. **Distribution** — Play Store (public, needs the data-safety declaration and a
   privacy policy URL) or managed/internal distribution?
7. **Pharmacy scope** — is inventory part of the mobile product at all, or
   desktop-only?
8. **Package name and signing ownership** — who holds the upload key, and where
   is the backup?

---

## 16. Definition of done

- All P0–P2 screens implemented and reachable by the roles that should reach
  them, verified against production with at least two tenants' worth of data in
  the test environment.
- No screen renders a state it cannot justify: loading, empty, error, offline,
  denied are all designed (§10.9).
- The security invariants in §4 hold, each with a test.
- The design checklist in §10.3 is clean — a reviewer must be able to point at
  any pixel and say what information it carries.
- `tests/rls/` still passes; CI (lint, static analysis, unit, UI, APK secret
  scan) is green on `main`.
- The Play data-safety declaration, privacy policy link and the sub-processor
  list match what the app actually does.
