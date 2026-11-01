import { NextResponse } from "next/server";
import { createSession, verifyCredentials } from "@/lib/db/session";
import { clientIp, rateLimitReached } from "@/lib/rate-limit";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 20;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const email = String(body?.email || "").trim();
  const password = String(body?.password || "");

  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  }

  const ip = clientIp(request);
  if (rateLimitReached(`login:${ip}`, MAX_ATTEMPTS, WINDOW_MS)) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  try {
    const user = await verifyCredentials(email, password);
    if (!user) {
      return NextResponse.json({ error: "Invalid login credentials" }, { status: 401 });
    }
    if (user.banned_until && new Date(user.banned_until) > new Date()) {
      return NextResponse.json({ error: "This account is disabled" }, { status: 403 });
    }

    await createSession(user.id, request.headers.get("user-agent"));
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Login failed:", error);
    return NextResponse.json({ error: "Could not sign in. Please try again." }, { status: 500 });
  }
}
