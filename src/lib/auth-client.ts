"use client";

/**
 * Browser-side auth + document helpers.
 *
 * These replace the Supabase browser client: the same call sites keep working
 * (`{ error }` results, `signOut()`, uploads) but now talk to DocCare's own API
 * routes, which manage the session cookie server-side.
 */

export type ClientError = { message: string } | null;

async function post(url: string, body: unknown): Promise<{ ok: boolean; error: ClientError; data: any }> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: { message: data?.error || "Request failed" }, data };
    return { ok: true, error: null, data };
  } catch {
    return { ok: false, error: { message: "Network error. Please try again." }, data: null };
  }
}

export async function signInWithPassword(email: string, password: string) {
  return post("/api/auth/login", { email, password });
}

export async function signUp(input: { email: string; password: string; fullName?: string; role?: string }) {
  return post("/api/auth/signup", input);
}

export async function requestPasswordReset(email: string) {
  return post("/api/auth/forgot-password", { email });
}

export async function resetPassword(token: string, password: string) {
  return post("/api/auth/reset-password", { token, password });
}

export async function signOut(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
}

export type CurrentUser = { id: string; email: string; role: string; fullName: string | null } | null;

export async function getCurrentUser(): Promise<CurrentUser> {
  try {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.user ?? null;
  } catch {
    return null;
  }
}

// ─── patient documents (replaces Supabase Storage) ─────────

export async function uploadDocument(path: string, file: File): Promise<ClientError> {
  const form = new FormData();
  form.append("file", file);
  form.append("path", path);
  try {
    const res = await fetch("/api/documents/upload", { method: "POST", body: form });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { message: data?.error || "Upload failed" };
    }
    return null;
  } catch {
    return { message: "Upload failed" };
  }
}

export async function removeDocument(path: string): Promise<ClientError> {
  try {
    const res = await fetch(`/api/documents/file?path=${encodeURIComponent(path)}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { message: data?.error || "Could not delete the file" };
    }
    return null;
  } catch {
    return { message: "Could not delete the file" };
  }
}

export function documentUrl(path: string): string {
  return `/api/documents/file?path=${encodeURIComponent(path)}`;
}
