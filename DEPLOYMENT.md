# Deployment runbook

This is the operator's guide for shipping DocCare/EndoCare. It covers the
moving parts (Vercel app, Supabase database, Supabase Edge Functions, Vercel
cron) in the order you touch them, with the exact commands and the checks that
prove each step worked.

Nothing in this document should be run against production without reading the
step first. `vercel --prod`, `supabase db push` and `supabase functions deploy`
all mutate live infrastructure.

## 0. Project facts

| Thing | Value |
|---|---|
| Vercel project | `cardzey/endocare` (linked locally as `.vercel/project.json`, projectId `prj_PZX2o0M2YcC0zg2wT7xexFyx98LU`) |
| Production domain | https://endocare-gold.vercel.app |
| Supabase project ref | `cnsuyhmtbqdxsxloyljq` (project name EndoCareDB) |
| Production git branch | `main` (Vercel auto-deploys on push) |
| Database migrations | `supabase/migrations/00001..00018` |
| Edge Functions | `supabase/functions/patient-crud`, `supabase/functions/appointment-manager` |
| Vercel cron jobs | `/api/cron/keep-alive` (`0 0 */3 * *`), `/api/cron/process-reminders` (`0 9 * * *`) — see `vercel.json` |

Naming is inconsistent across files and none of it is load-bearing for a deploy:
`package.json` `name` is `freebuff`, `vercel.json` `name` is `endocare-gold`, the
Vercel project is `endocare`, and the product brand shown in the UI is `DocCare`.
See the note under "Deploy the app".

## 1. Prerequisites and tooling

| Tool | Version | Notes |
|---|---|---|
| Node.js | 20.x or 22.x LTS | Next.js 15 requires >= 18.18. CI/prod run Node 22. |
| npm | bundled with Node | The lockfile is `package-lock.json`; use `npm ci` for reproducible installs. |
| Supabase CLI | 2.x | Run via `npx supabase`. Verified with 2.117.0. |
| Vercel CLI | 58.x (optional) | Only needed for manual deploys and `vercel env`. Verified with 58.5.1. |
| `psql` | any recent | For ad-hoc queries and manual dumps. |
| Docker | only for the RLS test suite | `npm run test:rls` runs a throwaway `postgres:17-alpine` container. |

In this workspace `node_modules` is a symlink and dependencies are already
present. Do not run `npm install` or `npm ci` here; they would replace the
symlink.

Authenticate the two CLIs once per machine:

```bash
npx supabase login
vercel login
```

## 2. Environment variables

Copy `.env.example` to `.env.local` for local development. In Vercel, set the
same names per environment (Production / Preview / Development).

| Variable | Public? | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public (sent to browser) | Supabase API URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public (sent to browser) | RLS-scoped client key. |
| `SUPABASE_SERVICE_ROLE_KEY` | **server-only** | Bypasses RLS. Never expose it, never prefix it with `NEXT_PUBLIC_`, never import it into a `"use client"` module. |
| `NEXT_PUBLIC_APP_URL` | public | Canonical app URL. Production must be `https://endocare-gold.vercel.app`. |
| `CRON_SECRET` | **server-only** | Shared secret Vercel sends as `Authorization: Bearer <CRON_SECRET>` to cron routes. 32+ random characters. |

`SUPABASE_SERVICE_ROLE_KEY` and `CRON_SECRET` are read only from server code.
The cron, reminder and AI routes fail closed: with `CRON_SECRET` unset they
return 401 rather than running unauthenticated.

### 2a. Provisioning `CRON_SECRET`

Generate a value and set it in every environment that should be able to invoke
the cron routes:

```bash
# generate once, keep it out of shell history if you care
openssl rand -hex 32
```

Production (non-interactive):

```bash
vercel env add CRON_SECRET production --value "<THE_SECRET>" --yes
```

Preview gotcha: `vercel env add CRON_SECRET preview` on its own will prompt for a
git branch (the preview environment is keyed by branch). In a non-interactive
shell that prompt hangs or errors. Use either form:

```bash
# scope to one branch
vercel env add CRON_SECRET preview my-feature-branch --value "<THE_SECRET>" --yes

# or: apply to all preview branches with no branch argument,
#     by supplying the value and --yes together
vercel env add CRON_SECRET preview --value "<THE_SECRET>" --yes
```

Verify and note the redeploy requirement:

```bash
vercel env ls
vercel env pull .env.local   # sync local values from the project
```

Env var changes only take effect on a new deployment — redeploy after changing
one. Vercel cron jobs run **only on the production deployment** by default; a
Preview deployment will not fire the schedules in `vercel.json`, and its cron
routes stay 401 unless `CRON_SECRET` is also set for preview.

Note: you cannot scope a Preview variable to the project's production branch —
`vercel env add CRON_SECRET preview main` fails with *"Cannot set Production
Branch \"main\" for a Preview Environment Variable."*. Pass a real feature-branch
name instead. Setting it for preview at all is optional here: the crons do not
run in preview and the routes fail closed, so an unset preview secret is the
safe state.

## 3. Database migrations

Migrations are plain SQL in `supabase/migrations/`, applied in lexical order.
The `supabase/.temp/project-ref` file shows this checkout is linked to
`cnsuyhmtbqdxsxloyljq`.

Link (once per checkout):

```bash
npx supabase link --project-ref cnsuyhmtbqdxsxloyljq
```

Then apply, in this order — never skip the dry run:

```bash
# 1. SEE what would run. Does not write to the database.
npx supabase db push --linked --dry-run

# 2. Apply.
npx supabase db push --linked

# 3. Confirm what is applied: local files vs remote history.
npx supabase migration list --linked
```

Step 3 is the acceptance check: every migration you intended to apply should
show as applied remotely with no pending rows.

### `00004_pharmacy.sql` on a clean database (fixed)

`00004_pharmacy.sql` issues `ALTER TABLE public.medicines ADD COLUMN ...` before
`00007_fixes.sql` creates `public.medicines`. On a fresh database the table does
not exist yet, so it used to abort with `relation "public.medicines" does not
exist` and stop the sequence before `00016`–`00019` ever ran.

It now checks for the table first and returns early with a `RAISE NOTICE` when
it is absent — correct, because `00007` creates `medicines` with every column
`00004` wanted. The whole sequence therefore applies from zero.

This edit is inert on the existing production database: `00004` is already
recorded as applied and a migration is never re-run. Nothing about the live
schema changes.

`npm run test:rls` asserts every migration applies cleanly on a fresh database,
so a regression here fails the suite.

### Migrations 00016–00018 (tenant isolation)

These are the security-critical ones:

- `00016_clinic_isolation_fix.sql` — adds `clinic_id` to clinic-owned tables,
  backfills it, makes it `NOT NULL`, defaults it on insert from the caller's
  membership, adds a no-double-booking exclusion constraint, unique queue
  tokens, and rebuilds RLS on every table using `SECURITY DEFINER` helpers.
- `00017_clinic_scope_admin_policies.sql` — makes admin predicates clinic-scoped
  (a role is not a tenant) and gives `activity_logs` / `clinic_settings` a
  tenant column.
- `00018_audit_attribution_and_membership_repair.sql` — reverts two over-broad
  data actions from `00017` on this shared database.

`00016` has data preconditions and will abort loudly if they are not met: it
refuses to proceed if any clinic-owned row still has a `NULL` `clinic_id`, or if
overlapping appointments already exist. Read its `RAISE EXCEPTION` messages and
resolve them before re-running.

### Taking a backup first

Migrations here are forward-only (there are no down migrations). Before applying
anything new, take a logical dump and/or confirm a platform backup exists:

```bash
# schema + data to a local file
npx supabase db dump --linked -f backup-pre-migration.sql
```

Supabase also keeps automatic backups / PITR (dashboard → Database → Backups).
That is your real rollback path — see the rollback section.

## 4. Deploy the Edge Functions

Two functions exist, plus a shared CORS module:

```
supabase/functions/patient-crud/
supabase/functions/appointment-manager/
supabase/functions/_shared/cors.ts
```

Both authenticate the caller's Supabase JWT and query through a client bound to
that JWT (anon key + `Authorization` header), so RLS enforces clinic isolation
inside the function. They need no custom secrets — the platform injects
`SUPABASE_URL` and `SUPABASE_ANON_KEY` automatically.

Deploy with `--use-api`. The default bundler runs Docker, and on this machine the
home directory is mode `0700`, which the Docker daemon cannot traverse — the
build fails with a filesystem permission error. `--use-api` bundles server-side
and avoids that:

```bash
npx supabase functions deploy patient-crud \
  --project-ref cnsuyhmtbqdxsxloyljq --use-api

npx supabase functions deploy appointment-manager \
  --project-ref cnsuyhmtbqdxsxloyljq --use-api
```

The functions should reject an unauthenticated request with 401:

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  -X POST "https://cnsuyhmtbqdxsxloyljq.supabase.co/functions/v1/patient-crud" \
  -H 'content-type: application/json' -d '{"action":"list"}'
# -> 401
```

## 5. Deploy the app

Normal path — merge to `main` and let Vercel auto-deploy (the repo is connected
to the Vercel project):

```bash
git checkout main
git merge --ff-only fix/tenant-isolation   # or your branch
git push origin main
```

Because production is live, prefer promoting a Preview deployment after checking
it, rather than pushing blind. In the Vercel dashboard: Deployments → select the
preview for your commit → Promote to Production.

Manual CLI deploy (only if you must):

```bash
vercel deploy            # preview
vercel deploy --prod     # production
```

### A note on the `vercel.json` `name` field

`vercel.json` has `"name": "endocare-gold"`, but that value is not meaningful for
an already-created project. Vercel resolves the project from the directory link
(`.vercel/project.json`, projectName `endocare`) or the dashboard; the
`vercel.json` `name` field is a legacy/inert field once a project exists. It is
also misleading here — `endocare-gold` is the production *domain* label, not the
project name. Changing it would not rename anything. The authoritative identity
is the Vercel project `cardzey/endocare`.

## 6. Post-deploy verification

Run these against production after every deploy. They are all read-only.

### 6a. Security headers

Security headers are set in `next.config.ts` (`headers()` applies to `/:path*`).
Confirm they are present on a public page:

```bash
curl -sSI https://endocare-gold.vercel.app/auth/login \
  | grep -iE 'content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy|strict-transport-security'
```

Expected: `content-security-policy`, `x-frame-options: DENY`,
`x-content-type-options: nosniff`, `referrer-policy:
strict-origin-when-cross-origin`, `permissions-policy: camera=(), ...`, and
`strict-transport-security: max-age=63072000; includeSubDomains`.

### 6b. Anonymous pages redirect to the login screen

Middleware is default-deny (`src/middleware.ts`). Anonymous requests to the root
and to any protected page should 307-redirect to `/auth/login`:

```bash
curl -sSI https://endocare-gold.vercel.app/          | grep -i '^location'
# -> location: /auth/login
curl -sSI https://endocare-gold.vercel.app/dashboard | grep -i '^location'
# -> location: /auth/login?redirect=%2Fdashboard
```

### 6c. Privileged API routes return 401 without a secret or session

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

To confirm the cron routes still work *with* the secret (optional), call one with
the production value — it should return `200` and a JSON body:

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" "$B/api/cron/keep-alive"
```

## 7. Rollback

**App (fastest, fully reversible).** In the Vercel dashboard go to Deployments,
find the last known-good deployment, and "Promote to Production". Or with the
CLI:

```bash
vercel rollback
```

This repoints the production alias at the previous deployment; no rebuild.

**Environment variables.** Removing a value reverts the affected code to its
fail-closed behaviour (cron routes return 401 again):

```bash
vercel env rm CRON_SECRET production
```

**Edge Functions.** Revert the source in git and redeploy with the same
`--use-api` command. To remove a function entirely:

```bash
npx supabase functions delete patient-crud --project-ref cnsuyhmtbqdxsxloyljq
```

**Database.** There are no down migrations. Options, in order of preference:

1. Restore from a Supabase backup / PITR (dashboard → Database → Backups). This
   is the only true point-in-time rollback.
2. Apply a hand-written compensating migration that reverses the specific change
   (e.g. drop a constraint or policy). Because `00016`–`00018` change data
   (NOT NULL, backfills, policy drops, data repair), a compensating migration
   must be written and reviewed for your data — never assume the inverse is safe.

Take a dump before pushing (`npx supabase db dump --linked -f backup.sql`) so you
have a local fallback if a restore is needed.
