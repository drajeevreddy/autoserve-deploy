# Deployment runbook

This is the operator's guide for shipping DocCare. The app runs on **Hostinger
Node.js hosting** (`doccare.endodocs.in`) against a **Hostinger MySQL/MariaDB
database** (`u524511954_doccare`). There is no Supabase or Vercel in this stack
any more: sessions, row scoping and document storage are handled by the app
itself, and the schema lives in `db/mysql/`.

## 0. Project facts

| Thing | Value |
|---|---|
| Hosting order | `1008386567` (website `doccare.endodocs.in`, account `u524511954`) |
| Production domain | https://doccare.endodocs.in |
| Database | `u524511954_doccare` on `srv2124.hstgr.io:3306` (MariaDB 11.8) |
| App connection | `127.0.0.1:3306` from the Hostinger server — never `localhost` (it can resolve to IPv6 and is not always granted) |
| Schema files | `db/mysql/001_schema.sql`, `002_auth.sql`, `003_files.sql`, `004_defaults.sql` |
| Git | `github.com/drajeevreddy/doccare`, branch `main` (deploys from Git) |
| Cron | `/api/cron/process-reminders` daily 09:00, `/api/cron/keep-alive` every 3 days (Hostinger cron jobs, `Authorization: Bearer $CRON_SECRET`) |

Legacy Postgres references (`supabase/`, the old `DEPLOYMENT.md` history, the
`.env` values of the Vercel project) are kept only for archaeology; nothing in
the running app reads them.

## 1. Prerequisites

| Tool | Notes |
|---|---|
| Node.js 22 | The Hostinger Node.js app runtime; matches the local dev version. |
| MySQL client | `mysql` (any version) for schema/data loads and ad-hoc queries. |
| Supabase CLI | Only for reading the old project (`cnsuyhmtbqdxsxloyljq`) while data still lives there. |

## 2. Environment variables

The app reads everything from the Node.js app environment. In hPanel → Website →
Node.js → Environment variables (or the `hosting_nodejs_*` API), set:

| Variable | Required | Purpose |
|---|---|---|
| `DB_HOST` | yes | `127.0.0.1` on Hostinger. |
| `DB_PORT` | yes | `3306`. |
| `DB_NAME` | yes | `u524511954_doccare`. |
| `DB_USER` | yes | `u524511954_doccare`. |
| `DB_PASSWORD` | yes | The password set when the database was created. |
| `CRON_SECRET` | yes | `Authorization: Bearer` secret for the cron routes. Fail-closed 401 when unset. |
| `NEXT_PUBLIC_SITE_URL` | yes | `https://doccare.endodocs.in` — used in password-reset links. Set it **before** the build: `NEXT_PUBLIC_*` values are inlined at build time. |
| `NEXT_PUBLIC_APP_URL` | recommended | Canonical app URL. |
| `NEXT_PUBLIC_ALLOW_PUBLIC_SIGNUP` | no | `false` makes signup invitation-only (enforced client and server side). |
| `AUTH_SHOW_RESET_LINK` | no | `true` makes `/api/auth/forgot-password` return the reset link when no mail provider is configured. Turn off once `RESEND_*` works. |
| `RESEND_API_KEY`, `REMINDER_FROM_EMAIL` | no | Reminder/password-reset email delivery. Until both are set, reminders are recorded as NOT SENT. |

Because `NEXT_PUBLIC_*` values are baked into the client bundle, changing one
requires a new build/deploy.

## 3. Database schema

`db/mysql/` is applied in filename order. It is a forward-only, idempotent-ish
set (`CREATE TABLE IF NOT EXISTS` / idempotent `ALTER ... MODIFY` / `ON
DUPLICATE KEY`):

```bash
mysql --protocol=tcp -h <hostname> -u u524511954_doccare -p u524511954_doccare \
  < db/mysql/001_schema.sql
mysql --protocol=tcp -h <hostname> ... < db/mysql/002_auth.sql
mysql --protocol=tcp -h <hostname> ... < db/mysql/003_files.sql
```

What it contains:

- **`001_schema.sql`** — all 39 tables translated from the Postgres schema
  (`uuid` → `CHAR(36)`, `timestamptz` → `DATETIME(6)` stored in UTC, `jsonb` →
  `JSON`, enums → `VARCHAR(32)` + `CHECK`), plus the indexes and foreign keys.
- **`002_auth.sql`** — `users` (bcrypt password hashes imported from
  `auth.users`, keeping the same UUIDs so every foreign key still resolves),
  `sessions` (`doccare_session` cookie token), and `password_resets`.
- **`003_files.sql`** — `files`, which stores patient document bytes. This
  replaces the Supabase Storage bucket: one database to back up covers both the
  rows and the files.
- **`004_defaults.sql`** — restores the server-side defaults Postgres applied
  (`created_at`/`updated_at` timestamps, date columns defaulting to today, and
  the generated `CON-…`/`LAB-…` reference ids). Safe to re-run.

### Row scoping without RLS

Postgres row-level security policies are replaced in application code:

- `@/lib/auth.ts` resolves session, role and clinic membership server-side for
  every server action (`requireStaff`, `requireClinic`, `requireClinicAdmin`).
- `@/lib/db/client.ts` scopes every query to the caller's clinic (or their own
  patient row) before it reaches MySQL — the same rules the RLS policies
  enforced, applied in one place instead of 164 policies.
- Reads and writes go through that client only. There is no per-tenant account
  in MySQL to leak.

Take a backup before touching the schema:

```bash
mysqldump --protocol=tcp -h <hostname> -u <user> -p --single-transaction \
  --routines --triggers u524511954_doccare > backup-$(date +%F).sql
```

## 4. Deploy the app

The site deploys from Git (hPanel → Deploy → Git). Push to `main`:

```bash
git checkout main
git pull --ff-only
git push origin main
```

Or deploy the checkout directly with the Hostinger CLI if you are not using the
git hook. Every deploy overwrites the site's files — confirm the domain first,
and remember `uploads/` is not inside the repo, so a redeploy does not disturb
document files (they live in the database anyway).

Build settings: build command `npm run build`, start command `npm start`,
Node.js `22`, framework Next.js.

## 5. Cron jobs

Two Hostinger cron jobs mirror the schedules the app used to get from Vercel.
Both call the route's own auth (`Authorization: Bearer $CRON_SECRET`); without
the header they answer 401.

| Path | Schedule |
|---|---|
| `https://doccare.endodocs.in/api/cron/process-reminders` | `0 9 * * *` |
| `https://doccare.endodocs.in/api/cron/keep-alive` | `0 0 */3 * *` |

Cron command shape:

```bash
curl -fsS -H "Authorization: Bearer <CRON_SECRET>" https://doccare.endodocs.in/api/cron/process-reminders >/dev/null
```

## 6. Post-deploy verification

Read-only checks, run after every deploy.

```bash
B=https://doccare.endodocs.in

# 1. Security headers are still set (next.config.ts).
curl -sSI $B/auth/login | grep -iE 'content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy|strict-transport-security'

# 2. Anonymous requests redirect to the login screen.
curl -sSI $B/          | grep -i '^location'   # -> /auth/login
curl -sSI $B/dashboard | grep -i '^location'   # -> /auth/login?redirect=%2Fdashboard

# 3. Privileged routes fail closed.
curl -s -o /dev/null -w 'login-admin %{http_code}\n' -X POST "$B/api/auth/login" \
  -H 'content-type: application/json' -d '{"email":"","password":""}'   # -> 400
curl -s -o /dev/null -w 'process-reminders %{http_code}\n' "$B/api/cron/process-reminders"      # -> 401
curl -s -o /dev/null -w 'keep-alive %{http_code}\n'         "$B/api/cron/keep-alive"            # -> 401
curl -s -o /dev/null -w 'send-reminder %{http_code}\n'      -X POST "$B/api/send-reminder" \
  -H 'content-type: application/json' -d '{}'                                                   # -> 401
curl -s -o /dev/null -w 'ai/analyze %{http_code}\n'         -X POST "$B/api/ai/analyze" \
  -H 'content-type: application/json' -d '{}'                                                   # -> 401
curl -s -o /dev/null -w 'ics %{http_code}\n' "$B/api/appointments/00000000-0000-0000-0000-000000000000/ics"  # -> 401
curl -s -o /dev/null -w 'documents %{http_code}\n' "$B/api/documents/file?path=x"               # -> 404/401

# 4. Login works with a real account, and /api/auth/me round-trips the session.
curl -s -c /tmp/c.txt -X POST $B/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"...","password":"..."}'
curl -s -b /tmp/c.txt $B/api/auth/me
```

## 7. Rollback

- **App**: redeploy the previous commit/ref from Git (the deploy pipeline keeps
  the build history); or push a revert. Keep the last known-good ref handy.
- **Environment variables**: unset/rotate via the Node.js app settings; cron and
  AI routes revert to fail-closed 401.
- **Database**: restore the latest `mysqldump` ( backups) — there are no down
  migrations; every file in `db/mysql/` is idempotent at the table level, so a
  restore followed by a re-apply of all three files is safe.
- **Sessions**: to force everyone out (e.g. suspected credential leak), run
  `TRUNCATE TABLE sessions;`.
