"use server";

import { createClient, createAdminClient } from "@/lib/supabase/server";
import { requireStaff, requireClinicAdmin, requireCaller } from "@/lib/auth";
import { runScheduledReminders } from "@/lib/reminders";
import { sendEmail } from "@/lib/email";

// ─── Helper ─────────────────────────────────────────────────
async function safeQuery<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    console.error("DB query error:", e);
    return fallback;
  }
}

// Session-scoped Supabase client. Every query made through it is filtered by
// RLS (migration 00016), which enforces clinic isolation at the database level.
async function getDb() {
  return createClient();
}

async function logActivity(action: string, userId?: string) {
  try {
    let actor = userId;
    if (!actor) {
      try {
        const supabase = await createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        actor = user?.id;
      } catch {
        actor = undefined;
      }
    }
    // activity_logs has no user_name column and requires resource_type.
    await (await getDb()).from("activity_logs").insert([{
      action,
      user_id: actor || null,
      resource_type: "activity",
      created_at: new Date().toISOString(),
    }]);
  } catch {}
}

// ─── Helpers ───────────────────────────────────────────────
// Write helper: PROPAGATES errors so the UI can surface a real failure.
// (safeQuery swallows errors and returns a fallback, which made writes like
// createAppointment appear to succeed when the row was never inserted.)
async function writeQuery<T>(fn: () => Promise<T>, _fallback?: T | null): Promise<T> {
  return await fn();
}

// Local-time date key ("YYYY-MM-DD"). Using toISOString() here is a UTC
// serialization and can shift "today" by one day in timezones ahead of UTC
// (e.g. India), making dashboards report the wrong date.
function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// PostgREST filter operands are interpolated into a query string, so strip the
// characters that could restructure the filter (`,`, `(`, `)`, `.`, `%`, `\`, `*`).
function sanitizeFilterValue(value: string): string {
  return value.replace(/[,().%\\*]/g, " ").trim();
}

// Normalize the appointment type the UI sends (e.g. "Consultation",
// "Follow-up", "Review", "New Patient") to the constrained values used by the
// appointments.type CHECK constraint / analytics queries.
function normalizeAppointmentType(t: string | undefined | null): string {
  const v = (t || "").trim().toLowerCase();
  const map: Record<string, string> = {
    consultation: "consultation",
    "follow-up": "follow_up",
    followup: "follow_up",
    "follow up": "follow_up",
    follow: "follow_up",
    review: "review",
    "new patient": "consultation",
    emergency: "emergency",
    procedure: "procedure",
  };
  return map[v] || "consultation";
}

// Derive a 30 minute end_time from a "HH:MM" appointment_time.
function deriveEndTime(appointmentTime?: string | null): string {
  const start = (appointmentTime || "09:00").slice(0, 5);
  const [h, m] = start.split(":").map(Number);
  const total = h * 60 + m + 30;
  const nh = Math.floor(total / 60) % 24;
  const nm = total % 60;
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
}

// ─── Patients ───────────────────────────────────────────────
export async function getProfileByUserId(userId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb()).from("profiles").select("full_name, role").eq("id", userId).single();
    if (error) return null;
    return data;
  }, null);
}

export async function getPatients() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patients")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);
}

export async function getPatientById(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patients")
      .select("*")
      .eq("id", id)
      .single();
    if (error) throw error;
    return data;
  }, null);
}

export async function createPatient(formData: Record<string, any>) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patients")
      .insert([formData])
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Created patient: ${formData.first_name || ""} ${formData.last_name || ""}`);
    return data;
  }, null);
}

export async function updatePatient(id: string, formData: Record<string, any>) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patients")
      .update(formData)
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Updated patient: ${formData.first_name || id}`);
    return data;
  }, null);
}

// ─── Appointments ───────────────────────────────────────────
export async function getAppointments(date?: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    let query = (await getDb())
      .from("appointments")
      .select("*, patients(first_name, last_name)")
      .order("appointment_date", { ascending: true });
    if (date) query = query.eq("appointment_date", date);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }, []);
}

export async function getAppointmentsByMonth(year: number, month: number) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    // Build the last day of the month in LOCAL time — toISOString() here would
    // shift the last day back by one for timezones ahead of UTC (e.g. India).
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
    const { data, error } = await (await getDb())
      .from("appointments")
      .select("appointment_date, status")
      .gte("appointment_date", startDate)
      .lte("appointment_date", endDate);
    if (error) throw error;
    return data || [];
  }, []);
}

export async function createAppointment(formData: {
  patient_name: string;
  appointment_date: string;
  appointment_time: string;
  doctor_name: string;
  type: string;
  patient_id?: string | null;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const appointment_time = formData.appointment_time || "09:00";

    // Prefer an explicit patient id chosen by the user. The name lookup below is
    // only a fallback for callers that have nothing better: matching on
    // ilike(first_name)/ilike(last_name) links an arbitrary patient when two
    // share a name.
    let patientId = formData.patient_id ?? null;
    if (!patientId) {
      const nameParts = formData.patient_name.trim().split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || firstName;
      const { data: patient } = await (await getDb())
        .from("patients")
        .select("id")
        .or(`first_name.ilike.${sanitizeFilterValue(firstName)},last_name.ilike.${sanitizeFilterValue(lastName)}`)
        .limit(1)
        .maybeSingle();
      patientId = patient?.id ?? null;
    }

    const { data, error } = await (await getDb()).from("appointments").insert([
      {
        patient_name: formData.patient_name,
        patient_id: patientId,
        appointment_date: formData.appointment_date,
        appointment_time,
        start_time: appointment_time,
        end_time: deriveEndTime(appointment_time),
        doctor_name: formData.doctor_name,
        type: normalizeAppointmentType(formData.type),
        title: `Appointment - ${formData.patient_name}`,
        status: "scheduled",
      },
    ]).select().single();
    if (error) throw new Error(error.message);
    await logActivity(`Scheduled appointment for ${formData.patient_name} with ${formData.doctor_name}`);
    return data;
  }, null);
}

export async function getAppointmentStats() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    const today = localDateKey();
    const [total, todayCount, cancelled, rescheduled, completed] = await Promise.all([
      db.from("appointments").select("id", { count: "exact", head: true }),
      db.from("appointments").select("id", { count: "exact", head: true }).eq("appointment_date", today),
      db.from("appointments").select("id", { count: "exact", head: true }).eq("status", "cancelled"),
      db.from("appointments").select("id", { count: "exact", head: true }).eq("status", "rescheduled"),
      db.from("appointments").select("id", { count: "exact", head: true }).eq("status", "completed"),
    ]);
    return {
      total: total.count ?? 0,
      today: todayCount.count ?? 0,
      cancelled: cancelled.count ?? 0,
      rescheduled: rescheduled.count ?? 0,
      completed: completed.count ?? 0,
    };
  }, { total: 0, today: 0, cancelled: 0, rescheduled: 0, completed: 0 });
}

export async function cancelAppointment(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data: apt } = await (await getDb()).from("appointments").select("patient_name").eq("id", id).single();
    const { error } = await (await getDb())
      .from("appointments")
      .update({ status: "cancelled" })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await logActivity(`Cancelled appointment for ${apt?.patient_name || id}`);
    return true;
  }, false);
}

export async function rescheduleAppointment(id: string, appointment_date: string, appointment_time: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data: apt } = await (await getDb()).from("appointments").select("patient_name").eq("id", id).single();
    const { error } = await (await getDb())
      .from("appointments")
      .update({
        appointment_date,
        appointment_time,
        start_time: appointment_time || "09:00",
        end_time: deriveEndTime(appointment_time),
        status: "rescheduled",
      })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await logActivity(`Rescheduled appointment for ${apt?.patient_name || id}`);
    return true;
  }, false);
}

// ─── Doctors ────────────────────────────────────────────────
export async function getDoctors() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("doctors")
      .select("*")
      .order("name", { ascending: true });
    if (error) throw error;
    return data || [];
  }, []);
}

export async function addDoctor(name: string, specialization: string) {
  // Authorization gate (see @/lib/auth).
  await requireClinicAdmin();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("doctors")
      .insert([{ name, specialization, status: "active" }])
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Added doctor: ${name}`);
    return data;
  }, null);
}

export async function removeDoctor(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireClinicAdmin();
  return writeQuery(async () => {
    const { error } = await (await getDb())
      .from("doctors")
      .update({ status: "inactive" })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return true;
  }, false);
}

// ─── Lab Tests (Catalog) ───────────────────────────────────
export async function getLabTests() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("lab_tests")
      .select("*")
      .eq("is_active", true)
      .order("name", { ascending: true });
    if (error) throw error;
    return data || [];
  }, []);
}

export async function addLabTest(formData: {
  name: string;
  category?: string;
  sample_type?: string;
  price?: number;
  instructions?: string;
}) {
  // Authorization gate (see @/lib/auth).
  await requireClinicAdmin();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("lab_tests")
      .insert([{ ...formData, is_active: true }])
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Added lab test: ${formData.name}`);
    return data;
  }, null);
}

export async function removeLabTest(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireClinicAdmin();
  return writeQuery(async () => {
    const { error } = await (await getDb())
      .from("lab_tests")
      .update({ is_active: false })
      .eq("id", id);
    if (error) throw new Error(error.message);
    return true;
  }, false);
}

export async function updateLabOrderResult(id: string, resultData: {
  result: string;
  ref_range?: string;
  unit?: string;
  is_abnormal?: boolean;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("lab_orders")
      .update({
        result: resultData.result,
        ref_range: resultData.ref_range || null,
        unit: resultData.unit || null,
        is_abnormal: resultData.is_abnormal || false,
        status: "completed",
      })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Recorded lab result`);
    return data;
  }, null);
}

// ─── Lab Orders ─────────────────────────────────────────────
export async function getLabOrders() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("lab_orders")
      .select("*, patients(first_name, last_name)")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);
}

export async function createLabOrder(formData: {
  patient_name: string;
  test_name: string;
  priority: string;
  doctor_name?: string;
  /** Preferred over the name lookup when the caller already knows the patient. */
  patient_id?: string;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    // Prefer an explicit patient_id (the consultation workspace has one); fall
    // back to the legacy name lookup for older call sites.
    let resolvedPatientId = formData.patient_id || null;
    if (!resolvedPatientId) {
      const nameParts = formData.patient_name.trim().split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || firstName;
      const { data: patient } = await (await getDb())
        .from("patients")
        .select("id")
        .or(`first_name.ilike.${sanitizeFilterValue(firstName)},last_name.ilike.${sanitizeFilterValue(lastName)}`)
        .limit(1)
        .maybeSingle();
      resolvedPatientId = patient?.id || null;
    }

    const { data, error } = await (await getDb()).from("lab_orders").insert([
      {
        patient_name: formData.patient_name,
        patient_id: resolvedPatientId,
        test_name: formData.test_name,
        priority: formData.priority,
        doctor_name: formData.doctor_name || null,
        status: "ordered",
      },
    ]).select().single();
    if (error) throw new Error(error.message);
    await logActivity(`Created lab order: ${formData.test_name} for ${formData.patient_name}`);
    return data;
  }, null);
}

// ─── Prescriptions ──────────────────────────────────────────
export async function getPrescriptions() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("prescriptions")
      .select("*, patients(first_name, last_name, date_of_birth, gender), prescription_items(*)")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);
}

export async function createPrescription(formData: {
  patient_name: string;
  diagnosis?: string;
  medicines: { name: string; dosage: string; frequency: string; duration: string; instructions: string }[];
  /** Preferred over the name lookup when the caller already knows the patient. */
  patient_id?: string;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();

    // Prefer an explicit patient_id (the consultation workspace has one); fall
    // back to the legacy name lookup for older call sites.
    let resolvedPatientId = formData.patient_id || null;
    if (!resolvedPatientId) {
      const nameParts = formData.patient_name.trim().split(" ");
      const firstName = nameParts[0] || "";
      const lastName = nameParts.slice(1).join(" ") || firstName;
      const { data: patient } = await db
        .from("patients")
        .select("id")
        .or(`first_name.ilike.${sanitizeFilterValue(firstName)},last_name.ilike.${sanitizeFilterValue(lastName)}`)
        .limit(1)
        .maybeSingle();
      resolvedPatientId = patient?.id || null;
    }

    const { data: prescription, error: headerError } = await db.from("prescriptions").insert([
      {
        patient_name: formData.patient_name,
        patient_id: resolvedPatientId,
        diagnosis: formData.diagnosis || "",
        is_active: true,
      },
    ]).select().single();
    if (headerError) throw new Error(headerError.message);
    await logActivity(`Created prescription for ${formData.patient_name} with ${formData.medicines.length} medicines`);

    // Insert prescription items (medicines)
    if (prescription && formData.medicines.length > 0) {
      const items = formData.medicines
        .filter((m) => m.name.trim())
        .map((m) => ({
          prescription_id: prescription.id,
          medicine_name: m.name,
          dosage: m.dosage,
          frequency: m.frequency,
          duration: m.duration,
          instructions: m.instructions,
        }));
      if (items.length > 0) {
        const { error: itemsError } = await db.from("prescription_items").insert(items);
        if (itemsError) throw new Error(itemsError.message);
      }
    }

    return prescription;
  }, null);
}

// ─── Invoices ───────────────────────────────────────────────
// One embed per invoice is enough for both the list (line summary, paid vs due)
// and the bill screen, so the same shape is reused for both.
const INVOICE_SELECT =
  "*, patients(first_name, last_name, phone, email), invoice_items(*), payments(*), profiles(full_name)";

export async function getInvoices() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("invoices")
      .select(INVOICE_SELECT)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);
}

export async function getInvoiceDetail(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("invoices")
      .select(INVOICE_SELECT)
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }, null);
}

// The letterhead printed on a bill. Staff can read clinic_settings (RLS grants
// SELECT to every signed-in user), so this does not need the admin gate that
// updateClinicSettings has.
export async function getBillingProfile() {
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("clinic_settings")
      .select("*")
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data;
  }, null);
}

/**
 * Record a payment against an invoice and re-derive its status.
 * A part payment leaves the invoice "pending" with a balance; only a payment
 * that clears the total marks it "paid". `paid_at` is set exactly once.
 */
export async function recordInvoicePayment(formData: {
  invoiceId: string;
  amount: number;
  paymentMethod?: string;
  referenceNumber?: string;
  notes?: string;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();
    const { data: invoice, error: invoiceError } = await db
      .from("invoices")
      .select("id, invoice_number, patient_name, total, paid_at")
      .eq("id", formData.invoiceId)
      .single();
    if (invoiceError) throw new Error(invoiceError.message);

    const amount = Math.round(Number(formData.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Enter an amount greater than zero");
    }

    const { data: existing } = await db
      .from("payments")
      .select("amount")
      .eq("invoice_id", formData.invoiceId);
    const alreadyPaid = (existing || []).reduce((t, p) => t + (Number(p.amount) || 0), 0);
    const total = Number(invoice.total) || 0;
    if (amount > Math.max(0, total - alreadyPaid) + 0.01) {
      throw new Error("Payment is more than the balance on this invoice");
    }

    const { error: paymentError } = await db.from("payments").insert([
      {
        invoice_id: formData.invoiceId,
        amount,
        payment_method: formData.paymentMethod || "cash",
        reference_number: formData.referenceNumber || null,
        notes: formData.notes || null,
      },
    ]);
    if (paymentError) throw new Error(paymentError.message);

    const paid = Math.round((alreadyPaid + amount) * 100) / 100;
    const cleared = total > 0 && paid >= total - 0.5;
    const { error: updateError } = await db
      .from("invoices")
      .update({
        status: cleared ? "paid" : "pending",
        status_text: cleared ? "paid" : "pending",
        payment_method: formData.paymentMethod || "cash",
        paid_at: cleared ? invoice.paid_at || new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", formData.invoiceId);
    if (updateError) throw new Error(updateError.message);

    await logActivity(
      `Recorded payment: ₹${amount} for invoice ${invoice.invoice_number || formData.invoiceId}`
    );
    return { paid, due: Math.max(0, Math.round((total - paid) * 100) / 100), cleared };
  }, null);
}

export async function createInvoice(formData: {
  patient_name: string;
  amount: number;
  description?: string;
  patient_id?: string | null;
  items?: { description: string; quantity: number; unit_price: number; gst_rate?: number }[];
  discount?: number;
  gstEnabled?: boolean;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();
    const now = new Date();
    // Sequential per month: INV-YYMM-0001, INV-YYMM-0002 … A random suffix
    // collided on busy days and made the numbering look arbitrary on a bill.
    const prefix = `INV-${now.getFullYear().toString().slice(-2)}${String(now.getMonth() + 1).padStart(2, "0")}-`;
    const { data: last } = await db
      .from("invoices")
      .select("invoice_number")
      .like("invoice_number", `${prefix}%`)
      .order("invoice_number", { ascending: false })
      .limit(1);
    const lastSeq = Number(String(last?.[0]?.invoice_number || "").slice(prefix.length)) || 0;
    const invNum = `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;

    const lines = (formData.items || []).filter((l) => l.description?.trim());
    const discount = Math.max(0, Number(formData.discount) || 0);
    const gstEnabled = formData.gstEnabled !== false;

    const subtotal = lines.length
      ? Math.round(lines.reduce((t, l) => t + Number(l.unit_price) * Number(l.quantity), 0) * 100) / 100
      : Math.round((Number(formData.amount) || 0) * 100) / 100;
    const taxable = Math.max(0, subtotal - discount);
    const factor = subtotal > 0 ? taxable / subtotal : 1;
    const taxAmount = gstEnabled
      ? Math.round(
          lines.reduce(
            (t, l) => t + Number(l.unit_price) * Number(l.quantity) * factor * ((Number(l.gst_rate) || 0) / 100),
            0
          ) * 100
        ) / 100
      : 0;
    const total = Math.round((taxable + taxAmount) * 100) / 100;

    const { data, error } = await db.from("invoices").insert([
      {
        invoice_number: invNum,
        patient_id: formData.patient_id || null,
        patient_name: formData.patient_name,
        subtotal,
        discount,
        tax_percentage: gstEnabled ? Number(lines[0]?.gst_rate) || 0 : 0,
        tax_amount: taxAmount,
        total,
        notes: formData.description || "",
        status: "pending",
        status_text: "pending",
        gst_enabled: gstEnabled,
        date: localDateKey(),
      },
    ]).select().single();
    if (error) throw new Error(error.message);

    if (lines.length && data?.id) {
      const { error: itemsError } = await db.from("invoice_items").insert(
        lines.map((l) => ({
          invoice_id: data.id,
          description: l.description.trim(),
          quantity: Number(l.quantity) || 1,
          unit_price: Number(l.unit_price) || 0,
          total: Math.round(Number(l.unit_price) * Number(l.quantity) * 100) / 100,
          gst_rate: gstEnabled ? Number(l.gst_rate) || 0 : 0,
        }))
      );
      if (itemsError) throw new Error(itemsError.message);
    }

    await logActivity(`Created invoice: ₹${total} for ${formData.patient_name}`);
    return data;
  }, null);
}

// ─── Dashboard ──────────────────────────────────────────────
export async function getDashboardMetrics() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    const today = localDateKey();

    const [apptsToday, totalPatients, paidInvoices, followUpsDue] =
      await Promise.all([
        db.from("appointments").select("id", { count: "exact", head: true }).eq("appointment_date", today),
        db.from("patients").select("id", { count: "exact", head: true }),
        db.from("invoices").select("total, status_text, date"),
        db.from("appointments").select("id", { count: "exact", head: true }).eq("status", "scheduled"),
      ]);

    const revenueTotal = (paidInvoices.data || [])
      .filter((inv: any) => (inv.date || inv.created_at?.slice?.(0, 10)) === today && inv.status_text === "paid")
      .reduce((sum: number, inv: any) => sum + (Number(inv.total) || 0), 0);

    return {
      appointmentsToday: apptsToday.count ?? 0,
      totalPatients: totalPatients.count ?? 0,
      revenueToday: revenueTotal,
      followUpsDue: followUpsDue.count ?? 0,
    };
  }, { appointmentsToday: 0, totalPatients: 0, revenueToday: 0, followUpsDue: 0 });
}

// ─── Check In / Queue ──────────────────────────────────────
export async function checkInPatient(patientName: string, doctorName: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();

    // Look up patient ID from name
    const nameParts = patientName.trim().split(/\s+/);
    const firstName = nameParts[0] || "";
    const lastName = nameParts.slice(1).join(" ") || "";

    let patientId: string | null = null;
    let isWalkIn = false;

    if (firstName) {
      const safeFirst = sanitizeFilterValue(firstName);
      const safeLast = sanitizeFilterValue(lastName);
      const nameQuery = safeLast
        ? `and(first_name.ilike.${safeFirst},last_name.ilike.${safeLast})`
        : `first_name.ilike.${safeFirst}`;
      const { data: patient } = await db
        .from("patients")
        .select("id")
        .or(nameQuery)
        .limit(1)
        .maybeSingle();
      patientId = patient?.id || null;
    }

    // Walk-in: no existing patient record -> auto-register
    if (!patientId) {
      const { data: newPatient, error: patientError } = await db
        .from("patients")
        .insert([{
          first_name: firstName || patientName.trim(),
          last_name: lastName || "",
          is_walk_in: true,
        }])
        .select("id")
        .single();
      if (patientError) throw new Error(patientError.message);
      patientId = newPatient.id;
      isWalkIn = true;
    }

    // Allocate today's next token. Two receptionists checking in at once used to
    // compute the same max+1 and create duplicate tokens; the unique index on
    // (clinic_id, queue_date, token_number) now rejects the loser with 23505, so
    // retry with a freshly read max.
    const today = localDateKey();

    // Link the queue row to today's appointment for this patient. Without it the
    // queue entry and the schedule entry were two unrelated rows that only shared
    // a name string, so "in consultation" never followed the appointment.
    // A patient can hold several appointments in a day, so pick the one the
    // kiosk actually checked them in for: same doctor first, then the one still
    // waiting (scheduled) over one already marked checked_in, then earliest.
    const { data: todaysAppts } = await db
      .from("appointments")
      .select("id, doctor_name, status, appointment_time")
      .eq("appointment_date", today)
      .eq("patient_id", patientId)
      .in("status", ["scheduled", "checked_in"])
      .order("appointment_time", { ascending: true });

    const scheduledAppt = (todaysAppts || []).slice().sort((a: any, b: any) => {
      const doctorMatch = (x: any) => (x.doctor_name === doctorName ? 0 : 1);
      const waiting = (x: any) => (x.status === "scheduled" ? 0 : 1);
      return doctorMatch(a) - doctorMatch(b) || waiting(a) - waiting(b);
    })[0];

    let data: any = null;
    let lastError: any = null;
    for (let attempt = 0; attempt < 5 && !data; attempt++) {
      const { data: maxRow } = await db
        .from("queue")
        .select("token_number")
        .eq("queue_date", today)
        .order("token_number", { ascending: false })
        .limit(1);
      const tokenNumber = (maxRow?.[0]?.token_number || 0) + 1;

      const res = await db.from("queue").insert([
        {
          patient_name: patientName,
          patient_id: patientId,
          appointment_id: scheduledAppt?.id ?? null,
          doctor_name: doctorName,
          token: String(tokenNumber),
          token_number: tokenNumber,
          status: "checked_in",
          priority: "normal",
          is_walk_in: isWalkIn,
        },
      ]).select().single();

      if (!res.error) {
        data = res.data;
        break;
      }
      lastError = res.error;
      if (res.error.code !== "23505") throw new Error(res.error.message);
    }
    if (!data) throw new Error(lastError?.message || "Could not allocate a queue token");

    // Keep the matching appointment on today's schedule in sync. Update by id
    // when one was linked; the name-based fallback stays for check-ins that
    // arrive before an appointment row exists.
    if (scheduledAppt?.id) {
      await db.from("appointments").update({ status: "checked_in" }).eq("id", scheduledAppt.id);
    } else {
      await db
        .from("appointments")
        .update({ status: "checked_in" })
        .eq("patient_name", patientName)
        .eq("appointment_date", localDateKey())
        .eq("status", "scheduled");
    }

    await logActivity(`Checked in patient: ${patientName} (Token #${data?.token_number})`);
    return data;
  }, null);
}

// ─── Queue ──────────────────────────────────────────────────
export async function getQueue() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("queue")
      .select("*, patients(first_name, last_name)")
      .order("token_number", { ascending: true })
      .in("status", ["waiting", "in_consultation", "checked_in"]);
    if (error) throw error;
    return data || [];
  }, []);
}

// ─── Activity ───────────────────────────────────────────────
export async function getRecentActivity() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) throw error;
    return data || [];
  }, []);
}

// ─── Consultation History ───────────────────────────────────
export async function getAllConsultationHistory() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("soap_notes")
      .select("*, patients(first_name, last_name)")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return data || [];
  }, []);
}

// ─── Appointment Reminders ──────────────────────────────────
export async function sendAppointmentReminder(appointmentId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data: apt } = await (await getDb())
      .from("appointments")
      .select("patient_name, appointment_date, appointment_time, doctor_name, patient_id, patients(email, first_name)")
      .eq("id", appointmentId)
      .single();
    if (!apt) throw new Error("Appointment not found");

    const patient = apt.patients as
      | { email?: string | null; first_name?: string | null }
      | null
      | undefined;
    const patientEmail = patient?.email || undefined;
    const base = {
      patientName: apt.patient_name,
      date: apt.appointment_date,
      time: apt.appointment_time,
    };
    const where = `${apt.patient_name} for ${apt.appointment_date} at ${apt.appointment_time?.slice(0, 5)} with ${apt.doctor_name}`;

    // No address on file -> cannot deliver. Report honestly.
    if (!patientEmail) {
      await logActivity(`Reminder NOT SENT to ${where} — no patient email on file`);
      return { success: false, delivered: false, reason: "no_email", ...base };
    }

    const delivery = await sendEmail({
      to: patientEmail,
      subject: `Appointment reminder — ${apt.appointment_date}`,
      text: `Hi ${patient?.first_name || apt.patient_name || "there"},\n\nThis is a reminder of your appointment on ${apt.appointment_date} at ${apt.appointment_time?.slice(0, 5) || ""} with ${apt.doctor_name || "your doctor"}.\n\nSee you soon.`,
    });

    if (!delivery.ok) {
      const why = delivery.reason === "not_configured" ? "email not configured" : delivery.reason;
      await logActivity(
        `Reminder NOT SENT to ${where} — ${why}${delivery.detail ? `: ${delivery.detail}` : ""}`
      );
      return {
        success: false,
        delivered: false,
        reason: delivery.reason,
        detail: delivery.detail,
        ...base,
      };
    }

    await logActivity(`Reminder sent to ${where}`);
    return { success: true, delivered: true, ...base };
  }, null);
}

export async function getReminderHistory() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("activity_logs")
      .select("*")
      .ilike("action", "Reminder sent%")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return data || [];
  }, []);
}

// ─── SOAP Notes / Vitals ────────────────────────────────────
export async function saveSOAPNotes(formData: {
  patient_id: string;
  subjective?: string;
  objective?: string;
  assessment?: string;
  plan?: string;
  vitals?: Record<string, any>;
  status?: "draft" | "completed";
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();
    const today = localDateKey();
    const status = formData.status ?? "draft";
    const payload = { ...formData, diagnosis: formData.assessment, status };

    // One open consultation per patient. Every save used to INSERT a new row, so
    // pressing Save Draft twice left two identical drafts, and Save Draft
    // followed by Complete left a stale draft next to the completed note. Update
    // the patient's open draft when one exists (promoting it on Complete),
    // otherwise insert.
    const { data: openDraft } = await db
      .from("soap_notes")
      .select("id")
      .eq("patient_id", formData.patient_id)
      .eq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let data: any = null;
    if (openDraft?.id) {
      const { data: updated, error } = await db
        .from("soap_notes")
        .update(payload)
        .eq("id", openDraft.id)
        .select()
        .single();
      if (error) throw new Error(error.message);
      data = updated;
    } else {
      const { data: inserted, error } = await db
        .from("soap_notes")
        .insert([payload])
        .select()
        .single();
      if (error) {
        // soap_notes_one_open_draft_per_patient (migration 00023): another save
        // created the draft between our select and this insert. Fold into it
        // instead of failing the save.
        if (error.code === "23505") {
          const { data: raced } = await db
            .from("soap_notes")
            .select("id")
            .eq("patient_id", formData.patient_id)
            .eq("status", "draft")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (raced?.id) {
            const { data: folded, error: foldError } = await db
              .from("soap_notes")
              .update(payload)
              .eq("id", raced.id)
              .select()
              .single();
            if (foldError) throw new Error(foldError.message);
            data = folded;
          } else {
            throw new Error(error.message);
          }
        } else {
          throw new Error(error.message);
        }
      } else {
        data = inserted;
      }
    }

    // Update the patient's diagnosis and last_visit
    if (formData.assessment) {
      await db.from("patients").update({
        diagnosis: formData.assessment,
        last_visit: today,
      }).eq("id", formData.patient_id);
    } else {
      await db.from("patients").update({ last_visit: today }).eq("id", formData.patient_id);
    }

    return data;
  }, null);
}

export async function getConsultationHistory(patientId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("soap_notes")
      .select("*")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);
}

// ─── Patient Documents ─────────────────────────────────────
export async function getPatientDocuments(patientId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patient_documents")
      .select("*")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);
}

// ─── Patient Allergies ─────────────────────────────────────
export async function getPatientAllergies(patientId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patient_allergies")
      .select("*")
      .eq("patient_id", patientId);
    if (error) throw error;
    return data || [];
  }, []);
}

export async function addPatientAllergy(formData: {
  patient_id: string;
  allergen: string;
  severity?: "mild" | "moderate" | "severe";
  reaction?: string;
  notes?: string;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patient_allergies")
      .insert([
        {
          patient_id: formData.patient_id,
          allergen: formData.allergen,
          severity: formData.severity || "mild",
          reaction: formData.reaction || null,
          notes: formData.notes || null,
        },
      ])
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Recorded allergy for patient ${formData.patient_id}: ${formData.allergen}`);
    return data;
  }, null);
}

export async function deletePatientAllergy(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { error } = await (await getDb())
      .from("patient_allergies")
      .delete()
      .eq("id", id);
    if (error) throw new Error(error.message);
    return true;
  }, false);
}

// ─── Notifications ────────────────────────────────────────
export async function getNotifications() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    const today = localDateKey();

    const [upcomingAppts, pendingLabs, allMeds] = await Promise.all([
      db.from("appointments").select("id, patient_name, appointment_time, doctor_name").eq("appointment_date", today).eq("status", "scheduled"),
      db.from("lab_orders").select("id, patient_name, test_name, created_at").in("status", ["ordered", "sample_collected", "in_progress"]),
      db.from("medicines").select("id, name, stock_quantity, reorder_level").eq("is_active", true),
    ]);

    const lowStock = (allMeds.data || []).filter((m: any) => m.stock_quantity <= m.reorder_level);

    return {
      appointmentsToday: (upcomingAppts.data || []).length,
      pendingLabs: (pendingLabs.data || []).length,
      lowStockItems: lowStock.length,
      appointments: (upcomingAppts.data || []).slice(0, 5),
      labOrders: (pendingLabs.data || []).slice(0, 5),
      lowStockMeds: lowStock.slice(0, 5),
    };
  }, { appointmentsToday: 0, pendingLabs: 0, lowStockItems: 0, appointments: [], labOrders: [], lowStockMeds: [] });
}

// ─── Medicines / Pharmacy ───────────────────────────────────
export async function getMedicines() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("medicines")
      .select("*")
      .order("name", { ascending: true });
    if (error) throw error;
    return data || [];
  }, []);
}

export async function addMedicine(formData: {
  name: string;
  generic_name?: string;
  brand?: string;
  category?: string;
  /** Required by the table (migration 00022); defaults keep older callers working. */
  dosage_form?: string;
  strength?: string;
  manufacturer?: string;
  unit?: string;
  stock_quantity?: number;
  reorder_level?: number;
  unit_price?: number;
  selling_price?: number;
  requires_prescription?: boolean;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("medicines")
      .insert([{ dosage_form: "tablet", strength: "-", ...formData, is_active: true }])
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Added medicine: ${formData.name}`);
    return data;
  }, null);
}

export async function updateMedicine(id: string, formData: Record<string, any>) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("medicines")
      .update(formData)
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Updated medicine: ${formData.name || id}`);
    return data;
  }, null);
}

export async function deleteMedicine(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { error } = await (await getDb())
      .from("medicines")
      .update({ is_active: false })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await logActivity(`Removed medicine`);
    return true;
  }, false);
}

// ─── Stock Movements ──────────────────────────────────────
export async function adjustStock(medicineId: string, change: number, reason: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();
    // Get current stock
    const { data: med } = await db.from("medicines").select("id, name, stock_quantity").eq("id", medicineId).single();
    if (!med) throw new Error("Medicine not found");
    const newQty = Math.max(0, (med.stock_quantity || 0) + change);
    await db.from("medicines").update({ stock_quantity: newQty }).eq("id", medicineId);
    await logActivity(`Stock adjusted for ${med.name}: ${change > 0 ? "+" : ""}${change} (${reason})`);
    return { medicine: med.name, old: med.stock_quantity, new: newQty, change };
  }, null);
}

export async function getStockMovements(medicineId?: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    let query = (await getDb()).from("activity_logs").select("*").ilike("action", "Stock adjusted%").order("created_at", { ascending: false }).limit(20);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).filter((row: any) =>
      !medicineId || row.action.includes(medicineId)
    );
  }, []);
}

// ─── Patient Timeline ──────────────────────────────────────
export async function getPatientTimeline(patientId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    // Get patient name for denormalized queries as fallback
    const { data: patient } = await db.from("patients").select("first_name, last_name").eq("id", patientId).single();
    const patientName = patient ? `${patient.first_name} ${patient.last_name}` : "";

    // Query by patient_id AND patient_name to catch both normalized and denormalized records
    const [appointments, labOrders, prescriptions, invoices] = await Promise.all([
      db.from("appointments").select("*")
        .or(`patient_id.eq.${patientId}${patientName ? `,patient_name.ilike.${patientName}` : ""}`)
        .order("appointment_date", { ascending: false }),
      db.from("lab_orders").select("*")
        .or(`patient_id.eq.${patientId}${patientName ? `,patient_name.ilike.${patientName}` : ""}`)
        .order("created_at", { ascending: false }),
      db.from("prescriptions").select("*")
        .or(`patient_id.eq.${patientId}${patientName ? `,patient_name.ilike.${patientName}` : ""}`)
        .order("created_at", { ascending: false }),
      db.from("invoices").select("*").eq("patient_id", patientId).order("created_at", { ascending: false }),
    ]);

    type TimelineEvent = {
      id: string;
      type: "appointment" | "lab" | "prescription" | "invoice";
      date: string;
      title: string;
      subtitle: string;
      status: string;
      data: any;
    };

    const events: TimelineEvent[] = [];

    (appointments.data || []).forEach((a: any) => events.push({
      id: a.id, type: "appointment", date: a.appointment_date,
      title: `Appointment - ${a.doctor_name}`,
      subtitle: `${a.appointment_time?.slice(0,5)} ${a.type ? `\u00b7 ${a.type}` : ""}`,
      status: a.status, data: a,
    }));

    (labOrders.data || []).forEach((l: any) => events.push({
      id: l.id, type: "lab", date: l.created_at?.split("T")[0],
      title: `Lab: ${l.test_name}`,
      subtitle: l.result ? `Result: ${l.result}` : "Pending",
      status: l.status, data: l,
    }));

    (prescriptions.data || []).forEach((p: any) => events.push({
      id: p.id, type: "prescription", date: p.created_at?.split("T")[0],
      title: `Prescription${p.diagnosis ? `: ${p.diagnosis}` : ""}`,
      subtitle: "",
      status: p.status, data: p,
    }));

    (invoices.data || []).forEach((i: any) => events.push({
      id: i.id, type: "invoice", date: i.date || i.created_at?.split("T")[0],
      title: `Invoice ${i.invoice_number || ""}`,
      subtitle: `\u20b9${i.total || 0}`,
      status: i.status_text || i.status, data: i,
    }));

    events.sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return b.date.localeCompare(a.date);
    });

    return events;
  }, []);
}

// ─── Patient Portal ───────────────────────────────────────
/**
 * The patient record belonging to the signed-in account.
 *
 * Portal access is bound to `patients.auth_user_id` (migration 00020), an
 * explicit link an administrator creates on the patient record - never to the
 * staff-typed `patients.email`, which is unverified and only as trustworthy as
 * reception's typing.
 */
export async function getMyPatient() {
  // Authorization gate (see @/lib/auth).
  await requireCaller();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patients")
      .select("*")
      .not("auth_user_id", "is", null)
      .maybeSingle();
    if (error) throw error;
    return data;
  }, null);
}

/**
 * Attach a patient record to a real auth account (administrator only).
 *
 * The email lookup uses the service-role client deliberately: the clinic-scoped
 * profile policies only expose staff of the caller's clinic, and the account
 * being linked belongs to a patient, so it is not visible to the caller through
 * RLS. The caller has already been authorised as a clinic administrator above,
 * and the write itself still goes through the user-scoped client.
 */
export async function linkPatientPortalAccount(patientId: string, email: string) {
  await requireClinicAdmin();
  return writeQuery(async () => {
    const admin = createAdminClient();
    const { data: profile, error: lookupError } = await admin
      .from("profiles")
      .select("id, email")
      .ilike("email", email.trim())
      .maybeSingle();
    if (lookupError) throw new Error(lookupError.message);
    if (!profile) {
      throw new Error("No account exists for that email. Ask the patient to sign up first.");
    }

    const { error } = await (await getDb())
      .from("patients")
      .update({ auth_user_id: profile.id })
      .eq("id", patientId);
    if (error) throw new Error(error.message);

    await logActivity(`Linked portal account ${profile.email} to patient ${patientId}`);
    return true;
  }, false);
}

export async function unlinkPatientPortalAccount(patientId: string) {
  await requireClinicAdmin();
  return writeQuery(async () => {
    const { error } = await (await getDb())
      .from("patients")
      .update({ auth_user_id: null })
      .eq("id", patientId);
    if (error) throw new Error(error.message);
    await logActivity(`Unlinked portal account from patient ${patientId}`);
    return true;
  }, false);
}

export async function getPatientPortalData(patientId: string) {
  // Authorization gate (see @/lib/auth).
  await requireCaller();
  return safeQuery(async () => {
    const db = await getDb();
    const { data: patient } = await db.from("patients").select("*").eq("id", patientId).single();
    if (!patient) return { patient: null, appointments: [], labOrders: [], prescriptions: [] };

    const patientName = `${patient.first_name} ${patient.last_name}`;
    const [appointments, labOrders, prescriptions] = await Promise.all([
      db.from("appointments").select("*")
        .or(`patient_id.eq.${patientId},patient_name.ilike.${patientName}`)
        .order("appointment_date", { ascending: false }).limit(10),
      db.from("lab_orders").select("*")
        .or(`patient_id.eq.${patientId},patient_name.ilike.${patientName}`)
        .order("created_at", { ascending: false }).limit(10),
      db.from("prescriptions").select("*")
        .or(`patient_id.eq.${patientId},patient_name.ilike.${patientName}`)
        .order("created_at", { ascending: false }).limit(10),
    ]);

    return {
      patient,
      appointments: appointments.data || [],
      labOrders: labOrders.data || [],
      prescriptions: prescriptions.data || [],
    };
  }, { patient: null, appointments: [], labOrders: [], prescriptions: [] });
}

// ─── Invoice Management ────────────────────────────────────
export async function markInvoicePaid(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const { data: inv } = await (await getDb()).from("invoices").select("patient_name, total").eq("id", id).single();
    const { error } = await (await getDb())
      .from("invoices")
      .update({ status_text: "paid", status: "paid", paid_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(error.message);
    await logActivity(`Marked invoice as paid: ₹${inv?.total || 0} for ${inv?.patient_name || id}`);
    return true;
  }, false);
}

export async function getRevenueReport() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    const now = new Date();
    const promises = [];
    // Get last 6 months data
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const start = localDateKey(d);
      const end = localDateKey(new Date(now.getFullYear(), now.getMonth() - i + 1, 0));
      promises.push(
        db.from("invoices").select("total, status_text, created_at")
          .gte("created_at", start).lte("created_at", end + "T23:59:59")
      );
    }
    const results = await Promise.all(promises);
    return results.map((r, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
      const monthName = d.toLocaleDateString("en-US", { month: "short" });
      const data = r.data || [];
      return {
        month: monthName,
        year: d.getFullYear(),
        revenue: data.reduce((sum: number, inv: any) => sum + (Number(inv.total) || 0), 0),
        count: data.length,
        paid: data.filter((inv: any) => inv.status_text === "paid").length,
      };
    });
  }, []);
}

export async function getAllActivityLogs(limit = 50) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw error;
    return data || [];
  }, []);
}

export async function getStockHistory() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("activity_logs")
      .select("*")
      .ilike("action", "Stock adjusted%")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return data || [];
  }, []);
}

export async function getMonthlyStats() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    const now = new Date();
    const startDate = localDateKey(new Date(now.getFullYear(), now.getMonth() - 5, 1));
    const [appointments, patients, labOrders, prescriptions] = await Promise.all([
      db.from("appointments").select("appointment_date, status").gte("appointment_date", startDate).order("appointment_date", { ascending: true }),
      db.from("patients").select("created_at").order("created_at", { ascending: false }),
      db.from("lab_orders").select("created_at, status"),
      db.from("prescriptions").select("created_at"),
    ]);
    return {
      appointments: appointments.data || [],
      totalPatients: patients.data?.length || 0,
      labOrders: labOrders.data || [],
      prescriptions: prescriptions.data?.length || 0,
    };
  }, { appointments: [], totalPatients: 0, labOrders: [], prescriptions: 0 });
}

// ─── Queue Display Board ──────────────────────────────────
export async function getQueueBoard() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    const [queueData, doctorList] = await Promise.all([
      db.from("queue")
        .select("id, token, token_number, patient_name, doctor_name, status, created_at")
        .in("status", ["waiting", "called", "in_consultation", "checked_in"])
        .order("token_number", { ascending: true }),
      db.from("doctors")
        .select("name, specialization, status")
        .eq("status", "active"),
    ]);

    const queue = queueData.data || [];
    const doctors = doctorList.data || [];

    const inConsultation = queue.filter((q: any) => q.status === "in_consultation");
    const waiting = queue.filter((q: any) => q.status === "waiting" || q.status === "checked_in");
    const called = queue.filter((q: any) => q.status === "called");

    return {
      inConsultation,
      waiting,
      called,
      doctors,
      totalInQueue: queue.length,
      lastUpdated: new Date().toISOString(),
    };
  }, { inConsultation: [], waiting: [], called: [], doctors: [], totalInQueue: 0, lastUpdated: new Date().toISOString() });
}

// ─── Doctor Availability / Schedule ────────────────────────
export async function getDoctorAvailability() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    const today = localDateKey();
    const dayOfWeek = new Date().getDay();
    const dayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    const todayName = dayNames[dayOfWeek];

    const [doctors, todayAppts] = await Promise.all([
      db.from("doctors").select("*").order("name"),
      db.from("appointments").select("doctor_name, appointment_time, status")
        .eq("appointment_date", today)
        .in("status", ["scheduled", "checked_in", "in_progress"]),
    ]);

    // Check for doctor_availability table or return schedule based on appointments
    const { data: availability } = await db.from("doctor_availability").select("*");

    return {
      doctors: doctors.data || [],
      todayAppointments: todayAppts.data || [],
      availability: availability || [],
      todayName,
    };
  }, { doctors: [], todayAppointments: [], availability: [], todayName: "" });
}

export async function saveDoctorAvailability(doctorId: string, dayOfWeek: string, startTime: string, endTime: string, isAvailable: boolean) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();
    // Upsert: delete existing and insert
    await db.from("doctor_availability")
      .delete()
      .eq("doctor_id", doctorId)
      .eq("day_of_week", dayOfWeek);

    if (!isAvailable) return { success: true };

    const { error } = await db.from("doctor_availability").insert([{
      doctor_id: doctorId,
      day_of_week: dayOfWeek,
      start_time: startTime,
      end_time: endTime,
      is_available: true,
    }]);
    if (error) throw new Error(error.message);
    await logActivity(`Updated availability for doctor ${doctorId} on ${dayOfWeek}`);
    return { success: true };
  }, { success: false });
}

// ─── Portal Appointment Booking ───────────────────────────
export async function bookAppointmentFromPortal(patientName: string, doctorName: string, appointmentDate: string, appointmentTime: string, type: string) {
  // Authorization gate (see @/lib/auth).
  await requireCaller();
  return writeQuery(async () => {
    const db = await getDb();
    const time = appointmentTime || "09:00";
    // Bind the booking to the caller's own patient record: the RLS insert
    // policy only accepts an appointment whose patient_id belongs to the
    // signed-in user's email.
    const { data: self } = await db
      .from("patients")
      .select("id, clinic_id")
      .eq("email", (await requireCaller()).email ?? "")
      .maybeSingle();
    if (!self) throw new Error("No patient record for this account");

    const { data, error } = await db.from("appointments").insert([
      {
        patient_name: patientName,
        patient_id: self.id,
        clinic_id: self.clinic_id,
        appointment_date: appointmentDate,
        appointment_time: time,
        start_time: time,
        end_time: deriveEndTime(time),
        doctor_name: doctorName,
        type: normalizeAppointmentType(type),
        title: `Appointment - ${patientName}`,
        status: "scheduled",
      },
    ]).select().single();
    if (error) throw new Error(error.message);
    await logActivity(`Portal booking: ${patientName} booked with ${doctorName} on ${appointmentDate}`);
    return data;
  }, null);
}

// ─── Patient Documents (Portal) ───────────────────────────
export async function getPortalDocuments(patientId: string) {
  // Authorization gate (see @/lib/auth).
  await requireCaller();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patient_documents")
      .select("*")
      .eq("patient_id", patientId)
      .eq("shared_with_patient", true)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);
}

export async function uploadPatientDocument(formData: {
  patient_id: string;
  name: string;
  file_name: string;
  file_size: number;
  file_type: string;
  category: string;
  storage_path: string;
  description?: string;
}) {
  // Authorization gate (see @/lib/auth).
  await requireCaller();
  return writeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("patient_documents")
      .insert([{ ...formData, shared_with_patient: true }])
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity(`Uploaded document: ${formData.name} for patient`);
    return data;
  }, null);
}

export async function deletePatientDocument(id: string) {
  // Authorization gate (see @/lib/auth).
  await requireCaller();
  return writeQuery(async () => {
    const { error } = await (await getDb())
      .from("patient_documents")
      .delete()
      .eq("id", id);
    if (error) throw new Error(error.message);
    return true;
  }, false);
}

export async function updateReminderServerAction(formData: {
  appointmentId: string;
  channel: "email" | "sms" | "both";
  message?: string;
}) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();
    const { data: apt } = await db
      .from("appointments")
      .select("patient_name, appointment_date, appointment_time, doctor_name")
      .eq("id", formData.appointmentId)
      .single();
    if (!apt) throw new Error("Appointment not found");

    // Try to find patient phone/email by querying patients
    const patientName = apt.patient_name || "";
    const nameParts = patientName.split(" ");
    let patientPhone: string | undefined;
    let patientEmail: string | undefined;

    try {
      if (nameParts.length >= 2) {
        const { data: patient } = await db
          .from("patients")
          .select("phone, email")
          .eq("first_name", nameParts[0])
          .eq("last_name", nameParts.slice(1).join(" "))
          .single();
        if (patient) {
          patientPhone = patient.phone || undefined;
          patientEmail = patient.email || undefined;
        }
      }
    } catch {}

    const base = {
      patientName: apt.patient_name,
      date: apt.appointment_date,
      time: apt.appointment_time,
    };
    const where = `${apt.patient_name} for ${apt.appointment_date} at ${apt.appointment_time?.slice(0, 5)} with ${apt.doctor_name} via ${formData.channel}`;

    if (!patientEmail) {
      await logActivity(`Reminder NOT SENT to ${where} — no patient email on file`);
      return { success: false, delivered: false, reason: "no_email", ...base };
    }

    const delivery = await sendEmail({
      to: patientEmail,
      subject: `Appointment reminder — ${apt.appointment_date}`,
      text:
        formData.message ||
        `This is a reminder of your appointment on ${apt.appointment_date} at ${apt.appointment_time?.slice(0, 5) || ""} with ${apt.doctor_name || "your doctor"}.`,
    });

    if (!delivery.ok) {
      const why = delivery.reason === "not_configured" ? "email not configured" : delivery.reason;
      await logActivity(
        `Reminder NOT SENT to ${where} — ${why}${delivery.detail ? `: ${delivery.detail}` : ""}`
      );
      return {
        success: false,
        delivered: false,
        reason: delivery.reason,
        detail: delivery.detail,
        ...base,
      };
    }

    await logActivity(`Reminder sent to ${where}`);

    return {
      success: true,
      delivered: true,
      ...base,
    };
  }, null);
}

// ─── Patient Notification Preferences ─────────────────────
/**
 * Preferences for the signed-in patient. The `email` argument is retained for
 * call-site compatibility but is no longer trusted: the row is resolved through
 * the account link (patients.auth_user_id) and RLS, so passing someone else's
 * address returns nothing.
 */
export async function getPatientPrefs(_email?: string) {
  // Authorization gate (see @/lib/auth).
  await requireCaller();
  return safeQuery(async () => {
    const db = await getDb();
    // Get patient first, then check for preferences
    const { data: patient } = await db
      .from("patients")
      .select("id, phone, email, first_name, last_name")
      .not("auth_user_id", "is", null)
      .maybeSingle();
    if (!patient) return null;

    // Try to get preferences from patient_notification_prefs table
    let prefsResult = null as any;
    try {
      const result = await db
        .from("patient_notification_prefs")
        .select("*")
        .eq("patient_id", patient.id)
        .single();
      prefsResult = result.data;
    } catch {
      prefsResult = null;
    }

    return {
      patient,
      preferences: prefsResult || {
        patient_id: patient.id,
        email_notifications: true,
        sms_notifications: true,
        reminder_hours_before: 24,
        second_reminder_hours: 1,
      },
    };
  }, null);
}

export async function savePatientNotificationPrefs(formData: {
  patient_id: string;
  email_notifications: boolean;
  sms_notifications: boolean;
  reminder_hours_before: number;
  second_reminder_hours: number;
}) {
  // Authorization gate (see @/lib/auth).
  await requireCaller();
  return writeQuery(async () => {
    const db = await getDb();
    // Upsert: check existing, then insert or update
    let existingPref = null as any;
    try {
      const result = await db
        .from("patient_notification_prefs")
        .select("id")
        .eq("patient_id", formData.patient_id)
        .single();
      existingPref = result.data;
    } catch {
      existingPref = null;
    }

    if (existingPref) {
      const { error } = await db
        .from("patient_notification_prefs")
        .update(formData)
        .eq("id", existingPref.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await db
        .from("patient_notification_prefs")
        .insert([formData]);
      if (error) throw new Error(error.message);
    }

    await logActivity(`Updated notification preferences for patient ${formData.patient_id}`);
    return { success: true };
  }, { success: false });
}

// ─── Patient Invoices ──────────────────────────────────────
export async function getPatientInvoices(patientId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("invoices")
      .select("*")
      .eq("patient_id", patientId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data || [];
  }, []);
}

// ─── Auto Reminder Configuration ─────────────────────────
export async function getAutoReminderConfig() {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("auto_reminder_config")
      .select("*")
      .limit(1)
      .single();
    if (error) {
      // Return defaults if table doesn't exist or no config
      return {
        enabled: false,
        default_channel: "both",
        first_reminder_hours: 24,
        second_reminder_hours: 1,
        window_start_hour: 9,
        window_end_hour: 20,
      };
    }
    return data;
  }, {
    enabled: false,
    default_channel: "both",
    first_reminder_hours: 24,
    second_reminder_hours: 1,
    window_start_hour: 9,
    window_end_hour: 20,
  });
}

export async function saveAutoReminderConfig(formData: {
  enabled: boolean;
  default_channel: string;
  first_reminder_hours: number;
  second_reminder_hours: number;
  window_start_hour: number;
  window_end_hour: number;
}) {
  // Authorization gate (see @/lib/auth).
  await requireClinicAdmin();
  return writeQuery(async () => {
    const db = await getDb();
    // Upsert: check if config exists
    const { data: existing } = await db.from("auto_reminder_config").select("id").limit(1).single();

    if (existing) {
      await db.from("auto_reminder_config").update(formData).eq("id", existing.id);
    } else {
      await db.from("auto_reminder_config").insert([formData]);
    }

    await logActivity(`Auto-reminder ${formData.enabled ? "enabled" : "disabled"}`);
    return { success: true };
  }, { success: false });
}

// ─── Queue Scheduled Reminders ────────────────────────────
export async function queueRemindersForAppointment(appointmentId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return writeQuery(async () => {
    const db = await getDb();
    const { data: apt } = await db
      .from("appointments")
      .select("id, patient_name, appointment_date, appointment_time")
      .eq("id", appointmentId)
      .single();
    if (!apt) throw new Error("Appointment not found");

    // Get config to determine timing
    const config = await getAutoReminderConfig();
    if (!config.enabled) return null;

    const apptDate = new Date(`${apt.appointment_date}T${apt.appointment_time || "09:00"}`);
    const firstReminderAt = new Date(apptDate.getTime() - config.first_reminder_hours * 60 * 60 * 1000);
    const secondReminderAt = config.second_reminder_hours > 0
      ? new Date(apptDate.getTime() - config.second_reminder_hours * 60 * 60 * 1000)
      : null;

    // Upsert scheduled reminder
    const { data: existing } = await db
      .from("scheduled_reminders")
      .select("id")
      .eq("appointment_id", appointmentId)
      .single();

    if (existing) {
      await db.from("scheduled_reminders").update({
        first_reminder_scheduled_at: firstReminderAt.toISOString(),
        second_reminder_scheduled_at: secondReminderAt?.toISOString() || null,
        channel: config.default_channel,
        status: "pending",
      }).eq("id", existing.id);
    } else {
      await db.from("scheduled_reminders").insert([{
        appointment_id: appointmentId,
        first_reminder_scheduled_at: firstReminderAt.toISOString(),
        second_reminder_scheduled_at: secondReminderAt?.toISOString() || null,
        channel: config.default_channel,
        status: "pending",
      }]);
    }

    return { queued: true, firstAt: firstReminderAt.toISOString(), secondAt: secondReminderAt?.toISOString() };
  }, null);
}

// ─── Process Scheduled Reminders (called by cron) ────────
export async function processScheduledReminders() {
  // Runs the reminder job as a privileged system task. Manual triggers must
  // be administrators; the Vercel cron path calls runScheduledReminders()
  // directly from /api/cron/process-reminders behind CRON_SECRET.
  await requireClinicAdmin();
  return safeQuery(() => runScheduledReminders(), { queued: 0, checked: 0, sent: 0, errors: 0, skipped: 0 });
}

// ─── Scheduled Reminder Stats ─────────────────────────────
export async function getScheduledReminderStats() {
  // Authorization gate (see @/lib/auth).
  await requireClinicAdmin();
  return safeQuery(async () => {
    const db = await getDb();
    const now = new Date().toISOString();

    const [pending, sentToday, totalSent, config, logs] = await Promise.all([
      db.from("scheduled_reminders").select("id", { count: "exact", head: true }).eq("status", "pending"),
      db.from("auto_reminder_logs").select("reminders_sent, processed_at").gte("processed_at", localDateKey() + "T00:00:00"),
      db.from("scheduled_reminders").select("id", { count: "exact", head: true }).in("status", ["first_sent", "both_sent"]),
      db.from("auto_reminder_config").select("*").limit(1).single(),
      db.from("auto_reminder_logs").select("*").order("processed_at", { ascending: false }).limit(5),
    ]);

    const todaySent = (sentToday.data || []).reduce((sum: number, l: any) => sum + (l.reminders_sent || 0), 0);

    return {
      pendingCount: pending.count ?? 0,
      todaySent,
      totalSent: totalSent.count ?? 0,
      config: config.data || null,
      recentLogs: logs.data || [],
    };
  }, { pendingCount: 0, todaySent: 0, totalSent: 0, config: null, recentLogs: [] });
}

// ─── Clinic Settings ────────────────────────────────────────
export async function getClinicSettings() {
  // Authorization gate (see @/lib/auth).
  await requireClinicAdmin();
  return safeQuery(async () => {
    const { data, error } = await (await getDb())
      .from("clinic_settings")
      .select("*")
      .limit(1)
      .maybeSingle();
    if (error) return null;
    return data;
  }, null);
}

export async function updateClinicSettings(formData: Record<string, any>) {
  // Authorization gate (see @/lib/auth).
  await requireClinicAdmin();
  return writeQuery(async () => {
    const { data } = await (await getDb())
      .from("clinic_settings")
      .select("id")
      .limit(1)
      .maybeSingle();

    if (!data?.id) {
      const { data: created, error: createError } = await (await getDb())
        .from("clinic_settings")
        .insert([{ ...formData, updated_at: new Date().toISOString() }])
        .select()
        .single();
      if (createError) throw new Error(createError.message);
      await logActivity("Created clinic settings");
      return created;
    }

    const { data: updated, error } = await (await getDb())
      .from("clinic_settings")
      .update({ ...formData, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .select()
      .single();
    if (error) throw new Error(error.message);
    await logActivity("Updated clinic settings");
    return updated;
  }, null);
}

// ─── Patient Report Comparison ─────────────────────────────
export async function getPatientComparisonData(patientId: string) {
  // Authorization gate (see @/lib/auth).
  await requireStaff();
  return safeQuery(async () => {
    const db = await getDb();
    const threeMonthsAgo = new Date();
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
    const cutoffDate = localDateKey(threeMonthsAgo);

    const [patient, labOrders, soapNotes, hba1cRecords, bloodSugarLogs] = await Promise.all([
      db.from("patients").select("*").eq("id", patientId).single(),
      db.from("lab_orders")
        .select("*, lab_results(*)")
        .eq("patient_id", patientId)
        .gte("created_at", `${cutoffDate}T00:00:00`)
        .order("created_at", { ascending: false }),
      db.from("soap_notes")
        .select("*")
        .eq("patient_id", patientId)
        .gte("created_at", `${cutoffDate}T00:00:00`)
        .order("created_at", { ascending: false }),
      db.from("hba1c_records")
        .select("*")
        .eq("patient_id", patientId)
        .gte("date", cutoffDate)
        .order("date", { ascending: false }),
      db.from("blood_sugar_logs")
        .select("*")
        .eq("patient_id", patientId)
        .gte("recorded_at", `${cutoffDate}T00:00:00`)
        .order("recorded_at", { ascending: false }),
    ]);

    // Group lab orders by test name, take latest and previous
    const labGroups: Record<string, any[]> = {};
    (labOrders.data || []).forEach((order: any) => {
      const key = order.test_name || "Unknown Test";
      if (!labGroups[key]) labGroups[key] = [];
      labGroups[key].push(order);
    });

    const labComparison: any[] = [];
    Object.entries(labGroups).forEach(([testName, orders]) => {
      orders.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      labComparison.push({
        test_name: testName,
        latest: orders[0] || null,
        previous: orders[1] || null,
      });
    });

    // Split soap notes into latest (today) and previous
    const sortedNotes = (soapNotes.data || []).sort(
      (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    return {
      patient: patient.data,
      labComparison,
      latestNote: sortedNotes[0] || null,
      previousNote: sortedNotes[1] || null,
      allNotes: sortedNotes,
      hba1cRecords: hba1cRecords.data || [],
      bloodSugarLogs: bloodSugarLogs.data || [],
    };
  }, {
    patient: null,
    labComparison: [],
    latestNote: null,
    previousNote: null,
    allNotes: [],
    hba1cRecords: [],
    bloodSugarLogs: [],
  });
}
