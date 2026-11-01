"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { getBillingProfile, getInvoiceDetail, recordInvoicePayment } from "@/lib/queries";
import {
  PAYMENT_METHOD_OPTIONS,
  formatBillDate,
  formatDayMonthYear,
  STATE_LABEL,
  amountInWords,
  dueOf,
  gstEnabledOf,
  gstGroups,
  linesOf,
  num,
  paidOf,
  patientNameOf,
  paymentMethodLabel,
  paymentsOf,
  stateOf,
  waLink,
  type InvoicePayment,
  type InvoiceRecord,
} from "@/lib/billing";
import { cn, formatCurrency, formatTime, toLocalDate } from "@/lib/utils";
import {
  ArrowLeft,
  IndianRupee,
  Loader2,
  MessageCircle,
  Printer,
  QrCode,
  ReceiptText,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

type ClinicProfile = {
  clinic_name?: string | null;
  tagline?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip_code?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  upi_id?: string | null;
  logo_url?: string | null;
  invoice_footer?: string | null;
  invoice_terms?: string | null;
};

const formatPhone = (phone?: string | null): string => {
  const digits = String(phone || "").replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? `+91 ${digits.slice(0, 5)} ${digits.slice(5)}` : String(phone || "");
};

/** Milliseconds for a nullable timestamp, so sorting/ordering never falls back to `0`. */
const timeOf = (value?: string | null): number => (value ? toLocalDate(value).getTime() : 0);

/** Print just one node — used for the receipt, which is a document of its own. */
function printNode(node: HTMLElement | null, title: string) {
  if (!node) return;
  const box = document.createElement("div");
  box.id = "print-receipt";
  box.appendChild(node.cloneNode(true));
  document.body.appendChild(box);
  document.body.classList.add("printing-receipt");

  const previousTitle = document.title;
  document.title = title;
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    document.body.classList.remove("printing-receipt");
    box.remove();
    document.title = previousTitle;
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  setTimeout(() => {
    window.print();
    setTimeout(cleanup, 1500);
  }, 60);
}

export default function InvoiceDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);
  const [profile, setProfile] = useState<ClinicProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [paySaving, setPaySaving] = useState(false);

  const [linkOpen, setLinkOpen] = useState(false);
  const [receipt, setReceipt] = useState<InvoicePayment | null>(null);
  const [qr, setQr] = useState("");
  const receiptRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (invoiceId: string) => {
    const [inv, prof] = await Promise.all([getInvoiceDetail(invoiceId), getBillingProfile()]);
    setInvoice((inv || null) as InvoiceRecord | null);
    setProfile((prof || null) as ClinicProfile | null);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (!id) return;
    load(id).catch(() => setLoading(false));
  }, [id, load]);

  const lines = invoice ? linesOf(invoice) : [];
  const payments = invoice ? paymentsOf(invoice) : [];
  const paid = invoice ? paidOf(invoice) : 0;
  const due = invoice ? dueOf(invoice) : 0;
  const state = invoice ? stateOf(invoice) : "unpaid";
  const gstOn = invoice ? gstEnabledOf(invoice) : false;
  const groups = invoice ? gstGroups(invoice) : [];
  const patientName = invoice ? patientNameOf(invoice) : "Patient";
  const patientPhone = invoice?.patients?.phone || null;
  const patientEmail = invoice?.patients?.email || null;

  const clinicName = profile?.clinic_name || "DocCare Clinic";
  const addressLine = [profile?.address, profile?.city, profile?.state, profile?.zip_code]
    .filter(Boolean)
    .join(", ");

  const upiLink = useMemo(() => {
    const vpa = profile?.upi_id?.trim();
    if (!vpa || due <= 0) return "";
    const params = new URLSearchParams({
      pa: vpa,
      pn: clinicName,
      am: due.toFixed(2),
      cu: "INR",
      tn: invoice?.invoice_number || "Invoice",
    });
    return `upi://pay?${params.toString()}`;
  }, [profile?.upi_id, clinicName, due, invoice?.invoice_number]);

  useEffect(() => {
    if (!upiLink) {
      setQr("");
      return;
    }
    let alive = true;
    QRCode.toString(upiLink, { type: "svg", margin: 0, width: 240, errorCorrectionLevel: "M" })
      .then((svg) => {
        if (alive) setQr(svg);
      })
      .catch(() => {
        if (alive) setQr("");
      });
    return () => {
      alive = false;
    };
  }, [upiLink]);

  const waHref = invoice
    ? waLink(
        patientPhone,
        `Hi ${patientName.split(" ")[0]}, here is your bill from ${clinicName}: ${
          invoice.invoice_number
        } — ${formatCurrency(num(invoice.total))}${
          due > 0 ? ` (${formatCurrency(due)} pending)` : " (paid in full)"
        }. Thank you!`
      )
    : null;

  const openPayment = () => {
    setPayAmount(due > 0 ? String(due) : "");
    setPayMethod("cash");
    setPayReference("");
    setPayNotes("");
    setPayOpen(true);
  };

  const savePayment = async () => {
    if (!invoice) return;
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter an amount greater than zero");
      return;
    }
    setPaySaving(true);
    try {
      await recordInvoicePayment({
        invoiceId: invoice.id,
        amount,
        paymentMethod: payMethod,
        referenceNumber: payReference || undefined,
        notes: payNotes || undefined,
      });
      toast.success("Payment recorded");
      setPayOpen(false);
      await load(invoice.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the payment");
    } finally {
      setPaySaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-secondary">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="mx-auto flex max-w-[1180px] flex-col items-center justify-center py-24 text-center">
        <ReceiptText className="mb-4 h-12 w-12 text-secondary/40" />
        <h2 className="text-sm font-medium text-primary">Invoice not found</h2>
        <p className="mt-1 text-xs text-secondary">It may have been deleted, or it belongs to another clinic.</p>
        <Link href="/billing" className="mt-4 text-sm font-medium text-accent hover:underline">
          Back to billing
        </Link>
      </div>
    );
  }

  const receiptNo = (payment: InvoicePayment) => {
    const index = payments.findIndex((p) => p.id === payment.id);
    return `${invoice.invoice_number}-R${Math.max(0, index) + 1}`;
  };

  return (
    <div className="mx-auto max-w-[1180px] space-y-4">
      {/* Actions — never printed */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/billing"
          className="-ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-secondary transition-colors hover:bg-hover hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Billing
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {due > 0 && (
            <Button size="sm" onClick={openPayment}>
              <IndianRupee className="h-4 w-4" />
              Record payment
            </Button>
          )}
          {due > 0 && upiLink && (
            <Button variant="outline" size="sm" onClick={() => setLinkOpen(true)}>
              <QrCode className="h-4 w-4" />
              Payment link
            </Button>
          )}
          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1ebe5b]"
            >
              <MessageCircle className="h-4 w-4" />
              Send on WhatsApp
            </a>
          )}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print / PDF
          </Button>
        </div>
      </div>

      <div className="inv-sheet">
        <div className="inv-head">
          <div>
            <h2 className="inv-clinic">{clinicName}</h2>
            <div className="inv-meta mt-1">
              {[
                profile?.tagline,
                addressLine,
                profile?.phone ? formatPhone(profile.phone) : "",
                profile?.gstin ? `GSTIN ${profile.gstin}` : "",
              ]
                .filter(Boolean)
                .map((line) => (
                  <div key={String(line)}>{line}</div>
                ))}
            </div>
          </div>
          <div className="text-right">
            <div className="inv-kicker">Invoice</div>
            <div className="inv-number">{invoice.invoice_number}</div>
            <div className="inv-meta mt-1">
              <div>
                {formatBillDate(invoice.date || invoice.created_at || new Date())}
              </div>
              {invoice.profiles?.full_name && <div>{invoice.profiles.full_name}</div>}
            </div>
            <span className={cn("inv-status mt-2", state)}>{STATE_LABEL[state]}</span>
          </div>
        </div>

        <div className="inv-rule" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inv-kicker">Billed to</div>
            <div className="text-base font-semibold">{patientName}</div>
            <div className="inv-meta">
              {[patientPhone ? formatPhone(patientPhone) : "", patientEmail || ""]
                .filter(Boolean)
                .map((line) => (
                  <div key={String(line)}>{line}</div>
                ))}
            </div>
          </div>
        </div>

        <table className="inv-table">
          <thead>
            <tr>
              <th>Item</th>
              <th className="r qty">Qty</th>
              <th className="r">Rate</th>
              {gstOn && <th className="r">GST</th>}
              <th className="r">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => {
              const rate = num(line.gst_rate) || num(invoice.tax_percentage);
              return (
                <tr key={line.id || `${line.description}-${i}`}>
                  <td>{line.description}</td>
                  <td className="r">{num(line.quantity)}</td>
                  <td className="r">{formatCurrency(num(line.unit_price))}</td>
                  {gstOn && <td className="r text-secondary">{rate > 0 ? `${rate}%` : "—"}</td>}
                  <td className="r">{formatCurrency(num(line.total))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="inv-totals">
          <div>
            <span className="text-secondary">Subtotal</span>
            <b className="v">{formatCurrency(num(invoice.subtotal) || num(invoice.total))}</b>
          </div>
          {num(invoice.discount) > 0 && (
            <div>
              <span className="text-secondary">Discount</span>
              <b className="v">− {formatCurrency(num(invoice.discount))}</b>
            </div>
          )}
          {groups.map((g) => (
            <div key={g.rate}>
              <span className="text-secondary">
                GST {g.rate}% (CGST {g.rate / 2}% + SGST {g.rate / 2}%)
              </span>
              <b className="v">{formatCurrency(g.amount)}</b>
            </div>
          ))}
          <div className="grand">
            <span>Total</span>
            <b className="v">{formatCurrency(num(invoice.total))}</b>
          </div>
          <div>
            <span className="text-secondary">Paid</span>
            <b className="v text-success">{formatCurrency(paid)}</b>
          </div>
          {due > 0 && (
            <div>
              <span className="text-secondary">Balance due</span>
              <b className="v text-error">{formatCurrency(due)}</b>
            </div>
          )}
        </div>

        {payments.length > 0 && (
          <div className="inv-pays">
            <div className="inv-pays-h">Payments</div>
            {payments.map((payment) => (
              <div key={payment.id} className="inv-pay">
                <span className="text-secondary">
                  {payment.created_at ? formatDayMonthYear(payment.created_at) : "—"}
                  {" · "}
                  {formatTime(payment.created_at || "").toLowerCase()}
                  {" · "}
                  {paymentMethodLabel(payment.payment_method)}
                  {payment.notes ? ` · ${payment.notes}` : ""}
                </span>
                <span className="inv-pay-r">
                  <b className="tabular-nums">{formatCurrency(num(payment.amount))}</b>
                  <button
                    type="button"
                    onClick={() => setReceipt(payment)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-secondary transition-colors hover:bg-hover hover:text-primary print:hidden"
                  >
                    <ReceiptText className="h-3.5 w-3.5" />
                    Receipt
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}

        {invoice.notes && (invoice.invoice_items || []).length > 0 && (
          <p className="mt-4 text-xs text-secondary">{invoice.notes}</p>
        )}

        <div className="inv-rule" />

        <div className="flex items-start justify-between gap-4">
          <p className="max-w-[52ch] text-xs leading-relaxed text-secondary">
            {profile?.invoice_footer || `Thank you for choosing ${clinicName}. Please retain this invoice for your records.`}
            {profile?.invoice_terms && (
              <>
                <br />
                <span className="text-[12px]">{profile.invoice_terms}</span>
              </>
            )}
          </p>
          {qr && (
            <div className="inv-paybox">
              <div className="inv-qr" dangerouslySetInnerHTML={{ __html: qr }} />
              <div className="text-center text-xs leading-snug">
                <b>Scan to pay{due > 0 ? ` ${formatCurrency(due)}` : ""}</b>
                <br />
                <span className="text-secondary">{profile?.upi_id}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Record payment ─────────────────────────────────── */}
      <Dialog
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Record payment"
        description={`${patientName} · ${invoice.invoice_number}`}
      >
        <DialogContent>
          <div className="space-y-4">
            <Input
              label="Amount"
              type="number"
              inputMode="decimal"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              hint={
                due > 0
                  ? `${formatCurrency(due)} is pending on this invoice`
                  : "This invoice is already settled"
              }
            />
            <Select
              label="Payment mode"
              options={PAYMENT_METHOD_OPTIONS}
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
            />
            <Input
              label="Reference"
              placeholder="UPI / card reference (optional)"
              value={payReference}
              onChange={(e) => setPayReference(e.target.value)}
            />
            <Input
              label="Note"
              placeholder="Optional"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
            />
          </div>
        </DialogContent>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPayOpen(false)}>
            Cancel
          </Button>
          <Button onClick={savePayment} loading={paySaving} disabled={paySaving}>
            Save payment
          </Button>
        </DialogFooter>
      </Dialog>

      {/* ── Payment link (UPI QR) ──────────────────────────── */}
      <Dialog
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        title="Payment link"
        description={`${invoice.invoice_number} · ${formatCurrency(due)} pending`}
      >
        <DialogContent>
          <div className="flex flex-col items-center gap-3 py-2">
            {qr ? (
              <div
                className="inv-qr-dialog h-[220px] w-[220px] rounded-xl border border-border bg-white p-2"
                dangerouslySetInnerHTML={{ __html: qr }}
              />
            ) : (
              <Loader2 className="h-6 w-6 animate-spin text-secondary" />
            )}
            <p className="text-center text-xs text-secondary">
              Any UPI app · amount pre-filled · {profile?.upi_id}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-medium text-white hover:bg-[#1ebe5b]"
                >
                  <MessageCircle className="h-4 w-4" />
                  Send on WhatsApp
                </a>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  navigator.clipboard?.writeText(upiLink).then(
                    () => toast.success("UPI link copied"),
                    () => toast.error("Could not copy")
                  );
                }}
              >
                Copy UPI link
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Receipt ────────────────────────────────────────── */}
      <Dialog
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title="Payment receipt"
        description={
          receipt
            ? `${receiptNo(receipt)} · ${formatCurrency(num(receipt.amount))} · ${paymentMethodLabel(
                receipt.payment_method
              )}`
            : undefined
        }
      >
        <DialogContent>
          {receipt && (
            <div ref={receiptRef} className="rcpt">
              <div className="rc-top">
                <div className="rc-biz">
                  {profile?.logo_url ? (
                    <img className="rc-logo" src={profile.logo_url} alt="" />
                  ) : null}
                  <div>
                    <b>{clinicName}</b>
                    <small>
                      {[addressLine, profile?.phone ? formatPhone(profile.phone) : "", profile?.gstin ? `GSTIN ${profile.gstin}` : ""]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </div>
                </div>
                <div className="rc-no">
                  <small>Payment receipt</small>
                  <b className="tabular-nums">{receiptNo(receipt)}</b>
                  <span>
                    {receipt.created_at ? formatDayMonthYear(receipt.created_at) : "—"},{" "}
                    {formatTime(receipt.created_at || "").toLowerCase()}
                  </span>
                </div>
              </div>

              <div className="rc-amt">
                <small>Received with thanks from</small>
                <b className="rc-who">
                  {patientName}
                  {patientPhone ? <span> · {formatPhone(patientPhone)}</span> : null}
                </b>
                <div className="rc-sum">
                  <span className="num">{formatCurrency(num(receipt.amount))}</span>
                  <em>{amountInWords(num(receipt.amount))}</em>
                </div>
              </div>

              <div className="rc-kv">
                <div>
                  <span>Payment mode</span>
                  <b>
                    {paymentMethodLabel(receipt.payment_method)}
                    {receipt.reference_number ? ` · ${receipt.reference_number}` : ""}
                  </b>
                </div>
                <div>
                  <span>Towards</span>
                  <b>{lines.map((l) => l.description).join(", ")}</b>
                </div>
                <div>
                  <span>Against invoice</span>
                  <b>
                    {invoice.invoice_number} ·{" "}
                    {formatDayMonthYear(invoice.date || invoice.created_at || new Date())}
                  </b>
                </div>
              </div>

              <div className="rc-tot">
                <div>
                  <small>Invoice total</small>
                  <b className="tabular-nums">{formatCurrency(num(invoice.total))}</b>
                </div>
                <div>
                  <small>Paid till this receipt</small>
                  <b className="tabular-nums">
                    {formatCurrency(
                      payments
                        .filter(
                          (p) =>
                            timeOf(p.created_at) <= timeOf(receipt.created_at)
                        )
                        .reduce((t, p) => t + num(p.amount), 0)
                    )}
                  </b>
                </div>
                <div className={due > 0 ? "due" : "ok"}>
                  <small>Balance</small>
                  <b className="tabular-nums">{due > 0 ? formatCurrency(due) : "Nil"}</b>
                </div>
              </div>

              <div className="rc-foot">
                <span>Computer-generated receipt, valid without a signature.</span>
                <span>For {clinicName}</span>
              </div>
            </div>
          )}
        </DialogContent>
        <DialogFooter>
          {receipt && waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-sm font-medium text-white hover:bg-[#1ebe5b]"
            >
              <MessageCircle className="h-4 w-4" />
              Send on WhatsApp
            </a>
          )}
          <Button
            onClick={() =>
              printNode(
                receiptRef.current,
                receipt ? `Receipt ${receiptNo(receipt)} ${patientName}` : "Receipt"
              )
            }
          >
            <Printer className="h-4 w-4" />
            Save as PDF
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
