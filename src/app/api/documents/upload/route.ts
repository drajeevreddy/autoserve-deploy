import { NextResponse } from "next/server";
import { requireCaller } from "@/lib/auth";
import { run } from "@/lib/db/pool";
import { clientIp, rateLimitReached } from "@/lib/rate-limit";

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

/**
 * Store a patient document. Replaces `supabase.storage.from(bucket).upload()`.
 * The object key is the same `<patientId>/<timestamp>-<filename>` path the
 * client used before, so existing `storage_path` values keep working.
 */
export async function POST(request: Request) {
  let caller;
  try {
    caller = await requireCaller();
  } catch {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  if (rateLimitReached(`upload:${clientIp(request)}`, 40, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many uploads. Try again later." }, { status: 429 });
  }

  const form = await request.formData();
  const file = form.get("file");
  const path = String(form.get("path") || "");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }
  // Object keys look like "<patientId>/<timestamp>-<name>"; reject anything
  // that could escape that convention or smuggle path segments.
  if (!path || !/^[0-9a-fA-F-]{36}\/[\w.-]+$/.test(path) || path.includes("..") || path.startsWith("/")) {
    return NextResponse.json({ error: "Invalid storage path" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File is larger than 25 MB" }, { status: 413 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  await run(
    `INSERT INTO files (path, mime_type, size_bytes, data, uploaded_by)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE mime_type = VALUES(mime_type), size_bytes = VALUES(size_bytes), data = VALUES(data), uploaded_by = VALUES(uploaded_by)`,
    [path, file.type || "application/octet-stream", bytes.length, bytes, caller.userId]
  );

  return NextResponse.json({ path });
}
