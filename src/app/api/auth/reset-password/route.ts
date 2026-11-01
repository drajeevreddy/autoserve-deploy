import { NextResponse } from "next/server";
import { resetPasswordWithToken } from "@/lib/db/session";
import { passwordProblems } from "@/lib/password";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const token = String(body?.token || "");
  const password = String(body?.password || "");

  if (!token || !password) {
    return NextResponse.json({ error: "Token and password are required" }, { status: 400 });
  }
  const problems = passwordProblems(password);
  if (problems.length) {
    return NextResponse.json({ error: `Password requirements not met: ${problems.join("; ")}` }, { status: 400 });
  }

  const ok = await resetPasswordWithToken(token, password);
  if (!ok) {
    return NextResponse.json({ error: "This reset link is invalid or has expired" }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
