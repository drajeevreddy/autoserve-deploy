# Tests: multi-tenant RLS acceptance suite

`tests/rls/` is a self-contained, runnable proof that DocCare's database enforces
**tenant isolation** (Row-Level Security) for every clinic. It is the first-class,
in-repo home for the guarantees that the migrations
`00016_clinic_isolation_fix.sql`, `00017_clinic_scope_admin_policies.sql` and
`00018_audit_attribution_and_membership_repair.sql` are supposed to establish.

It runs against a **throwaway Postgres 17 container** built from the repo's own
migrations — no Supabase CLI, no network, and **no contact with the live/production
database**.

## Run it

```bash
npm run test:rls          # full lifecycle: fresh container -> migrations -> seed -> 36 assertions -> cleanup
```

Useful variants:

```bash
PORT=55441 npm run test:rls     # run on a different host port
RLS_KEEP=1 npm run test:rls     # leave the container up after the run
npm run test:rls:up             # just start the container (keeps it for repeated runs)
npm run test:rls                # if a container is already up, it is reused and NOT torn down
npm run test:rls:down           # stop and remove the container
```

The suite exits **non-zero if any assertion fails**, so it is safe to wire into CI
(provided the CI image has Docker + `psql`).

### Requirements

* Docker (the runner fails fast with a clear error if `docker` is missing)
* `psql`, the PostgreSQL client (the runner fails fast with a clear error if `psql` is missing)
* The `postgres:17-alpine` image, which Docker pulls on first use

### Configuration

| Env var           | Default            | Meaning                                    |
| ----------------- | ------------------ | ------------------------------------------ |
| `PORT`            | `55440`            | Host port for the container                 |
| `RLS_CONTAINER`   | `doccare-rls-test` | Container name                              |
| `RLS_IMAGE`       | `postgres:17-alpine` | Image to run                              |
| `RLS_KEEP`        | `0`                | `1` = keep the container after the run      |
| `PGPASSWORD`      | `postgres`         | Password for the `postgres` superuser       |

The port defaults to **55440** on purpose: it avoids the ports other local
containers already squat on (55432 / 55433).

## What it proves (36 assertions)

| Section | Guarantee |
| ------- | --------- |
| 1 | **No RLS recursion (`42P17`).** Selecting from all 30 tenant tables as an authenticated user never raises `infinite recursion detected in policy`. |
| 2 | **Clinic isolation on reads.** Dr A (Clinic A) sees only Clinic A's patient/appointment/invoice; Dr B sees only Clinic B's; a Clinic A admin cannot read Clinic B's rows. |
| 3 | **Cross-tenant writes are refused.** A Clinic A admin cannot `UPDATE` a Clinic B patient; Dr A cannot `INSERT` an appointment or patient into Clinic B; a cross-tenant `DELETE` removes nothing. |
| 4 | **Signup role escalation is blocked.** A user who claims `role=super_admin` in signup metadata is downgraded to `patient` and sees no cross-tenant data. |
| 5 | **`anon` is denied.** Anonymous reads return nothing; anonymous writes are refused. |
| 6 | **Double-booking is impossible.** Overlapping appointments in the same clinic are rejected by the exclusion constraint, while a back-to-back slot is still accepted. |
| 7 | **Nothing is written without a clinic.** Zero rows with `clinic_id IS NULL`, and the `BEFORE INSERT` trigger attributes a clinic-less insert to the caller's clinic. |
| 8 | **Queue tokens are unique per clinic per day.** A duplicate token in the same clinic is rejected; the same token in another clinic is fine. |
| 9 | **"An admin role is not a tenant."** An orphan `clinic_admin` with no membership sees 0 `activity_logs` / only its own profile / 0 `clinic_settings` / 0 clinics / 0 doctors, and a real Clinic A admin sees no Clinic B or unattributable audit rows. |

## Layout

| File | Role |
| ---- | ---- |
| `stub.sql` | Minimal Supabase-compatible stub (`auth` schema, `auth.uid()/role()/jwt()`, `anon`/`authenticated`/`service_role`, `storage` schema). |
| `apply.sh` | Applies `stub.sql` then **every** file in `supabase/migrations/` in lexical order, printing per-file `OK`/`FAIL`. |
| `grants.sql` | Grants the table-level privileges Supabase provides by default, so the suite exercises policies (row-level) rather than `GRANT`s. |
| `seed.sql` | Two clinics, staff in each, a self-registered `super_admin` attacker, an orphan `clinic_admin`, scoped patients/appointments/invoices/directories, and two `activity_logs` rows. |
| `up.sh` / `down.sh` | Start / remove the throwaway `postgres:17-alpine` container. |
| `run.sh` | The harness: fresh DB → stub + migrations → grants + seed → 36 assertions → cleanup. |

## Known pre-existing issue: `00004_pharmacy.sql`

Migration **`00004_pharmacy.sql` fails on a _clean_ database**: it issues
`ALTER TABLE public.medicines ...` before `00007_fixes.sql` ever creates
`public.medicines`. This is a **pre-existing, known issue unrelated to tenant
isolation** (a real progressively-migrated database had the table already).

The runner handles this **exactly like `apply.sh`**: it applies every migration
one at a time, records the `00004` failure, and **continues** so the remaining
migrations still apply. `run.sh` additionally asserts that:
* `00016_clinic_isolation_fix.sql` applied cleanly, and
* **`00004_pharmacy.sql` is the only failing migration** (any other failure aborts the run).

That `00004` line is therefore expected in the output, not a sign of a broken suite.

## Safety notes

* The container is ephemeral and named uniquely; `run.sh` removes it on exit when it created it.
* Nothing here runs `supabase db push`, `supabase functions deploy` or `vercel --prod`.
* `node_modules` in this repo is a symlink — this suite never runs `npm install` / `npm ci`.
