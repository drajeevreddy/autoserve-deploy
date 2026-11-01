"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createInvoice, getInvoices } from "@/lib/queries";
import {
  avatarStyle,
  dueOf,
  formatDayMonthYear,
  initialsOf,
  linesOf,
  listBucket,
  num,
  patientNameOf,
  type InvoiceRecord,
} from "@/lib/billing";
import { downloadCSV, EXPORT_CONFIGS } from "@/lib/export-csv";
import { cn, formatCurrency, toLocalDate } from "@/lib/utils";
import { ChevronRight, Plus, Receipt, Search, Table2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

type Filter = "all" | "unpaid" | "partial" | "paid";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unpaid", label: "Unpaid" },
  { value: "partial", label: "Partly paid" },
  { value: "paid", label: "Paid" },
];

const createdTime = (inv: InvoiceRecord): number => {
  const value = inv.created_at || inv.date;
  return value ? toLocalDate(value).getTime() : 0;
};

export default function BillingPage() {
  const router = useRouter();
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  const [showNewInvoice, setShowNewInvoice] = useState(false);
  const [formPatientName, setFormPatientName] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formSaving, setFormSaving] = useState(false);

  const refreshInvoices = () =>
    getInvoices().then((data) => setInvoices((data || []) as InvoiceRecord[]));

  useEffect(() => {
    getInvoices()
      .then((data) => {
        setInvoices((data || []) as InvoiceRecord[]);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const counts = useMemo(() => {
    const c = { all: invoices.length, unpaid: 0, partial: 0, paid: 0 };
    for (const inv of invoices) c[listBucket(inv)] += 1;
    return c;
  }, [invoices]);

  const monthInvoiced = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    return invoices
      .filter((inv) => createdTime(inv) >= start)
      .reduce((t, inv) => t + (Number(inv.total) || 0), 0);
  }, [invoices]);

  const withBalance = counts.unpaid + counts.partial;

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices
      .filter((inv) => filter === "all" || listBucket(inv) === filter)
      .filter((inv) => {
        if (!q) return true;
        const name = patientNameOf(inv).toLowerCase();
        const number = (inv.invoice_number || "").toLowerCase();
        const items = linesOf(inv).map((l) => l.description).join(" ").toLowerCase();
        return name.includes(q) || number.includes(q) || items.includes(q);
      })
      .sort((a, b) => createdTime(b) - createdTime(a))
      .slice(0, 150);
  }, [invoices, filter, search]);

  const resetForm = () => {
    setFormPatientName("");
    setFormAmount("");
    setFormDescription("");
  };

  return (
    <div className="mx-auto max-w-[1180px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[34px] leading-none tracking-tight text-primary">Billing</h1>
          <p className="mt-1.5 text-sm text-secondary">
            {formatCurrency(monthInvoiced)} invoiced this month ·{" "}
            {withBalance === 1 ? "1 invoice" : `${withBalance} invoices`} with balance
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadCSV(EXPORT_CONFIGS.invoices(invoices, []))}
            disabled={invoices.length === 0}
          >
            <Table2 className="h-4 w-4" />
            Export CSV
          </Button>
          <Button size="sm" onClick={() => setShowNewInvoice(true)}>
            <Plus className="h-4 w-4" />
            New invoice
          </Button>
        </div>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-secondary" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search invoice number or patient"
          className="h-[46px] w-full rounded-[14px] border border-border bg-surface pl-10 pr-3 text-[15px] text-primary shadow-sm outline-none transition-colors placeholder:text-secondary/70 focus:border-primary/40 focus:ring-4 focus:ring-primary/5"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-0.5">
        {FILTERS.map((f) => {
          const active = filter === f.value;
          return (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors",
                active
                  ? "bg-primary text-white"
                  : "border border-border bg-surface text-secondary hover:bg-hover hover:text-primary"
              )}
            >
              {f.label}
              <span className={cn("tabular-nums", active ? "text-white/70" : "text-secondary/70")}>
                {counts[f.value]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        {loading ? (
          <div className="space-y-4 p-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="h-10 w-10 animate-pulse rounded-xl bg-hover" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-48 animate-pulse rounded bg-hover" />
                  <div className="h-3 w-64 animate-pulse rounded bg-hover" />
                </div>
                <div className="h-4 w-16 animate-pulse rounded bg-hover" />
              </div>
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <Receipt className="mb-4 h-12 w-12 text-secondary/40" />
            <h3 className="text-sm font-medium text-primary">No invoices here</h3>
            <p className="mt-1 text-xs text-secondary">
              {filter === "all" ? "Create your first invoice." : "Nothing in this filter."}
            </p>
            {filter === "all" && (
              <Button size="sm" className="mt-4" onClick={() => setShowNewInvoice(true)}>
                <Plus className="h-4 w-4" />
                New invoice
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visible.map((inv) => {
              const name = patientNameOf(inv);
              const lines = linesOf(inv);
              const summary = lines.map((l) => l.description).join(", ");
              const total = num(inv.total);
              const due = dueOf(inv);

              return (
                <li key={inv.id}>
                  <Link
                    href={`/billing/${inv.id}`}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-hover/60"
                  >
                    <span
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[13px] font-semibold text-white"
                      style={avatarStyle(name)}
                      aria-hidden="true"
                    >
                      {initialsOf(name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold text-primary">
                        {name}
                        <span className="font-medium text-secondary"> · {inv.invoice_number}</span>
                      </div>
                      <div className="truncate text-xs text-secondary">
                        {inv.created_at || inv.date
                          ? formatDayMonthYear(inv.created_at || inv.date || "")
                          : ""}
                        {summary ? ` · ${summary}` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[14.5px] font-semibold tabular-nums text-primary">
                        {formatCurrency(total)}
                      </div>
                      <div
                        className={cn("text-xs font-medium", due > 0 ? "text-error" : "text-success")}
                      >
                        {due > 0 ? `${formatCurrency(due)} due` : "Paid"}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-secondary/50" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Dialog
        open={showNewInvoice}
        onClose={() => setShowNewInvoice(false)}
        title="New invoice"
        description="Create an invoice for a patient"
      >
        <DialogContent>
          <div className="space-y-4">
            <Input
              label="Patient Name"
              placeholder="Enter patient name"
              value={formPatientName}
              onChange={(e) => setFormPatientName(e.target.value)}
            />
            <Input
              label="Amount"
              type="number"
              placeholder="Enter amount"
              value={formAmount}
              onChange={(e) => setFormAmount(e.target.value)}
            />
            <Input
              label="Description"
              placeholder="Enter description"
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
            />
          </div>
        </DialogContent>
        <DialogFooter>
          <Button variant="outline" onClick={() => setShowNewInvoice(false)}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              if (!formPatientName.trim()) {
                toast.error("Enter a patient name");
                return;
              }
              if (!formAmount || Number.isNaN(Number(formAmount))) {
                toast.error("Enter a valid amount");
                return;
              }
              setFormSaving(true);
              try {
                const created = await createInvoice({
                  patient_name: formPatientName,
                  amount: Number(formAmount),
                  description: formDescription,
                });
                toast.success("Invoice created");
                setShowNewInvoice(false);
                resetForm();
                await refreshInvoices();
                if (created?.id) router.push(`/billing/${created.id}`);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Failed to create invoice");
              } finally {
                setFormSaving(false);
              }
            }}
            disabled={formSaving}
            loading={formSaving}
          >
            Create invoice
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
