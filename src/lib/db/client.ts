import { randomUUID } from "crypto";
import { getPool, tableMeta, toDbError, type DbError, type TableMeta } from "./pool";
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
  if (!ctx) return null;
  if (ctx.role === "super_admin") return null;

  const isPatient = ctx.role === "patient";

  if (isPatient) {
    if (table === "patients") return { sql: "auth_user_id = ?", params: [ctx.id] };
    if (table === "notifications") return { sql: "user_id = ?", params: [ctx.id] };
    if (table === "profiles") return { sql: "id = ?", params: [ctx.id] };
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

type Embed = { name: string; columns: string };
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
  return null;
}

function parseSelect(select: string): { columns: string[]; embeds: Embed[] } {
  const embeds: Embed[] = [];
  const columns: string[] = [];
  let depth = 0;
  let buf = "";
  const parts: string[] = [];
  for (const ch of select) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(buf);
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) parts.push(buf);

  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    const m = part.match(/^(\w+)\(([^)]*)\)$/);
    if (m) embeds.push({ name: m[1], columns: m[2].trim() || "*" });
    else columns.push(part);
  }
  return { columns, embeds };
}

// ─── query builder ──────────────────────────────────────────

type Filter = { sql: string; params: any[] };

export class QueryBuilder<T = any> implements PromiseLike<QueryResult<T>> {
  private table: string;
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
    if (value === null) return this.add(`\`${column}\` IS NULL`, []);
    return this.add(`\`${column}\` = ?`, [value]);
  }

  neq(column: string, value: any) {
    return this.add(`\`${column}\` <> ?`, [value]);
  }

  in(column: string, values: any[]) {
    if (!values.length) return this.add("1 = 0", []);
    return this.add(`\`${column}\` IN (${values.map(() => "?").join(", ")})`, values);
  }

  gte(column: string, value: any) {
    return this.add(`\`${column}\` >= ?`, [value]);
  }

  lte(column: string, value: any) {
    return this.add(`\`${column}\` <= ?`, [value]);
  }

  ilike(column: string, pattern: string) {
    return this.add(`LOWER(\`${column}\`) LIKE LOWER(?)`, [pattern]);
  }

  like(column: string, pattern: string) {
    return this.add(`\`${column}\` LIKE ?`, [pattern]);
  }

  not(column: string, operator: string, value: any) {
    if (operator === "is" && value === null) return this.add(`\`${column}\` IS NOT NULL`, []);
    if (operator === "eq") return this.add(`\`${column}\` <> ?`, [value]);
    return this.add(`NOT (\`${column}\` ${operator === "in" ? "IN" : "="} ?)`, [value]);
  }

  /** PostgREST or-syntax: "a.eq.1,b.ilike.x%". */
  or(expression: string) {
    const parts = expression.split(",").filter(Boolean);
    const clauses: string[] = [];
    const params: any[] = [];
    for (const part of parts) {
      const m = part.match(/^([\w.]+?)\.(eq|neq|gt|gte|lt|lte|ilike|like|is)\.(.*)$/);
      if (!m) continue;
      const [, column, op, value] = m;
      if (op === "is" && value === "null") clauses.push(`\`${column}\` IS NULL`);
      else if (op === "ilike") {
        clauses.push(`LOWER(\`${column}\`) LIKE LOWER(?)`);
        params.push(value);
      } else if (op === "like") {
        clauses.push(`\`${column}\` LIKE ?`);
        params.push(value);
      } else if (op === "eq") {
        clauses.push(`\`${column}\` = ?`);
        params.push(value);
      } else if (op === "neq") {
        clauses.push(`\`${column}\` <> ?`);
        params.push(value);
      } else if (op === "gte") {
        clauses.push(`\`${column}\` >= ?`);
        params.push(value);
      } else if (op === "lte") {
        clauses.push(`\`${column}\` <= ?`);
        params.push(value);
      } else {
        clauses.push(`\`${column}\` ${op === "gt" ? ">" : "<"} ?`);
        params.push(value);
      }
    }
    if (!clauses.length) return this;
    return this.add(`(${clauses.join(" OR ")})`, params);
  }

  order(column: string, options?: { ascending?: boolean }) {
    const dir = options?.ascending === false ? "DESC" : "ASC";
    this.orders.push(`\`${column}\` ${dir}`);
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

    const { columns, embeds } = parseSelect(this.selectStr);
    const baseColumns = columns.length ? columns.join(", ") : "*";
    const order = this.orders.length ? `ORDER BY ${this.orders.join(", ")}` : "";
    const limit = this.limitCount != null ? `LIMIT ${Number(this.limitCount)}` : "";

    const sql = `SELECT ${baseColumns} FROM \`${this.table}\` ${where} ${order} ${limit}`;
    const [rawRows] = await getPool().query(sql, params);
    let rows = (rawRows as any[]).map((r) => fromRow(meta, r));

    if (embeds.length && rows.length) {
      for (const embed of embeds) {
        const rel = relationFor(this.table, embed.name);
        if (!rel) continue;
        const keys = [...new Set(rows.map((r) => r[rel.localKey]).filter(Boolean))];
        if (!keys.length) {
          for (const row of rows) row[embed.name] = rel.many ? [] : null;
          continue;
        }
        const childMeta = await tableMeta(rel.table);
        const scope = scopeFor(rel.table, this.ctx);
        const scopeSql = scope ? ` AND ${scope.sql}` : "";
        // The join key must be selected so the children can be attached to their
        // parents, even when the caller did not ask for it.
        const requested = embed.columns === "*" ? [] : embed.columns.split(",").map((c) => c.trim());
        const wanted = (col: string) => requested.includes(col);
        const baseList = requested.length ? requested.join(", ") : "*";
        const childColumns = embed.columns === "*" || wanted(rel.foreignKey)
          ? baseList
          : `${baseList}, \`${rel.foreignKey}\``;
        const [childRaw] = await getPool().query(
          `SELECT ${childColumns} FROM \`${rel.table}\` WHERE \`${rel.foreignKey}\` IN (${keys
            .map(() => "?")
            .join(", ")})${scopeSql}`,
          [...keys, ...(scope ? scope.params : [])]
        );
        const children = (childRaw as any[]).map((r) => fromRow(childMeta, r));
        const grouped = new Map<any, any[]>();
        for (const child of children) {
          const key = child[rel.foreignKey];
          if (!grouped.has(key)) grouped.set(key, []);
          grouped.get(key)!.push(child);
        }
        for (const row of rows) {
          const list = grouped.get(row[rel.localKey]) || [];
          if (rel.many) {
            for (const match of list) if (!wanted(rel.foreignKey)) delete match[rel.foreignKey];
            row[embed.name] = list;
          } else {
            const match = list[0] || null;
            if (match && !wanted(rel.foreignKey)) delete match[rel.foreignKey];
            row[embed.name] = match;
          }
        }
      }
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
  return makeClient(null);
}
