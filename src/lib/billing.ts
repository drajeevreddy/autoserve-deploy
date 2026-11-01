/**
 * Billing helpers shared by the invoice list and the invoice screen.
 *
 * These are pure functions (no Supabase, no React) so both the list and the
 * print view derive the same numbers. The database stores the totals, but a
 * bill is only correct if "paid" and "balance due" are computed from the
 * payments that were actually recorded — a single `status` column cannot express
 * a part payment.
 */

import type { CSSProperties } from "react";

import { toLocalDate } from "@/lib/utils";

export type InvoicePayment = {
  id: string;
  amount: number | string;
  payment_method?: string | null;
  reference_number?: string | null;
  notes?: string | null;
  created_at?: string | null;
};

export type InvoiceLine = {
  id?: string;
  description: string;
  quantity: number | string;
  unit_price: number | string;
  total: number | string;
  gst_rate?: number | string | null;
};

export type InvoiceRecord = {
  id: string;
  invoice_number?: string | null;
  patient_id?: string | null;
  patient_name?: string | null;
  patients?: {
    first_name?: string | null;
    last_name?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  /** The staff member who raised the bill (embedded through created_by). */
  profiles?: { full_name?: string | null } | null;
  status?: string | null;
  status_text?: string | null;
  subtotal?: number | string | null;
  tax_percentage?: number | string | null;
  tax_amount?: number | string | null;
  discount?: number | string | null;
  total?: number | string | null;
  due_date?: string | null;
  paid_at?: string | null;
  payment_method?: string | null;
  notes?: string | null;
  date?: string | null;
  created_at?: string | null;
  gst_enabled?: boolean | null;
  invoice_items?: InvoiceLine[] | null;
  payments?: InvoicePayment[] | null;
};

export type InvoiceState = "paid" | "partial" | "unpaid" | "draft" | "cancelled";

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Lines shown on the bill. An invoice created before line items existed has
 *  only a total, so it is shown as one line instead of an empty table. */
export function linesOf(inv: InvoiceRecord): InvoiceLine[] {
  const lines = (inv.invoice_items || []).filter(Boolean);
  if (lines.length > 0) {
    return [...lines].sort((a, b) => num(a.total) - num(b.total));
  }
  const total = num(inv.total);
  if (total <= 0) return [];
  return [
    {
      description: inv.notes?.trim() ? inv.notes.trim() : "Consultation / services",
      quantity: 1,
      unit_price: total,
      total,
      gst_rate: 0,
    },
  ];
}

export const paymentsOf = (inv: InvoiceRecord): InvoicePayment[] =>
  [...(inv.payments || [])].sort(
    (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
  );

export const paidOf = (inv: InvoiceRecord): number =>
  round2(paymentsOf(inv).reduce((t, p) => t + num(p.amount), 0));

export const dueOf = (inv: InvoiceRecord): number =>
  Math.max(0, round2(num(inv.total) - paidOf(inv)));

export function stateOf(inv: InvoiceRecord): InvoiceState {
  const s = (inv.status || "").toLowerCase();
  if (s === "cancelled" || s === "refunded") return "cancelled";
  if (s === "draft") return "draft";
  const total = num(inv.total);
  const paid = paidOf(inv);
  if (total > 0 && paid >= total - 0.5) return "paid";
  if (paid > 0) return "partial";
  return "unpaid";
}

export const STATE_LABEL: Record<InvoiceState, string> = {
  paid: "Paid",
  partial: "Partly paid",
  unpaid: "Unpaid",
  draft: "Draft",
  cancelled: "Cancelled",
};

/** "paid" | "partial" | "unpaid" — the three buckets the list can filter by. */
export const listBucket = (inv: InvoiceRecord): "paid" | "partial" | "unpaid" => {
  const state = stateOf(inv);
  if (state === "paid") return "paid";
  if (state === "partial") return "partial";
  return "unpaid";
};

export const patientNameOf = (inv: InvoiceRecord): string => {
  const fromRecord = (inv.patients
    ? `${inv.patients.first_name || ""} ${inv.patients.last_name || ""}`.trim()
    : "");
  return fromRecord || inv.patient_name?.trim() || "Patient";
};

export const initialsOf = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] || "")
    .join("")
    .toUpperCase() || "?";

const HUES = [168, 200, 230, 262, 292, 330, 14, 34, 90, 120];

/** A stable colour per patient, so the same name keeps the same avatar. */
export function avatarStyle(name: string): CSSProperties {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return { backgroundColor: `hsl(${HUES[h % HUES.length]} 42% 40%)` };
}

export function gstEnabledOf(inv: InvoiceRecord): boolean {
  if (inv.gst_enabled === false) return false;
  return num(inv.tax_amount) > 0 || num(inv.tax_percentage) > 0;
}

/** GST grouped by rate, apportioned across the discount the way the total was. */
export function gstGroups(inv: InvoiceRecord): { rate: number; amount: number }[] {
  if (!gstEnabledOf(inv)) return [];
  const fallbackRate = num(inv.tax_percentage);
  const subtotal = num(inv.subtotal) || linesOf(inv).reduce((t, l) => t + num(l.total), 0);
  const discount = num(inv.discount);
  const factor = subtotal > 0 ? 1 - discount / subtotal : 1;
  const groups = new Map<number, number>();

  for (const line of linesOf(inv)) {
    const rate = num(line.gst_rate) || fallbackRate;
    if (rate <= 0) continue;
    const taxable = num(line.unit_price) * num(line.quantity) * factor;
    groups.set(rate, (groups.get(rate) || 0) + (taxable * rate) / 100);
  }

  // Lines without a rate (older invoices) fall back to the invoice-level tax.
  if (groups.size === 0 && fallbackRate > 0 && num(inv.tax_amount) > 0) {
    groups.set(fallbackRate, num(inv.tax_amount));
  }

  return [...groups.entries()]
    .map(([rate, amount]) => ({ rate, amount: round2(amount) }))
    .sort((a, b) => a.rate - b.rate);
}

const PAYMENT_METHODS: Record<string, string> = {
  cash: "Cash",
  card: "Card",
  upi: "UPI",
  bank_transfer: "Bank transfer",
  bank: "Bank transfer",
  insurance: "Insurance",
  other: "Other",
};

// Bills in India read day-first ("1 Nov 2026"), which en-US would render as
// "Nov 1, 2026". Both formatters are locale-pinned so the printed bill never
// depends on the browser's locale.
export const formatBillDate = (value: string | Date): string =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(toLocalDate(value));

export const formatDayMonthYear = (value: string | Date): string =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(toLocalDate(value));

export const paymentMethodLabel = (m?: string | null): string =>
  (m && PAYMENT_METHODS[m]) || (m ? m.replace(/_/g, " ") : "—");

export const PAYMENT_METHOD_OPTIONS = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "insurance", label: "Insurance" },
];

/** Digits only, with the Indian country code, for wa.me links. */
export function waNumber(phone?: string | null): string {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d;
}

export function waLink(phone: string | null | undefined, text: string): string | null {
  const n = waNumber(phone);
  if (!n) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

/** 124500 → "Rupees One Lakh Twenty Four Thousand Five Hundred Only" */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const under100 = (n: number): string =>
  n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : "");
const under1000 = (n: number): string =>
  [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : "", under100(n % 100)]
    .filter(Boolean)
    .join(" ");

export function amountInWords(amount: number): string {
  const rupees = Math.floor(Math.round(amount * 100) / 100);
  const paise = Math.round((amount - rupees) * 100);
  if (!rupees && !paise) return "Rupees Zero Only";

  const parts: string[] = [];
  const crore = Math.floor(rupees / 1e7);
  const lakh = Math.floor((rupees % 1e7) / 1e5);
  const thousand = Math.floor((rupees % 1e5) / 1e3);
  const rest = rupees % 1e3;
  if (crore) parts.push(`${under1000(crore)} Crore`);
  if (lakh) parts.push(`${under100(lakh)} Lakh`);
  if (thousand) parts.push(`${under100(thousand)} Thousand`);
  if (rest) parts.push(under1000(rest));

  return `Rupees ${parts.join(" ") || "Zero"}${paise ? ` and ${under100(paise)} Paise` : ""} Only`;
}
