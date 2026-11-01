import { NextResponse } from "next/server";
import { createClient } from "@/lib/db";
import { q, run } from "@/lib/db/pool";

/**
 * Serve or delete a stored patient document. Replaces
 * `supabase.storage.from(bucket).createSignedUrl()` / `.download()` / `.remove()`.
 *
 * Access is checked the same way the storage bucket policies did: the first
 * path segment is the patient id, and the caller must be able to see that
 * patient (clinic staff or the patient themself).
 */
async function authorize(path: string): Promise<boolean> {
  const patientId = path.split("/")[0];
  if (!patientId) return false;
  const db = await createClient();
  const { data } = await db.from("patients").select("id").eq("id", patientId).maybeSingle();
  return Boolean(data?.id);
}

export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") || "";
  if (!path) return NextResponse.json({ error: "Missing path" }, { status: 400 });
  if (!(await authorize(path))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const rows = await q<{ data: Buffer; mime_type: string; size_bytes: number }>(
    `SELECT data, mime_type, size_bytes FROM files WHERE path = ? LIMIT 1`,
    [path]
  );
  const row = rows[0];
  if (!row) return NextResponse.json({ error: "File not found" }, { status: 404 });

  const filename = path.split("/").pop() || "document";
  return new NextResponse(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.mime_type || "application/octet-stream",
      "Content-Length": String(row.size_bytes || row.data.length),
      "Content-Disposition": `inline; filename="${filename.replace(/"/g, "")}"`,
      "Cache-Control": "private, max-age=0, no-store",
    },
  });
}

export async function DELETE(request: Request) {
  const path = new URL(request.url).searchParams.get("path") || "";
  if (!path) return NextResponse.json({ error: "Missing path" }, { status: 400 });
  if (!(await authorize(path))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await run(`DELETE FROM files WHERE path = ?`, [path]);
  return NextResponse.json({ ok: true });
}
