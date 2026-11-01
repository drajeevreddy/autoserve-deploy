import { getSessionUser } from "@/lib/db";

/**
 * Server-side authorization helpers.
 *
 * Every exported server action in `@/lib/queries` starts with one of these so
 * that an action reachable from a public route can never be invoked by an
 * anonymous caller. They resolve the caller's identity and clinic from the
 * session server-side - never from a request body, cookie or query string.
 *
 * `@/lib/db` scopes every query to the caller's clinic as well, replacing the
 * row-level security policies the Postgres database used to apply.
 */

export type Caller = {
  userId: string;
  email: string | null;
  role: string;
  clinicId: string | null;
};

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

/** Throws unless there is a signed-in user. */
export async function requireUser() {
  const user = await getSessionUser();
  if (!user) throw new AuthError("Not authenticated");
  return user;
}

async function loadCaller(): Promise<Caller> {
  const user = await requireUser();
  return {
    userId: user.id,
    email: user.email ?? null,
    role: user.role ?? "patient",
    clinicId: user.clinicId,
  };
}

/** Any signed-in caller, including patients. */
export async function requireCaller(): Promise<Caller> {
  return loadCaller();
}

/** Clinic staff only (patient accounts are rejected). */
export async function requireStaff(): Promise<Caller> {
  const caller = await loadCaller();
  if (caller.role === "patient") throw new AuthError("Staff access required");
  return caller;
}

/** Clinic staff with a resolved clinic membership. */
export async function requireClinic(): Promise<Caller & { clinicId: string }> {
  const caller = await requireStaff();
  if (!caller.clinicId) throw new AuthError("No clinic membership");
  return caller as Caller & { clinicId: string };
}

/** Clinic administrator (or super admin) only. */
export async function requireClinicAdmin(): Promise<Caller> {
  const caller = await loadCaller();
  if (!["super_admin", "clinic_admin"].includes(caller.role)) {
    throw new AuthError("Administrator access required");
  }
  return caller;
}

/** True when the caller may act as staff; used where a throw is too blunt. */
export async function isStaff(): Promise<boolean> {
  try {
    await requireStaff();
    return true;
  } catch {
    return false;
  }
}
