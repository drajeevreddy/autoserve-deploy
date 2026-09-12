# Operations runbook

Operator runbook for the live DocCare/EndoCare stack: backups, monitoring,
incident response and post-deploy verification. `DEPLOYMENT.md` covers how to
ship a change; this file covers how to keep the running system alive and how to
react when something goes wrong. Nothing here should be run against production
without reading the step first.

## 0. Project facts

| Thing | Value |
|---|---|
| Vercel project | `cardzey/endocare` (projectId `prj_PZX2o0M2YcC0zg2wT7xexFyx98LU`) |
| Production domain | https://endocare-gold.vercel.app |
| Supabase project ref | `cnsuyhmtbqdxsxloyljq` (project name EndoCareDB) |
| Production branch | `main` (Vercel auto-deploys on push) |
| Migrations | `supabase/migrations/00001..00019`, forward-only |
| Vercel crons | `/api/cron/keep-alive` (`0 0 */3 * *`), `/api/cron/process-reminders` (`0 9 * * *`) — see `vercel.json` |
| RLS acceptance suite | `npm run test:rls` (see `tests/rls/README.md`) |
| Server secrets | `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` (server-only) |

The system handles PHI. Every artifact below — dumps, logs, alert payloads —
is PHI-adjacent: treat it as sensitive, keep it off git, and restrict access.

---

## 1. Backups

### 1a. What Supabase already does

Supabase keeps automatic backups and (on paid plans) point-in-time recovery
(PITR). These are the first line of defence and the only true point-in-time
rollback. Check them at Dashboard → Database → Backups and confirm the retention
window is what you think it is. Platform backups are not a substitute for the
snapshots below because you do not control them, you cannot restore them into a
scratch environment, and their retention may be shorter than your obligations.

### 1b. Taking a schema + data snapshot

The Supabase CLI `db dump` writes schema by default and data only with
`--data-only`, so a full logical snapshot is two files. Run them against the
linked project:

```bash
STAMP="$(date -u +%Y-%m-%dT%H%M%SZ)"
mkdir -p "backups/$STAMP"

# Schema (tables, columns, policies, functions, constraints).
npx supabase db dump --linked -f "backups/$STAMP/schema.sql"

# Data.
npx supabase db dump --linked --data-only -f "backups/$STAMP/data.sql"
```

`--linked` uses the project this checkout is linked to (`cnsuyhmtbqdxsxloyljq`;
`supabase/.temp/project-ref`). This reads the database and writes local files —
it does not mutate anything.

Take a snapshot **before** every migration push, and on a fixed schedule
independently of deploys (see below).

### 1c. Where to store it

- **Never in this repository.** The dumps contain patient names, dates of birth
  and clinical data. `.gitignore` does not currently exclude `backups/`; keep
  the output outside the working tree entirely, or add an ignore rule before
  you ever create it here.
- Store encrypted, versioned, access-controlled and off the Vercel/Supabase
  account: an object-store bucket (S3/GCS/R2) with server-side encryption,
  object versioning and a bucket policy limited to the operators who need it,
  or an encrypted vault (1Password/Bitwarden) for small snapshots.
- Keep more than one generation and a defined retention (for example: daily for
  7 days, weekly for 8 weeks, plus one snapshot before each migration). A single
  copy in a single account is one credential compromise away from being gone.

### 1d. Restore drill

**A backup that has never been restored is not a backup.** Until you have taken
a dump, restored it into a clean environment and queried the result, you do not
know that the dump is complete, that it replays without error, or how long a
restore takes (your real RTO). Run this drill at least quarterly, after any
change to the dump/restore tooling, and before you rely on a snapshot during a
real incident.

Target: a throwaway Postgres container, the same pattern the RLS suite uses
(`tests/rls/up.sh`), on a non-default port so it cannot collide with anything.

```bash
STAMP="<the snapshot you are validating>"
PORT=55441
NAME=doccare-restore-drill

# 1. Clean target.
docker rm -f "$NAME" 2>/dev/null || true
docker run -d --name "$NAME" \
  -e POSTGRES_PASSWORD=postgres \
  -p "127.0.0.1:${PORT}:5432" \
  postgres:17-alpine

# 2. Wait until it accepts connections.
until docker exec "$NAME" pg_isready -U postgres -q; do sleep 1; done

# 3. Scratch database and a Supabase-compatible role/auth surface.
#    A public-schema dump references the Supabase roles (anon, authenticated,
#    service_role) and the auth schema; tests/rls/stub.sql creates the minimal
#    versions of those needed to replay it.
export PGPASSWORD=postgres
BASE="psql -h 127.0.0.1 -p ${PORT} -U postgres"
psql -h 127.0.0.1 -p "${PORT}" -U postgres -d postgres -c "CREATE DATABASE restore_drill;"
psql -h 127.0.0.1 -p "${PORT}" -U postgres -d restore_drill -f tests/rls/stub.sql

# 4. Replay schema, then data.
psql -h 127.0.0.1 -p "${PORT}" -U postgres -d restore_drill -f "backups/$STAMP/schema.sql"
psql -h 127.0.0.1 -p "${PORT}" -U postgres -d restore_drill -f "backups/$STAMP/data.sql"

# 5. Prove the data is there and the schema is intact.
psql -h 127.0.0.1 -p "${PORT}" -U postgres -d restore_drill -c \
  "SELECT count(*) AS patients FROM public.patients;"
psql -h 127.0.0.1 -p "${PORT}" -U postgres -d restore_drill -c \
  "SELECT count(*) AS policies FROM pg_policies WHERE schemaname = 'public';"
psql -h 127.0.0.1 -p "${PORT}" -U postgres -d restore_drill -c \
  "SELECT count(*) AS clinics FROM public.clinics;"

# 6. Tear down.
docker rm -f "$NAME"
```

Record in an ops log: the snapshot id, the wall-clock time from step 1 to step 5
(your RTO), any errors in step 4, and the row counts from step 5. If the restore
failed, you have a broken backup and now — not during an incident — is when to
fix it.

Note on fidelity: restoring into a bare `postgres:17-alpine` with `stub.sql` is
good enough to prove the dump replays and the data is present. If you need to
prove it against the real Supabase auth/storage machinery, restore into a
scratch Supabase project instead and point `psql` at that project's connection
string.

---

## 2. Monitoring and alerting

**The project currently has no error monitoring wired up.** There is no Sentry
(or equivalent) integration, no log drain, and no uptime check: nothing is
package-, env- or dashboard-configured to page a human when production breaks.
Failures are discovered by users. Closing that gap is the highest-value
operational work outstanding.

### 2a. What to watch

| Signal | Where | Why it matters |
|---|---|---|
| Deploy status | Vercel → Deployments | A failed build or a bad promotion takes production down or ships a regression. |
| Function error rate / 5xx | Vercel → Observability (Logs, Errors) | Server actions and route handlers surface as function invocations; a 5xx spike is the first sign of a broken release. |
| Function latency | Vercel → Observability | The AI route calls NVIDIA; slow upstreams can exhaust function time. |
| DB health, connection count, CPU/disk | Supabase → Reports, Database → Health | Connection exhaustion or a full disk degrades every request; watch the connection count against the pooler limit. |
| Slow queries | Supabase → Reports (Query Performance) | A bad query on a large table can pin the database. |
| Cron invocation success | Vercel → Cron Jobs; `/api/cron/*` logs | A cron that stops firing is a silent failure — reminders stop being processed and the free-tier keep-alive stops. |
| Auth anomalies | Supabase → Authentication → Logs | Spikes in failed logins, unexpected sign-ups, refresh-token reuse, or logins from new regions. |
| RLS regressions | `npm run test:rls` in CI | Tenant isolation is a safety property; a failing assertion must block the merge. |

### 2b. Options to wire up

- **Application errors: Sentry** (`@sentry/nextjs`) is the smallest step with
  the most signal — an SDK, a DSN env var and a Sentry project. It captures
  unhandled server-action and route-handler exceptions with stack traces and a
  release tag. Alternatives: Axiom, Highlight, Datadog RUM/APM.
- **Infrastructure/edge logs: Vercel Log Drains.** Ship build, function and
  access logs to a provider (Datadog, Axiom, Grafana, or a generic HTTPS
  endpoint) so logs outlive Vercel's short retention and can be alerted on.
- **Database/auth logs: Supabase Log Drains.** Ship Postgres, Auth and Edge
  Function logs to Datadog/Grafana/BigQuery. This is the only place that sees
  auth anomalies and query-level behaviour.
- **Uptime: an external HTTP check** (Better Stack, UptimeRobot, Pingdom) on a
  public page. Poll `/auth/login` (it is in the middleware `PUBLIC_PREFIXES` and
  returns 200 to an anonymous client). Do **not** poll a protected page — a
  healthy app returns 307 to `/auth/login`, which many monitors misreport as
  down — and do not poll the cron routes, which correctly return 401 without
  the secret.

### 2c. The first alert

Wire **one** alert first, and make it the cron that has clinical consequences:
`/api/cron/process-reminders` not completing successfully. Reminders are
time-sensitive and the job fails silently — a missed run is invisible until a
patient does not get their reminder. Vercel records each cron invocation; alert
on a missing or non-2xx run (via a log drain rule, or a heartbeat/dead-man's
switch from your monitor). The second alert should be a 5xx/error-rate alert
from Sentry or the log drain. Everything else can follow.

### 2d. Vercel Security Checkpoint will challenge plain HTTP clients

Vercel's **Security Checkpoint** (block-bot) feature answers requests that look
automated with a challenge instead of the real response. A plain `curl`, a
naive monitor or a script — including the checks in section 4 and any uptime
poller — can therefore receive a challenge page (HTML, or a 403) rather than the
status the application would return. Consequences and mitigations:

- A monitor may report production as down when it is healthy. Configure it with
  a browser-like `User-Agent` and follow redirects/cookies, or verify it is on
  the allowlist.
- If the checker has an allowlist, exclude your health-check path so polling
  never trips the challenge.
- Prefer Vercel's own cron and log-drain telemetry over an external HTTP poll of
  privileged paths; those calls authenticate and are not subject to the
  challenge in the same way.
- When running the section 4 checks by hand, use `curl` with a normal browser
  `User-Agent` if you get an unexpected challenge:

  ```bash
  UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
  curl -sSI -A "$UA" https://endocare-gold.vercel.app/auth/login
  ```

---

## 3. Incident response

General first moves: preserve evidence before you change anything, write down
timestamps in UTC, and prefer the smallest reversible action. If the change that
caused the incident was a deploy, look at section 3c first.

### 3a. Suspected credential or secret exposure

Rotate in this order; each rotation requires a redeploy before it takes effect,
and a redeploy is cheap.

**1. `CRON_SECRET` (fastest, lowest blast radius).**

```bash
NEW_CRON="$(openssl rand -hex 32)"
vercel env rm CRON_SECRET production --yes
vercel env add CRON_SECRET production --value "$NEW_CRON" --yes
# If it is set for preview as well, rotate that too.
vercel env add CRON_SECRET preview --value "$NEW_CRON" --yes
```

Then redeploy. Between the rotation and the redeploy the cron routes fail closed
(401), which is the correct safe state; scheduled runs resume after the
redeploy. Vercel sends the new value automatically because it reads the env var.

**2. `SUPABASE_SERVICE_ROLE_KEY`.** This key bypasses RLS, so exposure is the
most serious case. The `service_role` (and `anon`) keys are JWTs signed by the
project's JWT secret; rotating that secret reissues both keys and invalidates
every token signed with the old one. In the Supabase dashboard: Project Settings
→ API → JWT Settings → generate a new JWT secret. Then update Vercel with both
new keys and redeploy:

```bash
vercel env rm SUPABASE_SERVICE_ROLE_KEY production --yes
vercel env add SUPABASE_SERVICE_ROLE_KEY production --value "<new-service-role-key>" --yes
vercel env rm NEXT_PUBLIC_SUPABASE_ANON_KEY production --yes
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production --value "<new-anon-key>" --yes
```

**3. NVIDIA API key.** The AI route reads `clinic_settings.nvidia_api_key`
(added by migration `00015`; stored in plaintext and admin-readable under RLS).
Rotate it at NVIDIA, then replace the row through the app (Settings → Billing &
AI) or with an admin `UPDATE` via the Supabase SQL editor. Until it is replaced
the AI route returns a "key not configured" error rather than spending the old
key, which is the outcome you want.

**4. Revoke Supabase sessions.** Rotating the JWT secret (step 2) already
invalidates every issued access token immediately and forces every user to sign
in again — use it when you do not know which accounts are compromised.
Access tokens are short-lived (the project has `jwt_expiry = 3600`, one hour),
so an exposed access token self-expires; refresh tokens do not, which is why the
JWT-secret rotation matters. For a targeted account, sign the user out from
Dashboard → Authentication → Users (or via the Admin API `signOut`) instead of
rotating everything.

After any rotation: confirm the app still serves (section 4), confirm the cron
routes return 200 *with* the new secret, and check Auth/function logs for use of
the old credential in the window before rotation.

### 3b. Suspected cross-tenant data access

RLS is the enforcement point (`supabase/migrations/00016..00019`), and
`activity_logs` is the audit trail. `activity_logs` columns:
`id, user_id, action, resource_type, resource_id, details (jsonb), created_at,
clinic_id`. `clinic_staff` maps a user to their clinic(s):
`user_id, clinic_id, role, is_primary`.

Run these read-only queries in the Supabase SQL editor (or `psql` against a
backup clone) and export the result before remediating anything:

```sql
-- 1. Recent audit trail, newest first.
SELECT created_at, user_id, action, resource_type, resource_id, clinic_id, details
FROM public.activity_logs
ORDER BY created_at DESC
LIMIT 200;

-- 2. Everything a specific suspect actor did.
SELECT created_at, action, resource_type, resource_id, clinic_id, details
FROM public.activity_logs
WHERE user_id = '<SUSPECT_UUID>'
ORDER BY created_at;

-- 3. Candidate cross-tenant rows: the row's clinic does not match any of the
--    actor's memberships (or the actor has no membership at all).
SELECT al.created_at, al.user_id, al.action, al.resource_type,
       al.clinic_id AS row_clinic, cs.clinic_id AS actor_clinic
FROM public.activity_logs al
LEFT JOIN public.clinic_staff cs ON cs.user_id = al.user_id
WHERE al.clinic_id IS NOT NULL
  AND (cs.clinic_id IS NULL OR cs.clinic_id <> al.clinic_id)
ORDER BY al.created_at DESC;
```

Interpretation and how to scope the blast radius:

- Correlate each suspicious `user_id` with `profiles` and `clinic_staff` to see
  which tenant the actor legitimately belongs to and whether they hold an admin
  role. `details` (JSONB) often carries the patient name or resource id.
- Enumerate the distinct clinics, users and resource types implicated in the
  window; that is the set of tenants to notify and rows to review. Then look at
  the affected tables directly (for example `patients`, `appointments`) for rows
  created or modified in the same window.
- Check storage too: `patient_documents`, `lab_reports` and `prescriptions` are
  private buckets with RLS, but a mis-scoped policy would show up there.

Limitations to state in the incident write-up:

- `activity_logs` is **application-level audit, not a complete access log.** RLS
  blocks a cross-tenant read so no row is written for a denied attempt, and
  successful reads are generally not logged. Absence of a row is not evidence
  that no cross-tenant access happened.
- To see connection- and query-level activity, use Supabase → Reports and the
  Postgres/Auth logs (ship them with a log drain if you have one).

If the suspicion is a specific policy, reproduce it safely: `npm run test:rls`
runs a throwaway Postgres container from the repo's own migrations and asserts
tenant isolation, so you can prove or disprove a regression locally without
touching production.

### 3c. A bad deploy

**Roll the app back first.** In the Vercel dashboard: Deployments → select the
last known-good deployment → **Promote to Production**. This repoints the
production alias at the previous immutable build; there is no rebuild and no
downtime beyond the alias swap. From the CLI:

```bash
vercel rollback
```

A bad environment variable is reverted the same way as it was added:

```bash
vercel env rm <BAD_VAR> production
```

Then redeploy, because env changes only apply to a new deployment.

**Database caveat: migrations are forward-only.** There are no down migrations.
Promoting the previous deployment reverts the *application code* only; it does
not revert a migration that shipped with the bad deploy. If that deploy included
`supabase db push`, the schema is still changed and the old app is now running
against a newer database. Options, in order of preference:

1. Restore from a Supabase backup / PITR (Dashboard → Database → Backups). This
   is the only true point-in-time rollback, and it is why you take a snapshot
   before every migration push (section 1b).
2. Write a reviewed compensating migration that reverses the specific change
   (drop a constraint or policy, backfill a column). `00016`–`00018` move data
   (NOT NULL, backfills, policy drops, data repair), so a hand-written inverse
   is never automatically safe — review it against your data before applying.

Do not use `vercel --prod` or `supabase db push` as an incident-response reflex;
both mutate live infrastructure. See `DEPLOYMENT.md` §7 for the full rollback
procedure.

---

## 4. Deploy verification

Run these against production after every deploy. All are read-only. If a check
returns a Vercel challenge page instead of the expected status, add a
browser-like `User-Agent` (section 2d).

### 4a. Security headers

Headers are set in `next.config.ts` (`headers()` on `/:path*`). Confirm they are
present on a public page:

```bash
curl -sSI https://endocare-gold.vercel.app/auth/login \
  | grep -iE 'content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy|strict-transport-security'
```

Expected: `content-security-policy`, `x-frame-options: DENY`,
`x-content-type-options: nosniff`, `referrer-policy:
strict-origin-when-cross-origin`, `permissions-policy: camera=(), ...`, and
`strict-transport-security: max-age=63072000; includeSubDomains`.

### 4b. Anonymous pages redirect to the login screen

Middleware is default-deny (`src/middleware.ts`). Anonymous requests to the root
and to any protected page should 307-redirect to `/auth/login`:

```bash
curl -sSI https://endocare-gold.vercel.app/          | grep -i '^location'
# -> location: /auth/login
curl -sSI https://endocare-gold.vercel.app/dashboard | grep -i '^location'
# -> location: /auth/login?redirect=%2Fdashboard
```

### 4c. Privileged API routes return 401 unauthenticated

```bash
B=https://endocare-gold.vercel.app

curl -s -o /dev/null -w 'keep-alive %{http_code}\n'         "$B/api/cron/keep-alive"
curl -s -o /dev/null -w 'process-reminders %{http_code}\n' "$B/api/cron/process-reminders"
curl -s -o /dev/null -w 'send-reminder %{http_code}\n'     -X POST "$B/api/send-reminder" -H 'content-type: application/json' -d '{}'
curl -s -o /dev/null -w 'ai/analyze %{http_code}\n'        -X POST "$B/api/ai/analyze"   -H 'content-type: application/json' -d '{}'
curl -s -o /dev/null -w 'ics %{http_code}\n'               "$B/api/appointments/00000000-0000-0000-0000-000000000000/ics"
```

Expected: `401` for all five. The cron routes compare `CRON_SECRET` in constant
time (`src/lib/secrets.ts`) and fail closed when it is unset; the ICS route
requires a session; the AI route requires staff.

To confirm the cron routes still work *with* the secret (optional — read-only,
it only pings the database):

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" "$B/api/cron/keep-alive"
```

Expected: `200` and a JSON body with `status: "ok"`.

### 4d. RLS acceptance suite

Before or alongside a deploy that touches `supabase/migrations/` or RLS, run the
suite locally — it never touches production:

```bash
npm run test:rls
```

It starts a throwaway `postgres:17-alpine` container (needs `docker` and `psql`
on PATH), applies every migration to a fresh database, seeds two tenants, runs
the assertions, and removes the container. The same suite runs in CI on every
pull request and push to `main` (`.github/workflows/ci.yml`).

---

## 5. Quick reference

| Task | Command |
|---|---|
| Lint | `npm run lint` |
| Type-check | `npx tsc --noEmit` |
| Build | `npm run build` |
| RLS suite (full lifecycle) | `npm run test:rls` |
| RLS container up / down | `npm run test:rls:up` / `npm run test:rls:down` |
| Snapshot schema | `npx supabase db dump --linked -f backups/<stamp>/schema.sql` |
| Snapshot data | `npx supabase db dump --linked --data-only -f backups/<stamp>/data.sql` |
| Roll back the app | Vercel Deployments → Promote to Production, or `vercel rollback` |
| Rotate a Vercel secret | `vercel env rm <VAR> production --yes && vercel env add <VAR> production --value "<new>" --yes` (then redeploy) |
| Generate a cron secret | `openssl rand -hex 32` |

Related documents: `DEPLOYMENT.md` (shipping, rollback, env vars),
`SECURITY.md` (security posture), `docs/production-readiness.md` (outstanding
items — including the missing monitoring), `tests/rls/README.md` (the RLS
suite).
