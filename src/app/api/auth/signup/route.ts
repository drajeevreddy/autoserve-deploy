import { NextResponse } from "next/server";
import { createUserAccount } from "@/lib/db/session";
import { q } from "@/lib/db/pool";
import { passwordProblems } from "@/lib/password";
import { clientIp, rateLimitReached } from "@/lib/rate-limit";

const ALLOWED_ROLES = ["doctor", "nurse", "receptionist", "pharmacist", "lab_technician", "accountant"];

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_ALLOW_PUBLIC_SIGNUP === "false") {
    return NextResponse.json({ error: "Public signup is disabled" }, { status: 403 });
  }

  if (rateLimitReached(`signup:${clientIp(request)}`, 5, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  const fullName = String(body?.fullName || "").trim();
  const role = ALLOWED_ROLES.includes(body?.role) ? body.role : "patient";

  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  }
  const problems = passwordProblems(password);
  if (problems.length) {
    return NextResponse.json({ error: `Password requirements not met: ${problems.join("; ")}` }, { status: 400 });
  }

  const existing = await q(`SELECT id FROM users WHERE email = ? LIMIT 1`, [email]);
  if (existing.length) {
    return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
  }

  try {
    await createUserAccount({ email, password, fullName, role });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Signup failed:", error);
    return NextResponse.json({ error: "Could not create the account" }, { status: 500 });
  }
}
