import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import bcrypt from "bcryptjs";
import { q, run } from "./pool";

export const SESSION_COOKIE = "doccare_session";
const SESSION_DAYS = 30;

let lastCleanup = 0;

export type SessionUser = {
  id: string;
  email: string;
  role: string;
  clinicId: string | null;
  fullName: string | null;
  emailConfirmed: boolean;
};

export type SessionRow = {
  id: string;
  email: string;
  password_hash: string;
  email_confirmed_at: string | null;
  banned_until: string | null;
};

function nowSql(d: Date = new Date()): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

/** Raw session cookie value, if any. */
export async function sessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

/**
 * Resolve the signed-in user from the session cookie.
 * Cached per request so repeated calls in one action hit the database once.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const token = await sessionToken();
  if (!token) return null;

  // Opportunistic housekeeping: expired sessions and stale reset tokens removed
  // at most once an hour per server process (never blocks the request path).
  if (Date.now() - (lastCleanup || 0) > 60 * 60 * 1000) {
    lastCleanup = Date.now();
    run(`DELETE FROM sessions WHERE expires_at <= NOW()`).catch(() => {});
    run(`DELETE FROM password_resets WHERE expires_at <= NOW()`).catch(() => {});
  }

  const rows = await q<any>(
    `SELECT u.id, u.email, u.email_confirmed_at,
            p.role, p.full_name,
            (SELECT cs.clinic_id FROM clinic_staff cs
              WHERE cs.user_id = u.id
              ORDER BY cs.is_primary DESC LIMIT 1) AS clinic_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN profiles p ON p.id = u.id
      WHERE s.token = ? AND s.expires_at > NOW()`,
    [token]
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    role: row.role || "patient",
    clinicId: row.clinic_id || null,
    fullName: row.full_name || null,
    emailConfirmed: !!row.email_confirmed_at,
  };
});

/** Create a session row and set the cookie. */
export async function createSession(userId: string, userAgent?: string | null): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  await run(
    `INSERT INTO sessions (token, user_id, expires_at, user_agent) VALUES (?, ?, ?, ?)`,
    [token, userId, nowSql(expires), (userAgent || "").slice(0, 500)]
  );

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

/** Delete the current session (database row + cookie). */
export async function destroySession(): Promise<void> {
  const token = await sessionToken();
  if (token) {
    try {
      await run(`DELETE FROM sessions WHERE token = ?`, [token]);
    } catch {
      /* the cookie is cleared below regardless */
    }
  }
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

/** Verify an email/password pair. Returns the user row or null. */
export async function verifyCredentials(email: string, password: string): Promise<SessionRow | null> {
  const rows = await q<SessionRow>(
    `SELECT id, email, password_hash, email_confirmed_at, banned_until
       FROM users WHERE email = ? LIMIT 1`,
    [email.trim().toLowerCase()]
  );
  const user = rows[0];
  if (!user || !user.password_hash) return null;

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) return null;

  await run(`UPDATE users SET last_sign_in_at = NOW() WHERE id = ?`, [user.id]);
  return user;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

/** Create a user + profile. Used by signup and by admin-created accounts. */
export async function createUserAccount(input: {
  id?: string;
  email: string;
  password: string;
  fullName?: string | null;
  role?: string;
  clinicId?: string | null;
}): Promise<string> {
  const id = input.id || crypto.randomUUID();
  const email = input.email.trim().toLowerCase();
  const passwordHash = await hashPassword(input.password);
  const role = input.role || "patient";

  await run(
    `INSERT INTO users (id, email, password_hash, email_confirmed_at, raw_user_meta_data)
     VALUES (?, ?, ?, NOW(), ?)`,
    [id, email, passwordHash, JSON.stringify({ role, full_name: input.fullName || null })]
  );
  await run(
    `INSERT INTO profiles (id, email, full_name, role, is_active) VALUES (?, ?, ?, ?, 1)`,
    [id, email, input.fullName || null, role]
  );
  if (input.clinicId) {
    await run(
      `INSERT INTO clinic_staff (id, clinic_id, user_id, is_primary) VALUES (?, ?, ?, 1)`,
      [crypto.randomUUID(), input.clinicId, id]
    );
  }
  return id;
}

/** Issue a single-use password reset token. */
export async function createPasswordResetToken(email: string): Promise<string | null> {
  const rows = await q<{ id: string }>(`SELECT id FROM users WHERE email = ? LIMIT 1`, [
    email.trim().toLowerCase(),
  ]);
  if (!rows[0]) return null;

  const token = randomBytes(32).toString("hex");
  await run(
    `INSERT INTO password_resets (token, user_id, expires_at) VALUES (?, ?, ?)`,
    [token, rows[0].id, nowSql(new Date(Date.now() + 60 * 60 * 1000))]
  );
  return token;
}

/** Consume a reset token and set a new password. */
export async function resetPasswordWithToken(token: string, password: string): Promise<boolean> {
  const rows = await q<{ user_id: string }>(
    `SELECT user_id FROM password_resets
      WHERE token = ? AND used_at IS NULL AND expires_at > NOW() LIMIT 1`,
    [token]
  );
  const row = rows[0];
  if (!row) return false;

  const hash = await hashPassword(password);
  await run(`UPDATE users SET password_hash = ?, updated_at = NOW() WHERE id = ?`, [hash, row.user_id]);
  await run(`UPDATE password_resets SET used_at = NOW() WHERE token = ?`, [token]);
  await run(`DELETE FROM sessions WHERE user_id = ?`, [row.user_id]);
  return true;
}
