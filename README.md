# DocCare (EndoCare)

Practice-management software for endocrinology clinics: patient records,
appointments, consultations and prescriptions, billing, laboratory orders,
pharmacy inventory, reminders, analytics and a patient portal — in one Next.js
application backed by Supabase.

> Branding note: the UI brand is **DocCare**; the repo, Vercel project and
> Supabase project use **EndoCare** names. `package.json` still has the historic
> name `freebuff`. These names are cosmetic and do not affect a deploy.

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router), React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| UI | shadcn/ui primitives on Radix UI |
| Forms / validation | React Hook Form + Zod |
| Database / Auth / Storage | Supabase (Postgres, Auth, Storage) |
| Server state | TanStack React Query |
| Client state | Zustand |
| Charts | Recharts |
| PDF / CSV | jsPDF + html2canvas, custom CSV helpers |
| Edge Functions | Supabase Edge Functions (Deno) |
| Hosting | Vercel (project `cardzey/endocare`) |
| Production URL | https://endocare-gold.vercel.app |

## Local setup

Requirements: Node.js 20.x or 22.x LTS (Next 15 needs >= 18.18), npm, and a
Supabase project (or the linked project below for read-only work).

```bash
git clone https://github.com/drajeevreddy/doccare.git
cd doccare
npm ci                       # use npm ci for a fresh, reproducible install

cp .env.example .env.local   # then fill in values (see below)
npm run dev                  # http://localhost:3000
```

If dependencies are already provisioned in your environment and `node_modules`
is a symlink, do not run `npm install` / `npm ci` — it would replace the symlink.

## Environment variables

Copy `.env.example` to `.env.local`. The same names must be set in Vercel for
each environment.

| Variable | Public? | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | Supabase API URL. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | RLS-scoped client key. |
| `SUPABASE_SERVICE_ROLE_KEY` | **server-only** | Bypasses RLS. Never expose it or put it in client code. |
| `NEXT_PUBLIC_APP_URL` | public | Canonical app URL (`http://localhost:3000` locally, `https://endocare-gold.vercel.app` in production). |
| `CRON_SECRET` | **server-only** | 32+ random chars. Vercel sends it to the cron routes; they return 401 when it is unset. |

See `DEPLOYMENT.md` for how to provision `CRON_SECRET` in production and preview.

## Database migrations

SQL lives in `supabase/migrations/` and is applied with the Supabase CLI. The
linked project ref is `cnsuyhmtbqdxsxloyljq`.

```bash
npx supabase login
npx supabase link --project-ref cnsuyhmtbqdxsxloyljq

npx supabase db push --linked --dry-run   # see what would run first
npx supabase db push --linked             # apply
npx supabase migration list --linked      # confirm what is applied
```

Always dry-run first, and never run this against production without reading
`DEPLOYMENT.md`. The migrations are a clean sequence: from a fresh database they
apply end to end (including `00004_pharmacy.sql`, which now skips when
`public.medicines` does not exist yet — `00007` creates it). `npm run test:rls`
asserts this on every run.

## Tests, lint, type-check, build

```bash
npm run test:rls     # multi-tenant RLS acceptance suite (Docker + psql required)
npm run test:rls:up  # start the throwaway test container and keep it
npm run test:rls:down

npm run lint         # eslint .
npx tsc --noEmit     # type-check (no dedicated npm script)
npm run build        # production build
npm run start        # serve the production build
```

`npm run test:rls` builds a throwaway `postgres:17-alpine` container from the
repo's own migrations and asserts 36 tenant-isolation properties. It never
touches the live database. See `tests/rls/README.md`.

## Project structure

```
src/
├── app/                    # App Router routes
│   ├── (auth pages)        # auth/login, signup, verify, forgot/reset-password, callback
│   ├── analytics/          # clinical dashboards
│   ├── api/                # route handlers: cron/*, ai/analyze, appointments/[id]/ics, send-reminder
│   ├── appointments/       # scheduling and calendar
│   ├── billing/            # invoices and payments
│   ├── compare/            # report comparison + AI analysis
│   ├── consultation/       # SOAP notes, prescriptions
│   ├── dashboard/          # main dashboard
│   ├── doctors/schedule/   # provider availability
│   ├── history/            # consultation history
│   ├── kiosk/              # self-service check-in
│   ├── laboratory/         # lab orders, results, calculators
│   ├── patients/           # patient records and CRUD
│   ├── pharmacy/           # medicine inventory
│   ├── portal/             # patient self-service portal
│   ├── prescriptions/      # prescription management
│   ├── queue-board/        # live patient queue
│   ├── reminders/          # appointment reminders
│   └── settings/           # clinic configuration
├── components/
│   ├── layout/             # header, sidebar, shell
│   ├── providers/          # React Query / theme providers
│   └── ui/                 # shadcn/ui primitives
├── hooks/                  # use-auth and friends
├── lib/
│   ├── auth.ts             # server-side authorization gates (requireUser/Staff/Clinic/...)
│   ├── queries.ts          # server actions (each gated by lib/auth)
│   ├── reminders.ts        # reminder scheduling logic
│   ├── secrets.ts          # CRON_SECRET verification
│   ├── calendar.ts         # ICS generation
│   ├── export-csv.ts       # CSV export
│   ├── pdf.ts              # PDF generation
│   ├── utils.ts            # shared helpers
│   └── supabase/           # client.ts, server.ts (anon + admin), middleware.ts
├── stores/                 # Zustand stores
├── types/                  # shared TypeScript types
└── middleware.ts           # default-deny route protection
supabase/
├── migrations/             # 00001..00018 (SQL, applied in order)
└── functions/              # Edge Functions: patient-crud, appointment-manager, _shared
tests/
└── rls/                    # multi-tenant RLS acceptance suite
```

## Security model

Access control is layered: default-deny middleware routing, per-action
authorization gates in `src/lib/auth.ts`, and Supabase RLS as the database
backstop. Privileged HTTP routes require either a session or `CRON_SECRET`;
security headers are set in `next.config.ts`. The service-role key is confined to
cron handlers behind `CRON_SECRET` and to server code that has already authorized
the caller.

Read `SECURITY.md` for the full posture, the service-role policy, how to run the
RLS suite, and the known residual risks. `DEPLOYMENT.md` is the operations
runbook. `docs/production-readiness.md` tracks what is done and what remains.

## License

Private — all rights reserved.
