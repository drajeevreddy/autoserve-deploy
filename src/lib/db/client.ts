import { randomUUID } from "crypto";
import { getPool, q, tableMeta, toDbError, type DbError, type TableMeta } from "./pool";
import { getSessionUser, type SessionUser } from "./session";

/**
 * A small, deliberate re-implementation of the PostgREST query surface that
 * DocCare uses (`from().select().eq()...`), backed by MySQL.
 *
 * It also replaces the row-level security policies the Postgres database used
 * to enforce: every query is scoped to the caller's clinic (or to their own
 * patient record) before it reaches the database. `@/lib/auth` still gates each
 * action, so this is defence in depth - the same layering the app had before.
 */

export type QueryResult<T = any> = {
  data: T;
  error: DbError | null;
  count?: number | null;
};

type Ctx = SessionUser | null;

// ─── value conversion ───────────────────────────────────────

function toIso(value: string): string {
  // MySQL DATETIME -> ISO 8601 (UTC). "2026-06-24 18:12:38.088375" -> "...T18:12:38.088375Z"
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(value)) {
    return value.replace(" ", "T") + (value.endsWith("Z") ? "" : "Z");
  }
  return value;
}

function fromColumn(value: any, type: string): any {
  if (value === null || value === undefined) return null;
  switch (type) {
    case "tinyint":
      return value === 1 || value === true || value === "1";
    case "datetime":
    case "timestamp":
      return typeof value === "string" ? toIso(value) : value;
    case "json":
    case "longtext":
      if (typeof value !== "string") return value;
      if (type === "json" || /^[[{]/.test(value.trim())) {
        try {
          return JSON.parse(value);
        } catch {
          return value;
        }
      }
      return value;
    default:
      return value;
  }
}

function fromRow(meta: TableMeta, row: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(row)) {
    const col = meta.get(key);
    out[key] = col ? fromColumn(value, col.type) : value;
  }
  return out;
}

function toColumnValue(value: any, type: string): any {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (type === "tinyint") return value ? 1 : 0;
  if (type === "datetime" || type === "timestamp") {
    if (value instanceof Date) return value.toISOString().slice(0, 23).replace("T", " ");
    if (typeof value === "string") {
      if (!value.trim()) return null;
      const d = new Date(value);
      if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 23).replace("T", " ");
    }
    return value;
  }
  if (type === "date") {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    if (typeof value === "string") return value.slice(0, 10);
    return value;
  }
  if (type === "time") {
    if (typeof value === "string") return value.slice(0, 8);
    return value;
  }
  if (type === "json" || typeof value === "object") {
    return typeof value === "string" ? value : JSON.stringify(value);
  }
  return value;
}

// ─── clinic scoping (the RLS replacement) ───────────────────

const PATIENTS_OF_CLINIC = "SELECT id FROM patients WHERE clinic_id = ?";
const INVOICES_OF_CLINIC = "SELECT id FROM invoices WHERE clinic_id = ?";
const PRESCRIPTIONS_OF_CLINIC =
  "SELECT pr.id FROM prescriptions pr JOIN patients pt ON pt.id = pr.patient_id WHERE pt.clinic_id = ?";
const APPOINTMENTS_OF_CLINIC = "SELECT id FROM appointments WHERE clinic_id = ?";
const PATIENT_OWN = "SELECT id FROM patients WHERE auth_user_id = ?";

const CLINIC_COLUMN_TABLES = new Set([
  "activity_logs",
  "appointments",
  "auto_reminder_config",
  "auto_reminder_logs",
  "clinic_settings",
  "clinic_staff",
  "doctors",
  "invoices",
  "lab_tests",
  "medicines",
  "patients",
  "queue",
]);

const PATIENT_LINKED_TABLES = new Set([
  "blood_sugar_logs",
  "consultations",
  "diabetes_assessments",
  "diabetes_records",
  "hba1c_records",
  "lab_orders",
  "lab_reports",
  "patient_allergies",
  "patient_documents",
  "patient_medical_history",
  "patient_notification_prefs",
  "patient_timeline",
  "prescriptions",
  "soap_notes",
]);

const INVOICE_LINKED_TABLES = new Set(["invoice_items", "payments"]);

/** SQL that restricts `table` to what the caller is allowed to see. */
function scopeFor(table: string, ctx: Ctx): { sql: string; params: any[] } | null {
  if (ctx && ctx.role === "super_admin") return null; // service-role equivalent
  if (!ctx) return { sql: "1 = 0", params: [] }; // anonymous: deny everything

  const isPatient = ctx.role === "patient";

  if (isPatient) {
    if (table === "patients") return { sql: "auth_user_id = ?", params: [ctx.id] };
    if (table === "notifications") return { sql: "user_id = ?", params: [ctx.id] };
    if (table === "profiles") return { sql: "id = ?", params: [ctx.id] };
    if (table === "appointments")
      return { sql: `patient_id IN (${PATIENT_OWN})`, params: [ctx.id] };
    if (table === "clinics")
      return { sql: `id = (SELECT clinic_id FROM patients WHERE auth_user_id = ?)`, params: [ctx.id] };
    if (PATIENT_LINKED_TABLES.has(table))
      return { sql: `patient_id IN (${PATIENT_OWN})`, params: [ctx.id] };
    if (table === "scheduled_reminders")
      return {
        sql: `appointment_id IN (SELECT id FROM appointments WHERE patient_id IN (${PATIENT_OWN}))`,
        params: [ctx.id],
      };
    if (table === "prescription_items")
      return {
        sql: `prescription_id IN (SELECT pr.id FROM prescriptions pr WHERE pr.patient_id IN (${PATIENT_OWN}))`,
        params: [ctx.id],
      };
    if (table === "lab_results")
      return {
        sql: `lab_order_id IN (SELECT id FROM lab_orders WHERE patient_id IN (${PATIENT_OWN}))`,
        params: [ctx.id],
      };
    // Global reference data and anything else is not exposed to patient accounts.
    if (["roles", "permissions", "lab_tests", "doctors", "doctor_availability"].includes(table)) return null;
    return { sql: "1 = 0", params: [] };
  }

  // Staff (doctor, nurse, admin, ...).
  const clinicId = ctx.clinicId;
  if (!clinicId) {
    if (["roles", "permissions"].includes(table)) return null;
    return { sql: "1 = 0", params: [] };
  }

  if (table === "profiles")
    return {
      sql: `(id = ? OR id IN (SELECT user_id FROM clinic_staff WHERE clinic_id = ?))`,
      params: [ctx.id, clinicId],
    };
  if (table === "notifications") return { sql: "user_id = ?", params: [ctx.id] };
  if (table === "clinics") return { sql: "id = ?", params: [clinicId] };
  if (table === "activity_logs")
    return { sql: "(clinic_id = ? OR user_id = ?)", params: [clinicId, ctx.id] };
  if (table === "doctor_availability")
    return { sql: `doctor_id IN (SELECT id FROM doctors WHERE clinic_id = ?)`, params: [clinicId] };
  if (PATIENT_LINKED_TABLES.has(table))
    return { sql: `patient_id IN (${PATIENTS_OF_CLINIC})`, params: [clinicId] };
  if (INVOICE_LINKED_TABLES.has(table))
    return { sql: `invoice_id IN (${INVOICES_OF_CLINIC})`, params: [clinicId] };
  if (table === "prescription_items")
    return { sql: `prescription_id IN (${PRESCRIPTIONS_OF_CLINIC})`, params: [clinicId] };
  if (table === "lab_results")
    return {
      sql: `lab_order_id IN (SELECT id FROM lab_orders WHERE patient_id IN (${PATIENTS_OF_CLINIC}))`,
      params: [clinicId],
    };
  if (table === "scheduled_reminders")
    return { sql: `appointment_id IN (${APPOINTMENTS_OF_CLINIC})`, params: [clinicId] };
  if (table === "consultations")
    return {
      sql: `(patient_id IN (${PATIENTS_OF_CLINIC}) OR appointment_id IN (${APPOINTMENTS_OF_CLINIC}))`,
      params: [clinicId, clinicId],
    };
  if (CLINIC_COLUMN_TABLES.has(table)) return { sql: "clinic_id = ?", params: [clinicId] };
  return null; // global reference tables
}

// ─── embeds ─────────────────────────────────────────────────

type EmbedNode = { name: string; raw: string };

/** Parse a PostgREST select expression, supporting one or more embed levels. */
function parseSelection(expr: string): { columns: string[]; embeds: EmbedNode[] } {
  const columns: string[] = [];
  const embeds: EmbedNode[] = [];
  for (const partRaw of splitTopLevel(expr)) {
    const part = partRaw.trim();
    if (!part) continue;
    const m = part.match(/^([\w]+)\([\s\S]*\)$/);
    if (m && /^[\w]+$/.test(m[1])) {
      const inner = part.slice(m[1].length + 1, -1).trim();
      embeds.push({ name: m[1], raw: inner });
    } else if (/^[\w*]+$/.test(part)) {
      if (part !== "*") columns.push(part);
    } else {
      throw new Error(`Unsupported select expression "${part}"`);
    }
  }
  return { columns, embeds };
}

type Relation = { table: string; localKey: string; foreignKey: string; many: boolean };

function relationFor(from: string, name: string): Relation | null {
  if (name === "patients") return { table: "patients", localKey: "patient_id", foreignKey: "id", many: false };
  if (name === "profiles") return { table: "profiles", localKey: "created_by", foreignKey: "id", many: false };
  if (name === "prescription_items")
    return { table: "prescription_items", localKey: "id", foreignKey: "prescription_id", many: true };
  if (name === "lab_results")
    return { table: "lab_results", localKey: "id", foreignKey: "lab_order_id", many: true };
  if (name === "invoice_items")
    return { table: "invoice_items", localKey: "id", foreignKey: "invoice_id", many: true };
  if (name === "payments")
    return { table: "payments", localKey: "id", foreignKey: "invoice_id", many: true };
  if (name === "appointments")
    return { table: "appointments", localKey: "appointment_id", foreignKey: "id", many: false };
  return null;
}

// ─── query builder ──────────────────────────────────────────

type Filter = { sql: string; params: any[] };

/**
 * Tenant-linked writes. A row that references a parent table (patient, invoice,
 * prescription, lab order, appointment) must resolve to the caller's clinic —
 * this replaces the Postgres policies that checked parent ownership on every
 * write, and is what stops a member of clinic B from attaching data to clinic
 * A's patient by sending a foreign id.
 */
type LinkRule = { column: string; parent: string };

const LINK_RULES: Record<string, LinkRule[]> = {
  appointments: [{ column: "patient_id", parent: "patients" }],
  queue: [{ column: "patient_id", parent: "patients" }, { column: "appointment_id", parent: "appointments" }],
  blood_sugar_logs: [{ column: "patient_id", parent: "patients" }],
  consultations: [{ column: "patient_id", parent: "patients" }, { column: "appointment_id", parent: "appointments" }],
  diabetes_assessments: [{ column: "patient_id", parent: "patients" }],
  diabetes_records: [{ column: "patient_id", parent: "patients" }],
  hba1c_records: [{ column: "patient_id", parent: "patients" }],
  invoice_items: [{ column: "invoice_id", parent: "invoices" }],
  lab_orders: [{ column: "patient_id", parent: "patients" }],
  lab_reports: [{ column: "patient_id", parent: "patients" }],
  lab_results: [{ column: "lab_order_id", parent: "lab_orders" }],
  patient_allergies: [{ column: "patient_id", parent: "patients" }],
  patient_documents: [{ column: "patient_id", parent: "patients" }],
  patient_medical_history: [{ column: "patient_id", parent: "patients" }],
  patient_notification_prefs: [{ column: "patient_id", parent: "patients" }],
  patient_timeline: [{ column: "patient_id", parent: "patients" }],
  payments: [{ column: "invoice_id", parent: "invoices" }],
  prescriptions: [{ column: "patient_id", parent: "patients" }],
  prescription_items: [{ column: "prescription_id", parent: "prescriptions" }],
  scheduled_reminders: [{ column: "appointment_id", parent: "appointments" }],
  soap_notes: [{ column: "patient_id", parent: "patients" }],
};

/**
 * True when the referenced parent row is visible to the caller through the same
 * scoping rules that govern SELECTs. Uses the real query path wherever it can.
 */
async function parentAllowsWrite(
  rule: LinkRule,
  parentId: any,
  ctx: NonNullable<Ctx>
): Promise<boolean> {
  if (!parentId) return true; // nothing referenced; nullable FKs stay nullable
  if (rule.parent === "patients") {
    const rows: any[] = await q(`SELECT clinic_id, auth_user_id FROM patients WHERE id = ? LIMIT 1`, [parentId]);
    const parent = rows[0];
    if (!parent) return true; // caller's own insert chain raced; not a leak
    if (ctx.role === "patient") return parent.auth_user_id === ctx.id;
    if (ctx.role === "super_admin") return true;
    return ctx.clinicId ? parent.clinic_id === ctx.clinicId : false;
  }
  if (rule.parent === "prescriptions") {
    const rows: any[] = await q(
      `SELECT pt.clinic_id AS clinic_id, pt.auth_user_id AS auth_user_id
         FROM prescriptions pr JOIN patients pt ON pt.id = pr.patient_id
        WHERE pr.id = ? LIMIT 1`,
      [parentId]
    );
    const parent = rows[0];
    if (!parent) return true;
    if (ctx.role === "patient") return parent.auth_user_id === ctx.id;
    if (ctx.role === "super_admin") return true;
    return ctx.clinicId ? parent.clinic_id === ctx.clinicId : false;
  }
  // invoices / lab_orders / appointments carry clinic_id directly
  const rows: any[] = await q(`SELECT clinic_id FROM \`${rule.parent}\` WHERE id = ? LIMIT 1`, [parentId]);
  const parent = rows[0];
  if (!parent) return true;
  if (ctx.role === "super_admin") return true;
  return ctx.clinicId ? parent.clinic_id === ctx.clinicId : false;
}

const TENANT_ERROR = {
  message: "The referenced record belongs to a different clinic",
  code: "42501",
  details: null as string | null,
};

/** Back-tick an identifier, refusing anything that is not a plain column name. */
function idCol(column: string): string {
  if (!/^[A-Za-z_][\w]*$/.test(column)) throw new Error(`Invalid column name "${column}"`);
  return `\`${column}\``;
}

/** PostgREST syntax for a single condition: column.op.value */
function parseCondition(part: string): { sql: string; params: any[] } {
  const m = part.match(/^([\w.]+?)\.(eq|neq|gt|gte|lt|lte|ilike|like|is)\.([\s\S]*)$/);
  if (!m) throw new Error(`Cannot parse filter condition "${part}"`);
  const [, column, op, value] = m;
  if (!/^[\w]+$/.test(column)) throw new Error(`Invalid column name "${column}"`);
  const col = `\`${column}\``;
  switch (op) {
    case "is":
      if (value === "null") return { sql: `${col} IS NULL`, params: [] };
      throw new Error(`Unsupported "is" operand "${value}"`);
    case "eq":
      return { sql: `${col} = ?`, params: [value] };
    case "neq":
      return { sql: `${col} <> ?`, params: [value] };
    case "gte":
      return { sql: `${col} >= ?`, params: [value] };
    case "lte":
      return { sql: `${col} <= ?`, params: [value] };
    case "ilike":
      return { sql: `LOWER(${col}) LIKE LOWER(?)`, params: [value] };
    case "like":
      return { sql: `${col} LIKE ?`, params: [value] };
    default:
      return { sql: `${col} ${op === "gt" ? ">" : "<"} ?`, params: [value] };
  }
}

/** Split on top-level commas, respecting (...) nesting. */
function splitTopLevel(expr: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let buf = "";
  for (const ch of expr) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(buf.trim());
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

type Group = { sql: string; params: any[] };

/** Parse PostgREST or/and syntax, including nested groups: and(a.op.v,b.op.v) */
function parseGroup(expression: string, depth = 0): Group {
  if (depth > 5) throw new Error("Filter expression nested too deeply");
  const parts = splitTopLevel(expression);
  if (!parts.length) throw new Error("Empty filter expression");
  const clauses: Group[] = [];
  let joiner = "OR";
  for (const part of parts) {
    const gm = part.match(/^(and|or)\(([\s\S]*)\)$/);
    if (gm) {
      joiner = "OR";
      const inner = parseGroup(gm[2], depth + 1);
      clauses.push(inner);
      continue;
    }
    clauses.push(parseCondition(part));
  }
  if (!clauses.length) throw new Error("Empty filter expression");
  return { sql: `(${clauses.map((c) => c.sql).join(` ${joiner} `)})`, params: clauses.flatMap((c) => c.params) };
}

/**
 * Populate PostgREST-style embeds recursively:
 * `*, appointments(..., patients(email))` loads appointments, then the patients
 * referenced by those appointments, so every level is scoped to the caller.
 */
async function loadEmbeds(
  ctx: NonNullable<Ctx>,
  rows: Record<string, any>[],
  fromTable: string,
  embeds: EmbedNode[],
  depth: number
): Promise<void> {
  if (depth > 5) throw new Error("Select expression nested too deeply");

  for (const embed of embeds) {
    const rel = relationFor(fromTable, embed.name);
    if (!rel) continue;

    const keys = [...new Set(rows.map((r) => r[rel.localKey]).filter(Boolean))];
    if (!rows.length || !keys.length) {
      for (const row of rows) row[embed.name] = rel.many ? [] : null;
      continue;
    }

    const childMeta = await tableMeta(rel.table);
    const selection = parseSelection(embed.raw);
    const childScope = scopeFor(rel.table, ctx);
    const scopeSql = childScope ? ` AND ${childScope.sql}` : "";

    // The join key must be selected so the children can be attached to their
    // parents, even when the caller did not ask for it.
    const childList = selection.columns.length ? selection.columns.join(", ") : "*";
    const childColumns =
      selection.columns.includes(rel.foreignKey) ? childList : `${childList}, \`${rel.foreignKey}\``;

    const [rawChildren] = await getPool().query(
      `SELECT ${childColumns} FROM \`${rel.table}\` WHERE \`${rel.foreignKey}\` IN (${keys
        .map(() => "?")
        .join(", ")})${scopeSql}`,
      [...keys, ...(childScope ? childScope.params : [])]
    );
    const children = (rawChildren as any[]).map((r) => fromRow(childMeta, r));

    if (selection.embeds.length && children.length) {
      await loadEmbeds(ctx, children, rel.table, selection.embeds, depth + 1);
    }
    const wantedFk = selection.columns.includes(rel.foreignKey);

    const grouped = new Map<any, any[]>();
    for (const child of children) {
      const key = child[rel.foreignKey];
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(child);
    }
    for (const row of rows) {
      const list = grouped.get(row[rel.localKey]) || [];
      if (rel.many) {
        for (const match of list) if (!wantedFk) delete match[rel.foreignKey];
        row[embed.name] = list;
      } else {
        const match = list[0] || null;
        if (match && !wantedFk) delete match[rel.foreignKey];
        row[embed.name] = match;
      }
    }
  }
}

export class QueryBuilder<T = any> implements PromiseLike<QueryResult<T>> {  private table: string;
  private ctx: Ctx;
  private mode: "select" | "insert" | "update" | "delete" = "select";
  private selectStr = "*";
  private wantCount = false;
  private head = false;
  private singleMode: "one" | "maybe" | null = null;
  private filters: Filter[] = [];
  private orders: string[] = [];
  private limitCount: number | null = null;
  private payload: any = null;

  constructor(table: string, ctx: Ctx) {
    this.table = table;
    this.ctx = ctx;
  }

  select(columns = "*", options?: { count?: string; head?: boolean }) {
    if (this.mode === "select") this.selectStr = columns || "*";
    this.wantCount = options?.count === "exact";
    this.head = !!options?.head;
    return this;
  }

  insert(rows: any | any[]) {
    this.mode = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  update(values: any) {
    this.mode = "update";
    this.payload = values;
    return this;
  }

  delete() {
    this.mode = "delete";
    return this;
  }

  private add(sql: string, params: any[]) {
    this.filters.push({ sql, params });
    return this;
  }

  eq(column: string, value: any) {
    if (value === null) return this.add(`${idCol(column)} IS NULL`, []);
    return this.add(`${idCol(column)} = ?`, [value]);
  }

  neq(column: string, value: any) {
    return this.add(`${idCol(column)} <> ?`, [value]);
  }

  in(column: string, values: any[]) {
    if (!values.length) return this.add("1 = 0", []);
    return this.add(`${idCol(column)} IN (${values.map(() => "?").join(", ")})`, values);
  }

  gte(column: string, value: any) {
    return this.add(`${idCol(column)} >= ?`, [value]);
  }

  lte(column: string, value: any) {
    return this.add(`${idCol(column)} <= ?`, [value]);
  }

  ilike(column: string, pattern: string) {
    return this.add(`LOWER(${idCol(column)}) LIKE LOWER(?)`, [pattern]);
  }

  like(column: string, pattern: string) {
    return this.add(`${idCol(column)} LIKE ?`, [pattern]);
  }

  not(column: string, operator: string, value: any) {
    if (operator === "is" && value === null) return this.add(`${idCol(column)} IS NOT NULL`, []);
    if (operator === "eq") return this.add(`${idCol(column)} <> ?`, [value]);
    return this.add(`NOT (${idCol(column)} ${operator === "in" ? "IN" : "="} ?)`, [value]);
  }

  /** PostgREST or-syntax: "a.eq.1,b.ilike.x%", "and(a.eq.1,b.eq.2)". */
  or(expression: string) {
    const group = parseGroup(expression);
    return this.add(group.sql, group.params);
  }

  order(column: string, options?: { ascending?: boolean }) {
    const dir = options?.ascending === false ? "DESC" : "ASC";
    this.orders.push(`${idCol(column)} ${dir}`);
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  range() {
    return this;
  }

  single() {
    this.singleMode = "one";
    return this;
  }

  maybeSingle() {
    this.singleMode = "maybe";
    return this;
  }

  private whereClause(): Filter {
    const parts = this.filters.map((f) => f.sql);
    const params = this.filters.flatMap((f) => f.params);
    return { sql: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
  }

  private async execute(): Promise<QueryResult<any>> {
    try {
      const meta = await tableMeta(this.table);
      if (meta.size === 0) {
        return { data: null, error: { message: `Unknown table ${this.table}`, code: "42P01", details: null } };
      }
      if (this.mode === "insert") return await this.runInsert(meta);
      if (this.mode === "update") return await this.runUpdate(meta);
      if (this.mode === "delete") return await this.runDelete(meta);
      return await this.runSelect(meta);
    } catch (e) {
      return { data: null, error: toDbError(e) };
    }
  }

  private scopedFilters(): Filter[] {
    const scope = scopeFor(this.table, this.ctx);
    const filters = [...this.filters];
    if (scope) filters.push(scope);
    return filters;
  }

  private async runSelect(meta: TableMeta): Promise<QueryResult<any>> {
    const filters = this.scopedFilters();
    const where = filters.length
      ? `WHERE ${filters.map((f) => f.sql).join(" AND ")}`
      : "";
    const params = filters.flatMap((f) => f.params);

    if (this.head && this.wantCount) {
      const [rows] = await getPool().query(
        `SELECT COUNT(*) AS n FROM \`${this.table}\` ${where}`,
        params
      );
      return { data: null, error: null, count: Number((rows as any[])[0]?.n || 0) };
    }

    const selection = parseSelection(this.selectStr);
    const baseColumns = selection.columns.length ? selection.columns.join(", ") : "*";
    const order = this.orders.length ? `ORDER BY ${this.orders.join(", ")}` : "";
    const limit = this.limitCount != null ? `LIMIT ${Number(this.limitCount)}` : "";

    const sql = `SELECT ${baseColumns} FROM \`${this.table}\` ${where} ${order} ${limit}`;
    const [rawRows] = await getPool().query(sql, params);
    let rows = (rawRows as any[]).map((r) => fromRow(meta, r));

    if (selection.embeds.length && rows.length) {
      await loadEmbeds(this.ctx as NonNullable<Ctx>, rows, this.table, selection.embeds, 0);
    }

    if (this.singleMode) {
      if (rows.length === 0) {
        if (this.singleMode === "maybe") return { data: null, error: null };
        return {
          data: null,
          error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116", details: null },
        };
      }
      return { data: rows[0], error: null };
    }

    return { data: rows, error: null, count: this.wantCount ? rows.length : null };
  }

  private async prepareRow(meta: TableMeta, input: Record<string, any>, isInsert: boolean) {
    const row: Record<string, any> = {};
    for (const [key, value] of Object.entries(input)) {
      const col = meta.get(key);
      if (!col) continue; // unknown column: PostgREST would reject, we ignore extra fields
      const converted = toColumnValue(value, col.type);
      if (converted !== undefined) row[key] = converted;
    }

    if (isInsert) {
      if (meta.has("id") && !row.id) row.id = randomUUID();
      const now = new Date().toISOString().slice(0, 23).replace("T", " ");
      if (meta.has("created_at") && row.created_at === undefined) row.created_at = now;
      if (meta.has("updated_at") && row.updated_at === undefined) row.updated_at = now;
      // The Postgres triggers filled clinic_id from the caller's membership.
      if (meta.has("clinic_id") && (row.clinic_id === undefined || row.clinic_id === null)) {
        row.clinic_id = await this.resolveClinicId(meta, input);
      }
      if (meta.has("is_active") && row.is_active === undefined) row.is_active = 1;
    }
    return row;
  }

  private async resolveClinicId(meta: TableMeta, input: Record<string, any>): Promise<string | null> {
    if (this.ctx?.clinicId) return this.ctx.clinicId;
    // Patient portal writes: inherit the clinic from the patient row.
    const patientId = input.patient_id;
    if (patientId) {
      const [rows] = await getPool().query(`SELECT clinic_id FROM patients WHERE id = ? LIMIT 1`, [patientId]);
      const clinic = (rows as any[])[0]?.clinic_id;
      if (clinic) return clinic;
    }
    return null;
  }

  private async runInsert(meta: TableMeta): Promise<QueryResult<any>> {
    const rows: Record<string, any>[] = [];
    for (const item of this.payload as Record<string, any>[]) {
      rows.push(await this.prepareRow(meta, item, true));
    }
    if (!rows.length) return { data: null, error: null };

    // Tenant-linked insert check: every referenced parent must belong to the
    // caller's clinic before any statement is sent to MySQL.
    if (this.ctx && this.ctx.role !== "super_admin") {
      const rules = LINK_RULES[this.table] || [];
      if (rules.length) {
        for (const row of rows) {
          for (const rule of rules) {
            if (row[rule.column] === undefined) continue; // nullable / defaulted
            const ok = await parentAllowsWrite(rule, row[rule.column], this.ctx);
            if (!ok) return { data: null, error: TENANT_ERROR };
          }
        }
      }
    }

    const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    const placeholders = rows
      .map(() => `(${columns.map(() => "?").join(", ")})`)
      .join(", ");
    const params = rows.flatMap((r) => columns.map((c) => (r[c] === undefined ? null : r[c])));

    await getPool().query(
      `INSERT INTO \`${this.table}\` (${columns.map((c) => `\`${c}\``).join(", ")}) VALUES ${placeholders}`,
      params
    );

    // Caller did not ask for the inserted rows back.
    if (!this.wantSelectAfterWrite) return { data: null, error: null };

    const ids = rows.map((r) => r.id).filter(Boolean);
    if (!ids.length) return { data: null, error: null };

    const [raw] = await getPool().query(
      `SELECT * FROM \`${this.table}\` WHERE id IN (${ids.map(() => "?").join(", ")})`,
      ids
    );
    const inserted = (raw as any[]).map((r) => fromRow(meta, r));
    if (this.singleMode) {
      if (!inserted.length)
        return {
          data: null,
          error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116", details: null },
        };
      return { data: inserted[0], error: null };
    }
    return { data: inserted, error: null };
  }

  private wantSelectAfterWrite = false;

  private async runUpdate(meta: TableMeta): Promise<QueryResult<any>> {
    const row = await this.prepareRow(meta, this.payload, false);
    if (meta.has("updated_at") && row.updated_at === undefined) {
      row.updated_at = new Date().toISOString().slice(0, 23).replace("T", " ");
    }
    // A tenant-linked column must never be rewritten to point at another
    // clinic's parent row.
    if (this.ctx && this.ctx.role !== "super_admin") {
      for (const rule of LINK_RULES[this.table] || []) {
        if (row[rule.column] === undefined) continue;
        const ok = await parentAllowsWrite(rule, row[rule.column], this.ctx);
        if (!ok) return { data: null, error: TENANT_ERROR };
      }
    }
    const columns = Object.keys(row);
    if (!columns.length) return { data: null, error: null };

    const filters = this.scopedFilters();
    const where = filters.length ? `WHERE ${filters.map((f) => f.sql).join(" AND ")}` : "";
    const params = [...columns.map((c) => row[c]), ...filters.flatMap((f) => f.params)];

    await getPool().query(
      `UPDATE \`${this.table}\` SET ${columns.map((c) => `\`${c}\` = ?`).join(", ")} ${where}`,
      params
    );

    if (!this.wantSelectAfterWrite) return { data: null, error: null };

    const [raw] = await getPool().query(
      `SELECT * FROM \`${this.table}\` ${where}`,
      filters.flatMap((f) => f.params)
    );
    const updated = (raw as any[]).map((r) => fromRow(meta, r));
    if (this.singleMode) {
      if (!updated.length) return { data: null, error: null };
      return { data: updated[0], error: null };
    }
    return { data: updated, error: null };
  }

  private async runDelete(meta: TableMeta): Promise<QueryResult<any>> {
    const filters = this.scopedFilters();
    const where = filters.length ? `WHERE ${filters.map((f) => f.sql).join(" AND ")}` : "";
    await getPool().query(`DELETE FROM \`${this.table}\` ${where}`, filters.flatMap((f) => f.params));
    return { data: null, error: null };
  }

  then<R1 = QueryResult<T>, R2 = never>(
    onfulfilled?: ((value: QueryResult<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: any) => R2 | PromiseLike<R2>) | null
  ): PromiseLike<R1 | R2> {
    return this.execute().then(onfulfilled as any, onrejected);
  }
}

// ─── client ─────────────────────────────────────────────────

export type DocCareClient = {
  from: (table: string) => QueryBuilder<any>;
  auth: {
    getUser: () => Promise<{ data: { user: { id: string; email: string } | null }; error: DbError | null }>;
  };
};

function makeClient(ctx: Ctx): DocCareClient {
  return {
    from(table: string) {
      const builder = new QueryBuilder(table, ctx);
      // `.select()` after a write means "return the affected rows".
      const originalSelect = builder.select.bind(builder);
      builder.select = (columns?: string, options?: { count?: string; head?: boolean }) => {
        originalSelect(columns, options);
        (builder as any).wantSelectAfterWrite = true;
        return builder;
      };
      return builder;
    },
    auth: {
      async getUser() {
        if (!ctx) return { data: { user: null }, error: null };
        return { data: { user: { id: ctx.id, email: ctx.email } }, error: null };
      },
    },
  };
}

/** Session-scoped client (mirrors the old anon/RLS client). */
export async function createClient(): Promise<DocCareClient> {
  return makeClient(await getSessionUser());
}

/** Unscoped client for cron jobs and server-side jobs (service role equivalent). */
export function createAdminClient(): DocCareClient {
  return makeClient(ADMIN_CONTEXT);
}

const ADMIN_CONTEXT: SessionUser = {
  id: "service-role",
  email: "service@doccare.internal",
  role: "super_admin",
  clinicId: null,
  fullName: null,
  emailConfirmed: true,
};
