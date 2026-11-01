import mysql from "mysql2/promise";

/**
 * MySQL/MariaDB connection pool for DocCare.
 *
 * The app connects to 127.0.0.1 on Hostinger (never "localhost", which can
 * resolve to IPv6 and is not always granted to the database user).
 */
const globalForPool = globalThis as unknown as { __doccarePool?: mysql.Pool };

export function getPool(): mysql.Pool {
  if (!globalForPool.__doccarePool) {
    globalForPool.__doccarePool = mysql.createPool({
      host: process.env.DB_HOST || "127.0.0.1",
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      waitForConnections: true,
      connectionLimit: Number(process.env.DB_POOL_SIZE || 8),
      queueLimit: 0,
      charset: "utf8mb4",
      // Return DATE/DATETIME/TIME as strings (like PostgREST did) instead of
      // JS Date objects: callers use `.slice(0, 10)` on these values.
      dateStrings: true,
      decimalNumbers: true,
      supportBigNumbers: true,
      // Never allow stacked statements.
      multipleStatements: false,
    });
  }
  return globalForPool.__doccarePool;
}

export type ColMeta = { type: string; nullable: boolean; length: number | null };
export type TableMeta = Map<string, ColMeta>;

const metaCache = new Map<string, TableMeta>();

/** Column metadata for a table, loaded once per process. */
export async function tableMeta(table: string): Promise<TableMeta> {
  const cached = metaCache.get(table);
  if (cached) return cached;

  const [rows] = await getPool().query(
    `SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, CHARACTER_MAXIMUM_LENGTH
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  const meta: TableMeta = new Map();
  for (const r of rows as any[]) {
    meta.set(String(r.COLUMN_NAME), {
      type: String(r.DATA_TYPE).toLowerCase(),
      nullable: r.IS_NULLABLE === "YES",
      length: r.CHARACTER_MAXIMUM_LENGTH == null ? null : Number(r.CHARACTER_MAXIMUM_LENGTH),
    });
  }
  metaCache.set(table, meta);
  return meta;
}

/** Run a query and return the rows. */
export async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await getPool().query(sql, params);
  return rows as T[];
}

/** Run a statement and return the affected-row header. */
export async function run(sql: string, params: any[] = []): Promise<mysql.ResultSetHeader> {
  const [res] = await getPool().query(sql, params);
  return res as mysql.ResultSetHeader;
}

export type DbError = { message: string; code: string; details: string | null };

export function toDbError(e: unknown): DbError {
  const err = e as any;
  return {
    message: err?.sqlMessage || err?.message || "Database error",
    code: err?.code || "DB_ERROR",
    details: err?.sql || null,
  };
}
