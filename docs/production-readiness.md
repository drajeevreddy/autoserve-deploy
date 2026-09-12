# Production readiness

Status of DocCare/EndoCare against a documentation-and-operations bar. Items are
marked **Done**, **Done (verify on next deploy)**, or **Outstanding**. Nothing
here is aspirational: a "Done" item is present in the repo at the path named.

Last reviewed on branch `fix/tenant-isolation`.

## Documentation

| Item | Status | Where |
|---|---|---|
| Operator deployment runbook | Done | `DEPLOYMENT.md` |
| Security posture document | Done | `SECURITY.md` |
| Onboarding README | Done | `README.md` |
| Production-readiness checklist | Done | `docs/production-readiness.md` (this file) |
| Environment variable reference | Done | `README.md`, `DEPLOYMENT.md`, `.env.example` |
| Migration catalogue and the clean-DB issue | Done | `DEPLOYMENT.md` |
| RLS test suite usage | Done | `tests/rls/README.md`, `SECURITY.md` |

## Application security

| Item | Status | Evidence |
|---|---|---|
| Default-deny route protection | Done | `src/middleware.ts` — only `/auth`, `/portal`, robots/sitemap/favicon are public |
| Per-action authorization gates | Done | `src/lib/auth.ts` (`requireUser/Caller/Staff/Clinic/ClinicAdmin`, `isStaff`) used by every server action in `src/lib/queries.ts` |
| RLS on every tenant table | Done | `supabase/migrations/00016_clinic_isolation_fix.sql` |
| Recursive-policy failure (`42P17`) fixed | Done | `00016` moves lookups into `SECURITY DEFINER` helpers |
| Clinic isolation for reads and writes | Done | Per-clinic policies built on `can_access_clinic()` |
| "An admin role is not a tenant" | Done | `supabase/migrations/00017_clinic_scope_admin_policies.sql` |
| Audit/membership over-reach repaired | Done | `supabase/migrations/00018_audit_attribution_and_membership_repair.sql` |
| Self-signup cannot escalate to admin | Done | `handle_new_user()` role allow-list in `00016` |
| Double-booking prevented | Done | `no_double_booking` exclusion constraint in `00016` |
| Queue tokens unique per clinic/day | Done | Unique index in `00016` |
| `CRON_SECRET` fail-closed on cron routes | Done | `src/lib/secrets.ts`, `/api/cron/*`, `/api/send-reminder` |
| ICS route requires a session | Done | `src/app/api/appointments/[id]/ics/route.ts` returns 401 for anonymous callers |
| AI route staff-only + rate limited | Done | `src/app/api/ai/analyze/route.ts` calls `requireStaff()` |
| Admin-only `clinic_settings` | Done | RLS in `00017`; key read only after authorization |
| Security headers | Done | `next.config.ts` (`headers()` on `/:path*`) |
| RLS regression suite | Done | `tests/rls/` (36 assertions), wired as `npm run test:rls` |

## Operations

| Item | Status | Notes |
|---|---|---|
| Production app live | Done | https://endocare-gold.vercel.app |
| Security headers present in production | Done (verified) | Confirmed via `curl -I` on 2026-09-12: CSP, HSTS, XFO, nosniff, referrer, permissions |
| Anonymous pages redirect to `/auth/login` | Done (verified) | `/` and `/dashboard` return 307 to `/auth/login` |
| Privileged API routes return 401 unauthenticated | Done (verified) | keep-alive, process-reminders, send-reminder, ai/analyze, ics all returned 401 |
| Two Vercel cron jobs defined | Done | `vercel.json` (`keep-alive`, `process-reminders`) |
| `CRON_SECRET` documented for production + preview | Done | `DEPLOYMENT.md` §2a, including the preview-branch gotcha |
| Edge Function deploy procedure (`--use-api`) | Done | `DEPLOYMENT.md` §4 |
| Rollback procedure | Done | `DEPLOYMENT.md` §7 |
| Clean-DB migration run | Done | `00004_pharmacy.sql` now skips when `public.medicines` is absent; `tests/rls/run.sh` aborts on any migration failure. |
| Clinic-scoped catalog/config | Done | `00019_clinic_scope_global_tables.sql` gives `lab_tests`, `auto_reminder_config` and `auto_reminder_logs` a `clinic_id` and membership-gated policies. |
| In-repo RLS acceptance suite | Done | `tests/rls/`, 44 assertions, `npm run test:rls`. |

## Outstanding

| Item | Status | Detail |
|---|---|---|
| Supabase dashboard: CAPTCHA on signup | Outstanding | Project setting, not code. Enabling it requires an hCaptcha/Turnstile secret first, or signup breaks. |
| Supabase dashboard: leaked-password protection | Outstanding | Project setting, not code. |
| Supabase dashboard: JWT expiry / refresh rotation | Outstanding | Default JWT lifetime still in effect. |
| CSP allows `'unsafe-inline'` (+ `'unsafe-eval'`) | Outstanding | Required by Next.js inline bootstrap until nonce-based loading. `next.config.ts`. |
| Single `clinics` row limits tenant separation | Outstanding | This database is shared by other applications; clinic RLS cannot separate them without their own `clinics`/`clinic_staff` rows. See `SECURITY.md` §4. |
| NVIDIA API key stored in plaintext in `clinic_settings` | Outstanding | Admin-readable only; move to a platform secret to remove it from the DB. |
| AI rate limit is per-instance, best-effort | Outstanding | In-memory `Map`; authorization is the real control. |
| `/api/send-reminder` is dead code | Outstanding | Nothing calls it; gated by `CRON_SECRET`. Delete once no scheduler depends on it. |
| Edge Function CORS is wildcard | Outstanding | Acceptable while callers are bearer-authenticated; narrow if a fixed origin set emerges. |
| No CI pipeline | Outstanding | No `.github/` workflows. `npm run lint`, `npx tsc --noEmit`, `npm run build` and `npm run test:rls` are all runnable and could be wired into CI. |
| Naming inconsistency | Outstanding (cosmetic) | `package.json` `name` = `freebuff`, `vercel.json` `name` = `endocare-gold` (inert for an existing project), Vercel project = `endocare`, UI brand = `DocCare`. No functional impact. |

## Suggested next steps

1. Enable leaked-password protection and a shorter JWT expiry in the Supabase
   dashboard. CAPTCHA needs an hCaptcha/Turnstile secret configured first, or
   signup breaks.
2. Add CI that runs lint, type-check, build and `npm run test:rls`.
3. Move the NVIDIA key out of `clinic_settings` into a platform secret.
4. Either delete `/api/send-reminder` or document its external caller.
