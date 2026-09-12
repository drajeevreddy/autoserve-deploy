import { NextResponse } from "next/server";
import { runScheduledReminders } from "@/lib/reminders";
import { isAuthorizedCronRequest, unauthorized } from "@/lib/secrets";

// ─── Cron Job: Process Scheduled Reminders ────────────────
// Scheduled by vercel.json (daily). Vercel sends
// `Authorization: Bearer $CRON_SECRET`; anything without it gets a 401.
//
// Calls the system implementation directly (not the guarded server action),
// because there is no user session in a cron invocation.

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return unauthorized();
  }

  const start = Date.now();
  try {
    const result = await runScheduledReminders();
    return NextResponse.json({
      status: 200,
      message: "Scheduled reminders processed",
      queued: result.queued,
      checked: result.checked,
      sent: result.sent,
      // New: due reminders that were NOT sent because the email provider is not
      // configured (RESEND_API_KEY / REMINDER_FROM_EMAIL unset). Kept separate
      // from `sent` so an unconfigured deployment never looks successful.
      skipped: result.skipped,
      errors: result.errors,
      durationMs: Date.now() - start,
    });
  } catch (error: any) {
    console.error("[Cron] Error processing reminders:", error);
    return NextResponse.json(
      { error: error.message || "Failed to process reminders" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  return GET(request);
}

export const runtime = "nodejs";
