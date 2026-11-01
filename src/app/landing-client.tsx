"use client";

import { motion, useScroll, useTransform, useMotionValue, useSpring } from "framer-motion";
import { useRef, useState, useEffect } from "react";
import Link from "next/link";
import { HeartPulse, Calendar, Users, Pill, FlaskConical, Receipt, ArrowRight, Shield, Clock, Sparkles, CheckCircle2 } from "lucide-react";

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

// Kinetic text reveal — word by word
function KineticHeadline({ text, className }: { text: string; className?: string }) {
  const words = text.split(" ");
  return (
    <span className={className}>
      {words.map((w, i) => (
        <motion.span
          key={i}
          initial={{ opacity: 0, y: 40, rotateX: -40 }}
          animate={{ opacity: 1, y: 0, rotateX: 0 }}
          transition={{ duration: 0.7, delay: 0.1 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="inline-block mr-[0.25em]"
          style={{ transformOrigin: "bottom" }}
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
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 120]);
  const heroScale = useTransform(scrollYProgress, [0, 1], [1, 0.96]);
  const heroOpacity = useTransform(scrollYProgress, [0, 0.8], [1, 0]);

  // Mouse parallax for the gradient mesh
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 20 });
  const sy = useSpring(my, { stiffness: 60, damping: 20 });

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const { innerWidth: w, innerHeight: h } = window;
      mx.set((e.clientX / w - 0.5) * 40);
      my.set((e.clientY / h - 0.5) * 40);
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, [mx, my]);

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-white antialiased selection:bg-[#7CFF6B]/30 selection:text-white overflow-x-hidden">
      {/* ── Nav ─────────────────────────────────────────── */}
      <motion.header
        initial={{ y: -40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="fixed top-0 z-40 w-full backdrop-blur-xl bg-[#0A0A0B]/70 border-b border-white/5"
      >
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2.5 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-black transition-transform group-hover:rotate-12">
              <HeartPulse className="h-5 w-5" />
            </span>
            <span className="text-lg font-semibold tracking-tight">DocCare</span>
          </Link>
          <div className="hidden items-center gap-8 text-sm text-white/60 md:flex">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#how" className="hover:text-white transition-colors">How it works</a>
            <a href="#security" className="hover:text-white transition-colors">Security</a>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/auth/login" className="text-sm font-medium text-white/70 hover:text-white transition-colors">
              Sign in
            </Link>
            <Link
              href="/auth/signup"
              className="group inline-flex items-center gap-1.5 rounded-full bg-[#7CFF6B] px-5 py-2 text-sm font-semibold text-black transition-all hover:shadow-[0_0_40px_-5px_#7CFF6B] hover:-translate-y-0.5"
            >
              Get started <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </nav>
      </motion.header>

      {/* ── Hero ────────────────────────────────────────── */}
      <section ref={heroRef} className="relative min-h-[100svh] overflow-hidden pt-24">
        {/* Kinetic gradient mesh driven by mouse */}
        <motion.div aria-hidden className="pointer-events-none absolute inset-0 -z-10" style={{ x: sx, y: sy }}>
          <div className="absolute top-[-10%] left-[10%] h-[70vh] w-[70vh] rounded-full bg-[#7CFF6B]/20 blur-[120px]" />
          <div className="absolute bottom-[-20%] right-[5%] h-[60vh] w-[60vh] rounded-full bg-[#FF5C8A]/15 blur-[120px]" />
          <div className="absolute top-[30%] right-[30%] h-[40vh] w-[40vh] rounded-full bg-[#5B8CFF]/15 blur-[120px]" />
        </motion.div>

        {/* Grid overlay */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07]" style={{
          backgroundImage: "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
          backgroundSize: "80px 80px",
        }} />

        <motion.div style={{ y: heroY, scale: heroScale, opacity: heroOpacity }} className="mx-auto max-w-7xl px-6 pt-16 pb-24 sm:pt-24">
          <div className="max-w-5xl">
            <motion.span
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-1.5 text-xs font-medium text-white/70 backdrop-blur"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#7CFF6B]" />
              Diabetes &amp; Endocrinology clinic OS
            </motion.span>

            <h1 className="mt-10 font-display text-[clamp(3rem,9vw,8rem)] leading-[0.95] tracking-[-0.04em]">
              <KineticHeadline text="One chart for every patient." />
              <br />
              <span className="italic text-[#7CFF6B]">
                <KineticHeadline text="One screen for the whole clinic." />
              </span>
            </h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.9 }}
              className="mt-8 max-w-2xl text-lg leading-relaxed text-white/60 sm:text-xl"
            >
              DocCare replaces scattered notebooks, spreadsheets and WhatsApp groups
              with a single, calm operating system for your practice — patients,
              appointments, prescriptions, labs, pharmacy, billing and the patient
              portal, all talking to each other.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 1.1 }}
              className="mt-12 flex flex-col items-start gap-4 sm:flex-row"
            >
              <Link
                href="/auth/signup"
                className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full bg-[#7CFF6B] px-8 py-4 text-sm font-semibold text-black transition-all hover:shadow-[0_0_60px_-10px_#7CFF6B]"
              >
                <span className="relative z-10">Create your clinic</span>
                <ArrowRight className="relative z-10 h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link
                href="/auth/login"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 px-8 py-4 text-sm font-semibold text-white/80 transition-all hover:border-white/40 hover:text-white"
              >
                I already have an account
              </Link>
            </motion.div>
          </div>

          {/* Hero visual — floating mock dashboard */}
          <motion.div
            initial={{ opacity: 0, y: 60 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, delay: 1.3, ease: [0.22, 1, 0.36, 1] }}
            className="relative mt-24"
          >
            <div className="relative mx-auto max-w-5xl rounded-2xl border border-white/10 bg-white/[0.03] p-2 backdrop-blur-xl shadow-[0_40px_120px_-20px_rgba(0,0,0,0.6)]">
              <div className="rounded-xl bg-[#111113] overflow-hidden">
                <div className="flex items-center gap-2 border-b border-white/5 px-5 py-3">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                  <span className="ml-4 text-xs text-white/40">doccare.endodocs.in · Dashboard</span>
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
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 1.6 + i * 0.1 }}
                        className="rounded-xl border border-white/5 bg-white/[0.02] p-5"
                      >
                        <p className="text-xs font-medium text-white/50">{s.label}</p>
                        <p className="mt-2 text-2xl font-semibold tracking-tight">{s.value}</p>
                        <p className="mt-1 text-xs text-[#7CFF6B]">{s.delta}</p>
                      </motion.div>
                    ))}
                  </div>
                  <div className="grid gap-2">
                    {[
                      { name: "Priya Sharma", time: "09:00", status: "Checked in", dot: "bg-emerald-500" },
                      { name: "Rahul Verma", time: "09:30", status: "Waiting", dot: "bg-amber-500" },
                      { name: "Anita Iyer", time: "10:00", status: "Scheduled", dot: "bg-white/30" },
                    ].map((row, i) => (
                      <motion.div
                        key={row.name}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.4, delay: 1.9 + i * 0.1 }}
                        className="flex items-center justify-between rounded-lg border border-white/5 bg-white/[0.02] px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className={`h-2 w-2 rounded-full ${row.dot}`} />
                          <span className="text-sm font-medium">{row.name}</span>
                        </div>
                        <div className="flex items-center gap-6 text-xs text-white/50">
                          <span className="font-mono">{row.time}</span>
                          <span>{row.status}</span>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.6, delay: 2.3 }}
              className="pointer-events-none absolute -bottom-6 -right-6 hidden rounded-2xl border border-white/10 bg-[#111113] px-5 py-4 shadow-2xl sm:block"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#7CFF6B]/20 text-[#7CFF6B]">
                  <CheckCircle2 className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold">Invoice paid</p>
                  <p className="text-xs text-white/50">INV-2611-0042 · ₹1,240</p>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </motion.div>
      </section>

      {/* ── Stats ────────────────────────────────────────── */}
      <section className="border-y border-white/5 bg-[#0A0A0B]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-6 py-16 sm:grid-cols-4">
          {stats.map((s, i) => (
            <motion.div
              key={s.label}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.6, delay: i * 0.1 }}
              className="text-center"
            >
              <p className="font-display text-3xl tracking-tight sm:text-5xl">{s.value}</p>
              <p className="mt-2 text-xs text-white/50">{s.label}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────── */}
      <section id="features" className="mx-auto max-w-7xl px-6 py-32 sm:py-40">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={{ duration: 0.7 }}
          className="mx-auto max-w-2xl"
        >
          <h2 className="font-display text-5xl tracking-[-0.03em] sm:text-6xl md:text-7xl">
            Everything a clinic
            <br />
            <span className="text-[#7CFF6B]">actually needs.</span>
          </h2>
          <p className="mt-6 text-lg leading-relaxed text-white/60">
            Not a feature checklist — a workflow. Each piece knows about the
            others, so a consultation becomes a prescription becomes a bill
            becomes a portal notification, without anyone retyping a thing.
          </p>
        </motion.div>

        <div className="mt-20 grid gap-px overflow-hidden rounded-3xl border border-white/10 bg-white/5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f, i) => (
            <motion.article
              key={f.title}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.6, delay: i * 0.08 }}
              className="group relative bg-[#0A0A0B] p-8 transition-colors hover:bg-white/[0.03]"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-[#7CFF6B] transition-all group-hover:border-[#7CFF6B]/40 group-hover:bg-[#7CFF6B]/10">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-6 text-xl font-semibold tracking-tight">{f.title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-white/50">{f.body}</p>
              <ArrowRight className="absolute bottom-8 right-8 h-4 w-4 text-white/20 transition-all group-hover:translate-x-1 group-hover:text-[#7CFF6B]" />
            </motion.article>
          ))}
        </div>
      </section>

      {/* ── How it works ────────────────────────────────── */}
      <section id="how" className="relative overflow-hidden bg-white text-black">
        <div className="mx-auto max-w-7xl px-6 py-32 sm:py-40">
          <div className="grid gap-16 lg:grid-cols-2 lg:gap-24">
            <motion.div
              initial={{ opacity: 0, x: -40 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={{ duration: 0.7 }}
            >
              <h2 className="font-display text-5xl tracking-[-0.03em] sm:text-6xl md:text-7xl">
                From sign-up to first patient
                <br />
                <span className="italic">in five minutes.</span>
              </h2>
              <p className="mt-6 max-w-md text-lg text-black/60">
                No install, no IT ticket, no data migration headaches. Create your
                clinic, invite your staff, and start seeing patients the same
                morning.
              </p>
            </motion.div>
            <ol className="space-y-10">
              {steps.map((s, i) => (
                <motion.li
                  key={s.n}
                  initial={{ opacity: 0, x: 40 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-80px" }}
                  transition={{ duration: 0.6, delay: i * 0.12 }}
                  className="flex gap-6 border-t border-black/10 pt-6"
                >
                  <span className="font-display text-4xl text-black/20">{s.n}</span>
                  <div>
                    <p className="text-xl font-semibold tracking-tight">{s.t}</p>
                    <p className="mt-2 text-sm text-black/60">{s.d}</p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ── Security ─────────────────────────────────────── */}
      <section id="security" className="mx-auto max-w-7xl px-6 py-32 sm:py-40">
        <div className="grid gap-16 lg:grid-cols-2 lg:gap-24">
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.7 }}
          >
            <span className="inline-flex items-center gap-2 text-xs font-medium text-white/50">
              <Shield className="h-4 w-4" /> Built for trust
            </span>
            <h2 className="mt-4 font-display text-5xl tracking-[-0.03em] sm:text-6xl">
              Your patients&apos; data
              <br />
              <span className="text-[#7CFF6B]">stays yours.</span>
            </h2>
            <p className="mt-6 text-lg text-white/60">
              Every clinic is isolated down to the row. Role-based access, hashed
              passwords, secure sessions and a database you own — no
              third-party data brokers in the middle.
            </p>
            <ul className="mt-10 space-y-4">
              {trust.map((t, i) => (
                <motion.li
                  key={t}
                  initial={{ opacity: 0, x: -20 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-60px" }}
                  transition={{ duration: 0.5, delay: i * 0.08 }}
                  className="flex items-center gap-3 text-sm"
                >
                  <CheckCircle2 className="h-5 w-5 text-[#7CFF6B]" />
                  <span>{t}</span>
                </motion.li>
              ))}
            </ul>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.7 }}
            className="flex items-center justify-center"
          >
            <div className="relative w-full max-w-sm">
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-8 backdrop-blur">
                <div className="flex items-center gap-3">
                  <Clock className="h-5 w-5 text-[#7CFF6B]" />
                  <p className="text-sm font-semibold">Always on, always fast</p>
                </div>
                <p className="mt-3 text-sm text-white/60">
                  Hosted on a modern stack, with automatic daily reminders and a
                  keep-alive that never sleeps.
                </p>
                <div className="mt-6 rounded-2xl bg-white/5 p-4">
                  <p className="text-xs text-white/50">Reminders sent today</p>
                  <p className="mt-1 text-3xl font-semibold">24</p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-[#7CFF6B] text-black">
        <div className="relative mx-auto max-w-7xl px-6 py-32 sm:py-40">
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ duration: 0.7 }}
            className="max-w-3xl"
          >
            <h2 className="font-display text-6xl tracking-[-0.04em] sm:text-7xl md:text-8xl">
              Ready to run
              <br />
              your clinic
              <br />
              differently?
            </h2>
            <p className="mt-6 max-w-md text-lg text-black/70">
              Set up your practice in five minutes. Free to start, no card
              required.
            </p>
            <div className="mt-10 flex flex-col items-start gap-4 sm:flex-row">
              <Link
                href="/auth/signup"
                className="group inline-flex items-center gap-2 rounded-full bg-black px-8 py-4 text-sm font-semibold text-white transition-all hover:-translate-y-0.5 hover:shadow-xl"
              >
                Create your clinic
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link
                href="/auth/login"
                className="inline-flex items-center gap-2 rounded-full border border-black/20 px-8 py-4 text-sm font-semibold text-black transition-all hover:bg-black/5"
              >
                Sign in
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────── */}
      <footer className="border-t border-white/5 bg-[#0A0A0B]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 py-10 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white text-black">
              <HeartPulse className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold">DocCare</span>
          </div>
          <p className="text-xs text-white/40">
            © {new Date().getFullYear()} DocCare. All rights reserved.
          </p>
          <div className="flex items-center gap-6 text-xs text-white/40">
            <Link href="/auth/login" className="hover:text-white">Sign in</Link>
            <Link href="/auth/signup" className="hover:text-white">Sign up</Link>
          </div>
        </div>
        <div className="border-t border-white/5">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-center gap-2 px-6 py-5 text-center sm:flex-row sm:gap-4">
            <p className="text-xs text-white/40">
              Developed by{" "}
              <a
                href="https://www.linkedin.com/in/drajeevreddy/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-white/70 hover:text-[#7CFF6B] transition-colors"
              >
                Rajeev Reddy
              </a>
            </p>
            <span className="hidden text-white/20 sm:inline">·</span>
            <a
              href="https://www.linkedin.com/in/drajeevreddy/"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Rajeev Reddy on LinkedIn"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-white/50 transition-all hover:border-[#0A66C2] hover:text-[#0A66C2]"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
              </svg>
              LinkedIn
            </a>
            <span className="hidden text-white/20 sm:inline">·</span>
            <a
              href="https://quivane.in/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-white/40 hover:text-white transition-colors"
            >
              quivane
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
