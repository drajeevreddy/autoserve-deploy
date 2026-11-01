import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "@/lib/db/session";
import { createClient } from "@/lib/db";
import { q, run } from "@/lib/db/pool";

/**
 * Serve or delete a stored patient document. Replaces
 * `supabase.storage.from(bucket).createSignedUrl()` / `.download()` / `.remove()`.
 *
 * Access is checked the same way the storage bucket policies did: the first
 * path segment is the patient id, and the caller must be able to see that
 * patient (clinic staff or the patient themself). Anonymous callers get a 401
 * before anything else happens.
 */

/** Never served inline: browsers could execute them in the app's origin. */
const INLINEABLE = ["application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp"];

async function authorize(session: SessionUser | null, path: string): Promise<boolean> {
  if (!session) return false;
  const patientId = path.split("/")[0];
  // Refuse anything that is not the canonical "<patientId>/<name>" key shape.
  if (!patientId || !/^[0-9a-fA-F-]{36}$/.test(patientId)) return false;
  const db = await createClient();
  const { data } = await db.from("patients").select("id").eq("id", patientId).maybeSingle();
  return Boolean(data?.id);
}

export async function GET(request: Request) {
  const session = await getSessionUser();
  const path = new URL(request.url).searchParams.get("path") || "";
  if (!path) return NextResponse.json({ error: "Missing path" }, { status: 400 });
  if (!(await authorize(session, path))) {
    return NextResponse.json({ error: "Not found" }, { status: session ? 404 : 401 });
  }

  const rows = await q<{ data: Buffer; mime_type: string; size_bytes: number }>(
    `SELECT data, mime_type, size_bytes FROM files WHERE path = ? LIMIT 1`,
    [path]
  );
  const row = rows[0];
  if (!row) return NextResponse.json({ error: "File not found" }, { status: 404 });

  const filename = path.split("/").pop() || "document";
  const inline = INLINEABLE.includes((row.mime_type || "").toLowerCase());
  return new NextResponse(new Uint8Array(row.data), {
    headers: {
      "Content-Type": inline ? row.mime_type : "application/octet-stream",
      "Content-Length": String(row.size_bytes || row.data.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename.replace(/[^\w.-]+/g, "_")}"`,
      "Cache-Control": "private, max-age=0, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function DELETE(request: Request) {
  const session = await getSessionUser();
  const path = new URL(request.url).searchParams.get("path") || "";
  if (!path) return NextResponse.json({ error: "Missing path" }, { status: 400 });
  if (!(await authorize(session, path))) {
    return NextResponse.json({ error: "Not found" }, { status: session ? 404 : 401 });
  }

  await run(`DELETE FROM files WHERE path = ?`, [path]);
  return NextResponse.json({ ok: true });
}
