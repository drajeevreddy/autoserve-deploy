"use client";

import { motion, useScroll, useTransform, useMotionValue, useSpring } from "framer-motion";
import { useRef, useState, useEffect } from "react";
import Link from "next/link";
import { HeartPulse, Calendar, Users, Pill, FlaskConical, Receipt, ArrowRight, Shield, Clock, Sparkles, CheckCircle2, Star } from "lucide-react";

const features = [
  { icon: Users, title: "Patient records that remember", body: "Every visit, allergy, medication and lab result lives in one chart. Walk-ins, portal-linked patients and full histories — searchable in a keystroke." },
  { icon: Calendar, title: "Appointments that run themselves", body: "Book, reschedule, cancel and check in. No double-bookings, automatic tokens, and a live queue board for the waiting room." },
  { icon: Receipt, title: "Billing that balances itself", body: "Line items, GST, partial payments, due balances and sequential invoice numbers — with a printable bill and a UPI QR on the spot." },
  { icon: Pill, title: "Pharmacy & stock", body: "Medicines, batches, reorder levels and stock movements. Prescriptions flow straight from the consultation into the dispensary." },
  { icon: FlaskConical, title: "Lab orders & results", body: "Order panels, track samples, attach reports and share results with the patient portal — end to end, in one record." },
  { icon: Shield, title: "Multi-clinic, locked down", body: "Each clinic is isolated down to the row. Role-based access for doctors, nurses, receptionists, pharmacists and accountants." },
];

const stats = [
  { value: "1 chart", label: "per patient, forever" },
  { value: "0 double-bookings", label: "guaranteed" },
  { value: "1 click", label: "to a printable bill" },
  { value: "24 / 7", label: "patient portal access" },
];

const steps = [
  { n: "01", t: "Create your clinic", d: "Sign up, name your practice, set your consultation fee and GST." },
  { n: "02", t: "Invite your team", d: "Doctors, nurses, receptionists, pharmacists — each with the right access." },
  { n: "03", t: "Add patients", d: "Type them in, walk them in, or let them self-register on the portal." },
  { n: "04", t: "See patients", d: "Consult, prescribe, order labs, dispense, bill and remind — all in one flow." },
];

const trust = ["Clinic-level row isolation", "Role-based access for every staff type", "Secure, http-only session cookies", "Patient portal with self-service records", "Audit trail of key actions"];

function KineticHeadline({ text, className }: { text: string; className?: string }) {
  const words = text.split(" ");
  return (
    <span className={className}>
      {words.map((w, i) => (
        <motion.span
          key={i}
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 + i * 0.07, ease: [0.22, 1, 0.36, 1] }}
          className="inline-block mr-[0.22em]"
        >
          {w}
        </motion.span>
      ))}
    </span>
  );
}

export default function LandingClient() {
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 80]);

  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 20 });
  const sy = useSpring(my, { stiffness: 60, damping: 20 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const { innerWidth: w, innerHeight: h } = window;
      mx.set((e.clientX / w - 0.5) * 20);
      my.set((e.clientY / h - 0.5) * 20);
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, [mx, my]);

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#0F172A] antialiased selection:bg-[#0F766E]/20 selection:text-[#0F172A]">
      {/* ── Nav ─────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#F7F5F0]/85 border-b border-[#E2DFD8]">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0F172A] text-white shadow-sm">
              <HeartPulse className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">DocCare</span>
            <span className="hidden text-sm text-[#64748B] sm:inline">EMR</span>
          </Link>
          <div className="hidden items-center gap-8 text-sm text-[#64748B] md:flex">
            <a href="#features" className="hover:text-[#0F172A] transition-colors">Features</a>
            <a href="#how" className="hover:text-[#0F172A] transition-colors">How it works</a>
            <a href="#security" className="hover:text-[#0F172A] transition-colors">Security</a>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/auth/login" className="text-sm font-medium text-[#64748B] hover:text-[#0F172A] transition-colors">
              Sign in
            </Link>
            <Link
              href="/auth/signup"
              className="group inline-flex items-center gap-1.5 rounded-full bg-[#0F172A] px-5 py-2 text-sm font-medium text-white shadow-sm transition-all hover:shadow-md hover:-translate-y-0.5"
            >
              Get started <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </nav>
      </header>

      {/* ── Hero ────────────────────────────────────────── */}
      <section ref={heroRef} className="relative overflow-hidden">
        {/* Subtle ambient gradient — restrained, professional */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-32 left-1/2 h-[500px] w-[700px] -translate-x-1/2 rounded-full bg-[#0F766E]/8 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-[300px] w-[300px] rounded-full bg-[#1D4ED8]/6 blur-3xl" />
        </div>

        <motion.div style={{ y: heroY }} className="mx-auto max-w-7xl px-6 pt-20 pb-16 sm:pt-28 sm:pb-24">
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-16 items-center">
            <div>
              <motion.span
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.1 }}
                className="inline-flex items-center gap-2 rounded-full border border-[#D6D3CC] bg-white px-4 py-1.5 text-xs font-medium text-[#64748B] shadow-sm"
              >
                <HeartPulse className="h-3.5 w-3.5 text-[#0F766E]" />
                Diabetes &amp; Endocrinology clinic OS
              </motion.span>

              <h1 className="mt-6 font-display text-4xl leading-[1.1] tracking-tight sm:text-5xl md:text-6xl">
                <KineticHeadline text="One chart for every patient." />
                <br />
                <span className="text-[#0F766E]">
                  <KineticHeadline text="One screen for the whole clinic." />
                </span>
              </h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 0.8 }}
                className="mt-6 max-w-xl text-base leading-relaxed text-[#64748B] sm:text-lg"
              >
                DocCare replaces scattered notebooks, spreadsheets and WhatsApp
                groups with a single, calm operating system for your practice —
                patients, appointments, prescriptions, labs, pharmacy, billing and
                the patient portal, all talking to each other.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, delay: 1.0 }}
                className="mt-8 flex flex-col items-start gap-3 sm:flex-row"
              >
                <Link
                  href="/auth/signup"
                  className="group inline-flex items-center gap-2 rounded-full bg-[#0F172A] px-7 py-3.5 text-sm font-semibold text-white shadow-md transition-all hover:shadow-lg hover:-translate-y-0.5"
                >
                  Create your clinic
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link
                  href="/auth/login"
                  className="inline-flex items-center gap-2 rounded-full border border-[#D6D3CC] bg-white px-7 py-3.5 text-sm font-semibold text-[#0F172A] transition-all hover:border-[#0F172A]/30 hover:shadow-sm"
                >
                  I already have an account
                </Link>
              </motion.div>

              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: 1.2 }}
                className="mt-5 text-xs text-[#64748B]"
              >
                Free to start · No credit card · Set up in under a minute
              </motion.p>
            </div>

            {/* Hero visual — clean dashboard card */}
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.6, ease: [0.22, 1, 0.36, 1] }}
              className="relative"
            >
              <div className="rounded-2xl border border-[#E2DFD8] bg-white shadow-xl overflow-hidden">
                <div className="flex items-center gap-2 border-b border-[#E2DFD8] bg-[#F7F5F0] px-5 py-3">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                  <span className="ml-4 text-xs text-[#64748B]">doccare.endodocs.in · Dashboard</span>
                </div>
                <div className="grid gap-6 p-6 sm:p-8">
                  <div className="grid gap-4 sm:grid-cols-3">
                    {[
                      { label: "Patients today", value: "42", delta: "+6" },
                      { label: "Appointments", value: "18", delta: "3 waiting" },
                      { label: "Revenue today", value: "₹12,480", delta: "+18%" },
                    ].map((s, i) => (
                      <motion.div
                        key={s.label}
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 0.9 + i * 0.1 }}
                        className="rounded-xl border border-[#E2DFD8] bg-[#F7F5F0] p-5"
                      >
                        <p className="text-xs font-medium text-[#64748B]">{s.label}</p>
                        <p className="mt-2 text-2xl font-semibold tracking-tight text-[#0F172A]">{s.value}</p>
                        <p className="mt-1 text-xs text-emerald-600">{s.delta}</p>
                      </motion.div>
                    ))}
                  </div>
                  <div className="grid gap-2">
                    {[
                      { name: "Priya Sharma", time: "09:00", status: "Checked in", dot: "bg-emerald-500" },
                      { name: "Rahul Verma", time: "09:30", status: "Waiting", dot: "bg-amber-500" },
                      { name: "Anita Iyer", time: "10:00", status: "Scheduled", dot: "bg-gray-300" },
                    ].map((row, i) => (
                      <motion.div
                        key={row.name}
                        initial={{ opacity: 0, x: -12 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.4, delay: 1.2 + i * 0.1 }}
                        className="flex items-center justify-between rounded-lg border border-[#E2DFD8]/60 bg-white px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className={`h-2 w-2 rounded-full ${row.dot}`} />
                          <span className="text-sm font-medium text-[#0F172A]">{row.name}</span>
                        </div>
                        <div className="flex items-center gap-6 text-xs text-[#64748B]">
                          <span className="font-mono">{row.time}</span>
                          <span>{row.status}</span>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Floating invoice chip */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 1.6 }}
                className="pointer-events-none absolute -bottom-4 -right-4 hidden rounded-xl border border-[#E2DFD8] bg-white px-4 py-3 shadow-lg sm:block"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-[#0F172A]">Invoice paid</p>
                    <p className="text-xs text-[#64748B]">INV-2611-0042 · ₹1,240</p>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </motion.div>
      </section>

      {/* ── Stats strip ─────────────────────────────────── */}
      <section className="border-y border-[#E2DFD8] bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 py-12 sm:grid-cols-4">
          {stats.map((s, i) => (
            <motion.div
              key={s.label}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              className="text-center"
            >
              <p className="font-display text-2xl tracking-tight text-[#0F172A] sm:text-3xl">{s.value}</p>
              <p className="mt-2 text-xs text-[#64748B]">{s.label}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────── */}
      <section id="features" className="mx-auto max-w-7xl px-6 py-20 sm:py-28">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={{ duration: 0.6 }}
          className="mx-auto max-w-2xl text-center"
        >
          <h2 className="font-display text-3xl tracking-tight text-[#0F172A] sm:text-4xl md:text-5xl">
            Everything a clinic actually needs.
          </h2>
          <p className="mt-5 text-base leading-relaxed text-[#64748B] sm:text-lg">
            Not a feature checklist — a workflow. Each piece knows about the
            others, so a consultation becomes a prescription becomes a bill
            becomes a portal notification, without anyone retyping a thing.
          </p>
        </motion.div>

        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f, i) => (
            <motion.article
              key={f.title}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.07 }}
              className="group rounded-2xl border border-[#E2DFD8] bg-white p-7 transition-all hover:border-[#0F766E]/40 hover:shadow-md"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E8F3F1] text-[#0F766E] transition-colors group-hover:bg-[#0F766E] group-hover:text-white">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-5 text-lg font-semibold tracking-tight text-[#0F172A]">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#64748B]">{f.body}</p>
            </motion.article>
          ))}
        </div>
      </section>

      {/* ── How it works ────────────────────────────────── */}
      <section id="how" className="bg-[#0F172A] text-white">
        <div className="mx-auto max-w-7xl px-6 py-20 sm:py-28">
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-20">
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.6 }}
            >
              <h2 className="font-display text-3xl tracking-tight sm:text-4xl md:text-5xl">
                From sign-up to first patient
                <br />
                <span className="text-[#7CFF6B]">in five minutes.</span>
              </h2>
              <p className="mt-5 text-base text-white/70 sm:text-lg">
                No install, no IT ticket, no data migration headaches. Create your
                clinic, invite your staff, and start seeing patients the same
                morning.
              </p>
            </motion.div>
            <ol className="space-y-6">
              {steps.map((s, i) => (
                <motion.li
                  key={s.n}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ duration: 0.5, delay: i * 0.1 }}
                  className="flex gap-5 border-t border-white/10 pt-6"
                >
                  <span className="font-display text-2xl text-white/30">{s.n}</span>
                  <div>
                    <p className="font-semibold">{s.t}</p>
                    <p className="mt-1 text-sm text-white/60">{s.d}</p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ── Security ─────────────────────────────────────── */}
      <section id="security" className="mx-auto max-w-7xl px-6 py-20 sm:py-28">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-20">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.6 }}
          >
            <span className="inline-flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <Shield className="h-4 w-4" /> Built for trust
            </span>
            <h2 className="mt-4 font-display text-3xl tracking-tight text-[#0F172A] sm:text-4xl md:text-5xl">
              Your patients&apos; data
              <br />
              <span className="text-[#0F766E]">stays yours.</span>
            </h2>
            <p className="mt-5 text-base text-[#64748B] sm:text-lg">
              Every clinic is isolated down to the row. Role-based access, hashed
              passwords, secure sessions and a database you own — no
              third-party data brokers in the middle.
            </p>
            <ul className="mt-8 space-y-3">
              {trust.map((t, i) => (
                <motion.li
                  key={t}
                  initial={{ opacity: 0, x: -16 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ duration: 0.4, delay: i * 0.06 }}
                  className="flex items-center gap-3 text-sm text-[#0F172A]"
                >
                  <CheckCircle2 className="h-5 w-5 text-[#0F766E]" />
                  <span>{t}</span>
                </motion.li>
              ))}
            </ul>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.6 }}
            className="flex items-center justify-center"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#E2DFD8] bg-white p-8 shadow-lg">
              <div className="flex items-center gap-3">
                <Clock className="h-5 w-5 text-[#0F766E]" />
                <p className="text-sm font-semibold text-[#0F172A]">Always on, always fast</p>
              </div>
              <p className="mt-3 text-sm text-[#64748B]">
                Hosted on a modern stack, with automatic daily reminders and a
                keep-alive that never sleeps.
              </p>
              <div className="mt-6 rounded-xl bg-[#F7F5F0] p-4">
                <p className="text-xs text-[#64748B]">Reminders sent today</p>
                <p className="mt-1 text-2xl font-semibold text-[#0F172A]">24</p>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────── */}
      <section className="bg-[#0F766E] text-white">
        <div className="mx-auto max-w-7xl px-6 py-20 text-center sm:py-28">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.6 }}
          >
            <h2 className="font-display text-3xl tracking-tight sm:text-4xl md:text-5xl">
              Ready to run your clinic differently?
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base text-white/80 sm:text-lg">
              Set up your practice in five minutes. Free to start, no card
              required.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/auth/signup"
                className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-semibold text-[#0F766E] transition-all hover:-translate-y-0.5 hover:shadow-lg"
              >
                Create your clinic
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/auth/login"
                className="inline-flex items-center gap-2 rounded-full border border-white/40 px-7 py-3.5 text-sm font-semibold text-white transition-all hover:bg-white/10"
              >
                Sign in
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────── */}
      <footer className="border-t border-[#E2DFD8] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-10 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0F172A] text-white">
              <HeartPulse className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold text-[#0F172A]">DocCare</span>
          </div>
          <p className="text-xs text-[#64748B]">
            © {new Date().getFullYear()} DocCare. All rights reserved.
          </p>
          <div className="flex items-center gap-6 text-xs text-[#64748B]">
            <Link href="/auth/login" className="hover:text-[#0F172A]">Sign in</Link>
            <Link href="/auth/signup" className="hover:text-[#0F172A]">Sign up</Link>
          </div>
        </div>
        <div className="border-t border-[#E2DFD8] bg-[#F7F5F0]">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-center gap-2 px-6 py-5 text-center sm:flex-row sm:gap-4">
            <p className="text-xs text-[#64748B]">
              Developed by{" "}
              <a
                href="https://www.linkedin.com/in/drajeevreddy/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#0F172A] hover:text-[#0F766E] transition-colors"
              >
                Rajeev Reddy
              </a>
            </p>
            <span className="hidden text-[#64748B]/40 sm:inline">·</span>
            <a
              href="https://www.linkedin.com/in/drajeevreddy/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Rajeev Reddy on LinkedIn"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E2DFD8] bg-white px-3 py-1 text-xs font-medium text-[#64748B] transition-all hover:border-[#0A66C2] hover:text-[#0A66C2]"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
              </svg>
              LinkedIn
            </a>
            <span className="hidden text-[#64748B]/40 sm:inline">·</span>
            <a
              href="https://quivane.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-[#64748B] hover:text-[#0F172A] transition-colors"
            >
              quivane
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
