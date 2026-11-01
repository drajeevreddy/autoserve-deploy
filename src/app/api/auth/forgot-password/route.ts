import { NextResponse } from "next/server";
import { createPasswordResetToken } from "@/lib/db/session";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { clientIp, rateLimitReached } from "@/lib/rate-limit";

/**
 * Start a password reset. Always answers 200 so the endpoint cannot be used to
 * discover which email addresses have accounts.
 */
export async function POST(request: Request) {
  if (rateLimitReached(`forgot:${clientIp(request)}`, 5, 60 * 60 * 1000)) {
    // Same shape as success so the limiter cannot be used to probe either.
    return NextResponse.json({ ok: true });
  }

  const body = await request.json().catch(() => null);
  const email = String(body?.email || "").trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "Email is required" }, { status: 400 });

  const token = await createPasswordResetToken(email);
  if (!token) return NextResponse.json({ ok: true });

  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
  const resetUrl = `${origin}/auth/reset-password?token=${token}`;

  if (isEmailConfigured()) {
    await sendEmail({
      to: email,
      subject: "Reset your DocCare password",
      text: `Open this link to choose a new password (valid for 1 hour):\n\n${resetUrl}\n\nIf you did not ask for this, ignore this email.`,
    });
    return NextResponse.json({ ok: true });
  }

  console.warn("Password reset link (email not configured):", resetUrl);
  // Until the clinic has a mail provider, surface the link to the operator
  // instead of silently swallowing it.
  if (process.env.AUTH_SHOW_RESET_LINK === "true") {
    return NextResponse.json({ ok: true, resetUrl });
  }
  return NextResponse.json({ ok: true });
}
