import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/db/session";
import Link from "next/link";
import { HeartPulse, Calendar, Users, Pill, FlaskConical, Receipt, ArrowRight, Shield, Clock, Sparkles, CheckCircle2 } from "lucide-react";

const features = [
  {
    icon: Users,
    title: "Patient records that remember",
    body: "Every visit, allergy, medication and lab result lives in one chart. Walk-ins, portal-linked patients and full histories — searchable in a keystroke.",
  },
  {
    icon: Calendar,
    title: "Appointments that run themselves",
    body: "Book, reschedule, cancel and check in. No double-bookings, automatic tokens, and a live queue board for the waiting room.",
  },
  {
    icon: Receipt,
    title: "Billing that balances itself",
    body: "Line items, GST, partial payments, due balances and sequential invoice numbers — with a printable bill and a UPI QR on the spot.",
  },
  {
    icon: Pill,
    title: "Pharmacy & stock",
    body: "Medicines, batches, reorder levels and stock movements. Prescriptions flow straight from the consultation into the dispensary.",
  },
  {
    icon: FlaskConical,
    title: "Lab orders & results",
    body: "Order panels, track samples, attach reports and share results with the patient portal — end to end, in one record.",
  },
  {
    icon: Shield,
    title: "Multi-clinic, locked down",
    body: "Each clinic is isolated down to the row. Role-based access for doctors, nurses, receptionists, pharmacists and accountants.",
  },
];

const stats = [
  { value: "1 chart", label: "per patient, forever" },
  { value: "0 double-bookings", label: "guaranteed" },
  { value: "1 click", label: "to a printable bill" },
  { value: "24 / 7", label: "patient portal access" },
];

export default async function LandingPage() {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");

  return (
    <div className="min-h-screen bg-[#FAFAF7] text-primary antialiased selection:bg-accent/20 selection:text-primary">
      {/* ── Nav ─────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#FAFAF7]/80 border-b border-border/60">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white shadow-sm">
              <HeartPulse className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">DocCare</span>
            <span className="hidden text-sm text-secondary sm:inline">EMR</span>
          </Link>
          <div className="hidden items-center gap-8 text-sm text-secondary md:flex">
            <a href="#features" className="hover:text-primary transition-colors">Features</a>
            <a href="#how" className="hover:text-primary transition-colors">How it works</a>
            <a href="#security" className="hover:text-primary transition-colors">Security</a>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/auth/login" className="text-sm font-medium text-secondary hover:text-primary transition-colors">
              Sign in
            </Link>
            <Link
              href="/auth/signup"
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-5 py-2 text-sm font-medium text-white shadow-sm transition-all hover:shadow-md hover:-translate-y-0.5"
            >
              Get started <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </nav>
      </header>

      {/* ── Hero ────────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-40 left-1/2 h-[600px] w-[900px] -translate-x-1/2 rounded-full bg-gradient-to-br from-accent/15 via-emerald-200/20 to-transparent blur-3xl" />
          <div className="absolute bottom-0 right-0 h-[400px] w-[400px] rounded-full bg-gradient-to-tl from-amber-100/40 to-transparent blur-3xl" />
        </div>

        <div className="mx-auto max-w-7xl px-6 pt-24 pb-20 sm:pt-32 sm:pb-28">
          <div className="mx-auto max-w-4xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-1.5 text-xs font-medium text-secondary shadow-sm">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Diabetes &amp; Endocrinology clinic OS
            </span>

            <h1 className="mt-8 font-display text-5xl leading-[1.05] tracking-tight sm:text-6xl md:text-7xl">
              One chart for every patient.
              <br />
              <span className="italic text-accent">One screen for the whole clinic.</span>
            </h1>

            <p className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-secondary sm:text-xl">
              DocCare replaces the scattered notebooks, spreadsheets and WhatsApp
              groups with a single, calm operating system for your practice —
              patients, appointments, prescriptions, labs, pharmacy, billing and
              the patient portal, all talking to each other.
            </p>

            <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <Link
                href="/auth/signup"
                className="group inline-flex items-center gap-2 rounded-full bg-primary px-8 py-3.5 text-sm font-semibold text-white shadow-lg transition-all hover:shadow-xl hover:-translate-y-0.5"
              >
                Create your clinic
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/auth/login"
                className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-8 py-3.5 text-sm font-semibold text-primary transition-all hover:border-primary/40 hover:shadow-sm"
              >
                I already have an account
              </Link>
            </div>

            <p className="mt-6 text-xs text-secondary">
              Free to start · No credit card · Set up in under a minute
            </p>
          </div>

          <div className="relative mx-auto mt-20 max-w-5xl">
            <div className="rounded-2xl border border-border/80 bg-surface shadow-2xl overflow-hidden">
              <div className="flex items-center gap-2 border-b border-border/60 bg-[#FAFAF7] px-5 py-3">
                <span className="h-3 w-3 rounded-full bg-red-400/80" />
                <span className="h-3 w-3 rounded-full bg-amber-400/80" />
                <span className="h-3 w-3 rounded-full bg-emerald-400/80" />
                <span className="ml-4 text-xs text-secondary">doccare.endodocs.in · Dashboard</span>
              </div>
              <div className="grid gap-6 p-6 sm:p-8">
                <div className="grid gap-4 sm:grid-cols-3">
                  {[
                    { label: "Patients today", value: "42", delta: "+6" },
                    { label: "Appointments", value: "18", delta: "3 waiting" },
                    { label: "Revenue today", value: "₹12,480", delta: "+18%" },
                  ].map((s) => (
                    <div key={s.label} className="rounded-xl border border-border/60 bg-[#FAFAF7] p-5">
                      <p className="text-xs font-medium text-secondary">{s.label}</p>
                      <p className="mt-2 text-2xl font-semibold tracking-tight">{s.value}</p>
                      <p className="mt-1 text-xs text-emerald-600">{s.delta}</p>
                    </div>
                  ))}
                </div>
                <div className="grid gap-3">
                  {[
                    { name: "Priya Sharma", time: "09:00", status: "Checked in", dot: "bg-emerald-500" },
                    { name: "Rahul Verma", time: "09:30", status: "Waiting", dot: "bg-amber-500" },
                    { name: "Anita Iyer", time: "10:00", status: "Scheduled", dot: "bg-gray-300" },
                  ].map((row) => (
                    <div key={row.name} className="flex items-center justify-between rounded-lg border border-border/50 bg-surface px-4 py-3">
                      <div className="flex items-center gap-3">
                        <span className={`h-2 w-2 rounded-full ${row.dot}`} />
                        <span className="text-sm font-medium">{row.name}</span>
                      </div>
                      <div className="flex items-center gap-6 text-xs text-secondary">
                        <span className="font-mono">{row.time}</span>
                        <span>{row.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pointer-events-none absolute -bottom-6 -right-6 hidden rounded-2xl border border-border bg-surface px-5 py-4 shadow-xl sm:block">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold">Invoice paid</p>
                  <p className="text-xs text-secondary">INV-2611-0042 · ₹1,240</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-border/60 bg-surface">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 py-12 sm:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="text-center">
              <p className="font-display text-3xl tracking-tight sm:text-4xl">{s.value}</p>
              <p className="mt-2 text-xs text-secondary">{s.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="features" className="mx-auto max-w-7xl px-6 py-24 sm:py-32">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="font-display text-4xl tracking-tight sm:text-5xl">
            Everything a clinic actually needs.
          </h2>
          <p className="mt-5 text-lg text-secondary">
            Not a feature checklist — a workflow. Each piece knows about the
            others, so a consultation becomes a prescription becomes a bill
            becomes a portal notification, without anyone retyping a thing.
          </p>
        </div>

        <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <article
              key={f.title}
              className="group rounded-2xl border border-border/60 bg-surface p-7 transition-all hover:border-primary/30 hover:shadow-md"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent-light text-accent transition-colors group-hover:bg-primary group-hover:text-white">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-5 text-lg font-semibold tracking-tight">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-secondary">{f.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="how" className="bg-primary text-white">
        <div className="mx-auto max-w-7xl px-6 py-24 sm:py-32">
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-20">
            <div>
              <h2 className="font-display text-4xl tracking-tight sm:text-5xl">
                From sign-up to first patient in five minutes.
              </h2>
              <p className="mt-5 text-lg text-white/70">
                No install, no IT ticket, no data migration headaches. Create
                your clinic, invite your staff, and start seeing patients the
                same morning.
              </p>
            </div>
            <ol className="space-y-6">
              {[
                { n: "01", t: "Create your clinic", d: "Sign up, name your practice, set your consultation fee and GST." },
                { n: "02", t: "Invite your team", d: "Doctors, nurses, receptionists, pharmacists — each with the right access." },
                { n: "03", t: "Add patients", d: "Type them in, walk them in, or let them self-register on the portal." },
                { n: "04", t: "See patients", d: "Consult, prescribe, order labs, dispense, bill and remind — all in one flow." },
              ].map((s) => (
                <li key={s.n} className="flex gap-5">
                  <span className="font-display text-2xl text-white/40">{s.n}</span>
                  <div>
                    <p className="font-semibold">{s.t}</p>
                    <p className="mt-1 text-sm text-white/60">{s.d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section id="security" className="mx-auto max-w-7xl px-6 py-24 sm:py-32">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-20">
          <div>
            <span className="inline-flex items-center gap-2 text-xs font-medium text-secondary">
              <Shield className="h-4 w-4" /> Built for trust
            </span>
            <h2 className="mt-4 font-display text-4xl tracking-tight sm:text-5xl">
              Your patients&apos; data stays yours.
            </h2>
            <p className="mt-5 text-lg text-secondary">
              Every clinic is isolated down to the row. Role-based access, hashed
              passwords, secure sessions and a database you own — no
              third-party data brokers in the middle.
            </p>
            <ul className="mt-8 space-y-3 text-sm">
              {[
                "Clinic-level row isolation",
                "Role-based access for every staff type",
                "Secure, http-only session cookies",
                "Patient portal with self-service records",
                "Audit trail of key actions",
              ].map((t) => (
                <li key={t} className="flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex items-center justify-center">
            <div className="relative w-full max-w-sm">
              <div className="rounded-2xl border border-border bg-surface p-8 shadow-xl">
                <div className="flex items-center gap-3">
                  <Clock className="h-4 w-4 text-accent" />
                  <p className="text-sm font-semibold">Always on, always fast</p>
                </div>
                <p className="mt-3 text-sm text-secondary">
                  Hosted on a modern stack, with automatic daily reminders and a
                  keep-alive that never sleeps.
                </p>
                <div className="mt-6 rounded-xl bg-[#FAFAF7] p-4">
                  <p className="text-xs text-secondary">Reminders sent today</p>
                  <p className="mt-1 text-2xl font-semibold">24</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden bg-primary text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-20 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-accent/30 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-4xl px-6 py-24 text-center sm:py-32">
          <h2 className="font-display text-4xl tracking-tight sm:text-5xl">
            Ready to run your clinic differently?
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-white/70">
            Set up your practice in five minutes. Free to start, no card
            required.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Link
              href="/auth/signup"
              className="group inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 text-sm font-semibold text-primary transition-all hover:-translate-y-0.5 hover:shadow-lg"
            >
              Create your clinic <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-2 rounded-full border border-white/30 px-8 py-3.5 text-sm font-semibold text-white transition-all hover:bg-white/10"
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/60">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-10 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white">
              <HeartPulse className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold">DocCare</span>
          </div>
          <p className="text-xs text-secondary">
            © {new Date().getFullYear()} DocCare. All rights reserved.
          </p>
          <div className="flex items-center gap-6 text-xs text-secondary">
            <Link href="/auth/login" className="hover:text-primary">Sign in</Link>
            <Link href="/auth/signup" className="hover:text-primary">Sign up</Link>
          </div>
        </div>
        {/* Developer watermark */}
        <div className="border-t border-border/40 bg-[#FAFAF7]">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-center gap-2 px-6 py-5 text-center sm:flex-row sm:gap-4">
            <p className="text-xs text-secondary">
              Developed by{" "}
              <a
                href="https://www.linkedin.com/in/drajeevreddy/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-primary hover:text-accent transition-colors"
              >
                Rajeev Reddy
              </a>
            </p>
            <span className="hidden text-secondary/40 sm:inline">·</span>
            <a
              href="https://www.linkedin.com/in/drajeevreddy/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Rajeev Reddy on LinkedIn"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-secondary transition-all hover:border-[#0A66C2] hover:text-[#0A66C2] hover:shadow-sm"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
              </svg>
              LinkedIn
            </a>
            <span className="hidden text-secondary/40 sm:inline">·</span>
            <a
              href="https://quivane.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-secondary hover:text-primary transition-colors"
            >
              quivane
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
