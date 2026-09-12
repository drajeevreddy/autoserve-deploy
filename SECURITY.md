# Security model

This document describes what DocCare/EndoCare enforces, where each control lives
in the codebase, and what is still outstanding. It is written for engineers and
operators, not for end users (no user-facing copy is stored here).

The app stores protected health information. The controls below exist because the
earlier version of this codebase served protected pages to anonymous visitors,
trusted a client-supplied role at signup, and used the service-role key without
authorization. Those defects were fixed on the `fix/tenant-isolation` branch and
are the reason for the layered design described here.

## 1. Enforcement layers

Access is enforced at four layers. A failure in one is not expected to be a data
breach, because the others still apply.

### 1.1 Routing: default-deny middleware (`src/middleware.ts`)

Every path requires an authenticated session unless it is explicitly listed as
public. The public set is small:

```
/auth        login, signup, verify, forgot/ reset-password, callback
/portal      patient self-service (its data actions still require a session)
/robots.txt  /sitemap.xml  /favicon.ico
```

Anything else, including `/pharmacy`, `/reminders`, `/history`, `/compare`,
`/queue-board`, `/kiosk` and `/doctors/schedule`, redirects an anonymous visitor
to `/auth/login`. The root `/` redirects to `/dashboard` when signed in and
`/auth/login` otherwise.

`/api/*` is deliberately excluded from the middleware matcher: those handlers
authenticate themselves and must return a real `401` (not a `307` to the login
page) so that callers such as cron and integrations can tell the difference.

### 1.2 Per-action authorization (`src/lib/auth.ts`)

Server actions are not trusted just because a page rendered. Every exported
server action in `src/lib/queries` begins with one of the helpers in
`src/lib/auth.ts`, which resolve identity and clinic **from the session server
side** — never from a request body, cookie value, or query parameter:

| Helper | Allows |
|---|---|
| `requireUser()` | any signed-in user |
| `requireCaller()` | any signed-in user, returns role + clinic |
| `requireStaff()` | any non-patient role |
| `requireClinic()` | staff with a resolved clinic membership |
| `requireClinicAdmin()` | `clinic_admin` or `super_admin` |
| `isStaff()` | non-throwing boolean for UI branching |

Routing a request through the middleware is not sufficient; the action-level
gate is the primary authorization control for anything that reads or writes data.

### 1.3 Database: Row-Level Security as the backstop

The database re-enforces the same rules. Migrations `00016`–`00018` rebuild RLS
on every tenant table:

- **Recursion fixed.** Policies previously did `EXISTS (SELECT 1 FROM profiles
  ...)` inside a policy on `profiles`, which aborted every query with `42P17
  infinite recursion detected`. Role/membership lookups now run inside
  `SECURITY DEFINER` helper functions (`user_role()`, `is_admin()`,
  `is_clinic_member()`, `can_access_clinic()`, and per-child helpers such as
  `patient_in_my_clinic()`), each pinned to a fixed `search_path`.
- **Tenant columns.** Clinic-owned tables (`patients`, `appointments`, `queue`,
  `invoices`, `doctors`, `medicines`, `clinic_staff`, `activity_logs`,
  `clinic_settings`) carry `clinic_id`. It is `NOT NULL` where appropriate and is
  defaulted on insert from the caller's membership by a `BEFORE INSERT` trigger,
  so an unambiguous caller cannot write an unscoped row and an ambiguous caller
  fails closed.
- **Writes require membership.** Read and write policies are built from
  `can_access_clinic(clinic_id)`, so a doctor in Clinic A cannot read or mutate
  Clinic B's rows.
- **Database invariants.** A `no_double_booking` exclusion constraint prevents
  overlapping appointments for the same clinic/doctor, and a unique index keeps
  queue tokens unique per clinic per day.
- **Signup cannot self-escalate.** `handle_new_user()` takes the role from a
  strict allow-list (`doctor`, `nurse`, `receptionist`, `pharmacist`,
  `lab_technician`, `accountant`); anything else, including `super_admin`, becomes
  `patient`. Privileged roles must be granted server-side.
- **An admin role is not a tenant.** `00017` made admin predicates clinic-scoped,
  so a `clinic_admin` with no membership (or one from another clinic) sees no
  `activity_logs`, `clinic_settings`, `profiles` or clinic data. `00018` repaired
  two over-broad data actions `00017` took on this shared database.

### 1.4 Secrets on privileged HTTP routes (`src/lib/secrets.ts`)

`isAuthorizedCronRequest()` compares the `Authorization: Bearer <CRON_SECRET>`
header in constant time (`timingSafeEqual`) and **fails closed**: if
`CRON_SECRET` is unset, it returns false and the route returns `401`
(`unauthorized()`). These routes use it:

- `GET /api/cron/keep-alive`
- `GET/POST /api/cron/process-reminders`
- `POST /api/send-reminder` (retained only for scheduled callers)

Other API handlers authenticate a caller rather than a secret:

- `POST /api/ai/analyze` requires `requireStaff()` (401 otherwise) and applies a
  per-user best-effort rate limit before spending the clinic's NVIDIA key.
- `GET /api/appointments/[id]/ics` requires `requireUser()` (401 otherwise);
  RLS then limits the row to the caller's clinic or their own appointment, so a
  guessed UUID returns 404.

### 1.5 Security headers (`next.config.ts`)

`headers()` applies to `/:path*`:

- `Content-Security-Policy` — see residual risks.
- `X-Frame-Options: DENY` and CSP `frame-ancestors 'none'` (clickjacking).
- `X-Content-Type-Options: nosniff`.
- `Referrer-Policy: strict-origin-when-cross-origin`.
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`.
- `Strict-Transport-Security: max-age=63072000; includeSubDomains`.

The image optimizer's `remotePatterns` is restricted to `*.supabase.co` (it was
previously `hostname: "**"`, which allowed fetching from any host).

### 1.6 Admin-only `clinic_settings`

`clinic_settings` stores the clinic's plaintext NVIDIA API key. RLS restricts it
to `super_admin` or a `clinic_admin` who is a member of that clinic. Application
code reads it with the service-role client **only after** authorizing the caller
(`/api/ai/analyze` calls `requireStaff()` first, then reads the key).

## 2. Service-role usage policy

`createAdminClient()` (in `src/lib/supabase/server.ts`) bypasses RLS. Its use is
restricted to exactly two situations:

1. **Cron handlers behind `CRON_SECRET`.** There is no caller to authorize, so
   the secret is the authorization. Example: `/api/cron/keep-alive`.
2. **Server code that has already authorized the caller.** Example:
   `/api/ai/analyze` reads `clinic_settings` with the admin client after
   `requireStaff()` has succeeded.

It must never be:

- imported into a `"use client"` module or any code that reaches the browser;
- exposed via a `NEXT_PUBLIC_` variable;
- used to widen access a policy would otherwise deny.

To audit current usage:

```bash
grep -rn "createAdminClient" src/
```

Each hit should sit inside one of the two situations above.

## 3. Running the security (RLS) test suite

The multi-tenant guarantees are proved by an in-repo suite at `tests/rls/`:

```bash
npm run test:rls          # fresh container -> migrations -> seed -> 36 assertions -> cleanup
npm run test:rls:up       # start the throwaway container and keep it
npm run test:rls:down     # remove the container
```

It runs against a throwaway `postgres:17-alpine` container built from the repo's
own migrations — no Supabase CLI, no network, no contact with production. It
exits non-zero if any assertion fails, so it is safe to wire into CI (the CI
image needs Docker and `psql`). See `tests/rls/README.md` for the full list of
assertions.

The runner asserts that **every** migration applies cleanly on a fresh database,
including `00004_pharmacy.sql` (which previously aborted because it altered
`public.medicines` before `00007` created it; it now skips when the table is
absent). Any migration failure aborts the run.

## 4. Residual risks and open items

These are known and not yet closed. They are listed honestly so the posture is
not over-claimed.

1. **Only one `clinics` row exists.** This database is shared by more than one
   application (the `00018` repair references Dizi/Dizi Trends and others). The
   clinic RLS in migrations `00016`–`00018` is real and tested, but with a single
   clinic row it cannot by itself separate applications that share the database:
   membership is the only boundary. Adding a second application/tenant requires
   its own `clinics` and `clinic_staff` rows and a fresh audit of the
   `SECURITY DEFINER` helpers, which currently resolve a caller's clinic from
   membership.
2. **Supabase Auth dashboard settings not yet enabled.** These are project
   settings, not code, and remain to be turned on:
   - CAPTCHA on signup (to block automated account creation).
   - Leaked-password protection (HaveIBeenPwned check on set/change).
   - Shorter JWT expiry than the default, and refresh-token rotation.
3. **CSP still allows `'unsafe-inline'`** (and `'unsafe-eval'`). Next.js injects
   inline bootstrap scripts, so this is required until the app moves to
   nonce-based script loading. It weakens the XSS mitigation but does not affect
   authorization.
4. **The AI route rate limit is per serverless instance**, held in an in-memory
   `Map`, so it is best-effort only. The authorization check (`requireStaff()`) is
   the real control; a durable shared limiter would be the hardening step.
5. **NVIDIA API key is stored in plaintext** in `clinic_settings` (readable only
   by admins under RLS). Moving it to a platform secret would remove it from the
   database entirely.
6. **Edge Function CORS is wildcard** (`Access-Control-Allow-Origin: *` in
   `supabase/functions/_shared/cors.ts`). Acceptable because callers must present
   a bearer token and RLS enforces scope, but it should be narrowed if the
   functions are ever called from a fixed origin set.
7. **`/api/send-reminder` is dead code.** Nothing in the app calls it; it is kept
   only for a scheduled caller and is gated by `CRON_SECRET`. It can be deleted
   once no external scheduler depends on it.
8. **Global catalog/config tables were role-checked until `00019`.** `lab_tests`,
   `auto_reminder_config` and `auto_reminder_logs` used `is_admin()` without a
   tenant predicate, so any `clinic_admin` could edit the shared catalog and
   another clinic's reminder settings. They now carry `clinic_id` and are scoped
   by membership plus role. Found by re-running the tenant-isolation audit over
   the migration set; covered by the `00019` assertions in `tests/rls/`.

9. **Patient data is transmitted to a third-party AI provider.** The report
   comparison feature (`/compare` → `POST /api/ai/analyze`) sends the patient's
   **name**, laboratory results with values/units/reference ranges, vitals,
   clinical assessment/plan, HbA1c history and blood-sugar logs to NVIDIA's
   hosted API (`integrate.api.nvidia.com`, model `meta/llama-3.1-70b-instruct`).
   The route is staff-only, rate-limited, and now requires an explicit
   consent acknowledgement in the UI, and every egress writes an audit row to
   `activity_logs`. **No Data Processing Agreement is in place with NVIDIA**,
   and the data is identifiable. Resolve before public launch: sign a DPA,
   and/or de-identify before sending (drop the name, pseudonymise the patient,
   coarsen dates), or disable the feature. Full detail:
   `docs/phi-disclosure.md`, `docs/data-processing.md`, `PRIVACY.md`.
10. **Other sub-processors are also undocumented legally.** Supabase
   (ap-southeast-1 / Singapore), Vercel and Resend each receive data — Resend
   would receive the patient's **name and email address** for reminders — and
   none has a signed DPA. `docs/data-processing.md` tracks the status.

## 5. Reporting a problem

Do not open a public issue for a suspected vulnerability. Contact the project
owner privately with steps to reproduce, the affected route or table, and the
role/session you used. Do not include patient data in the report.
