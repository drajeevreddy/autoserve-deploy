import { createClient } from "@/lib/supabase/server";

/**
 * Server-side authorization helpers.
 *
 * Every exported server action in `@/lib/queries` starts with one of these so
 * that an action reachable from a public route can never be invoked by an
 * anonymous caller. They resolve the caller's identity and clinic from the
 * session server-side - never from a request body, cookie or query string.
 *
 * The database enforces the same rules again via RLS (migration 00016), so a
 * mistake here is a defence-in-depth failure, not a data breach.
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
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new AuthError("Not authenticated");
  return user;
}

async function loadCaller(): Promise<Caller> {
  const user = await requireUser();
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const { data: memberships } = await supabase
    .from("clinic_staff")
    .select("clinic_id, is_primary")
    .eq("user_id", user.id)
    .order("is_primary", { ascending: false });

  const clinicId = memberships?.[0]?.clinic_id ?? null;

  return {
    userId: user.id,
    email: user.email ?? null,
    role: profile?.role ?? "patient",
    clinicId,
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
