import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { isAuthorizedCronRequest, unauthorized } from "@/lib/secrets";

// ─── Reminder logging endpoint ─────────────────────────────
// NOTE: nothing in the app calls this route (reminders are sent through the
// `updateReminderServerAction` / `sendAppointmentReminder` server actions), so
// it is kept only for scheduled callers and is locked behind CRON_SECRET. It
// previously accepted anonymous POSTs that wrote to activity_logs with the
// service-role key.

export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return unauthorized();
  }

  try {
    const body = await request.json();
    const { patientName, appointmentDate, appointmentTime, doctorName, channel } = body;

    if (!patientName) {
      return NextResponse.json({ error: "patientName is required" }, { status: 400 });
    }

    const db = createAdminClient();
    await db.from("activity_logs").insert([
      {
        action: `Reminder sent to ${patientName} for ${appointmentDate || "—"} at ${appointmentTime?.slice(0, 5) || "—"} with ${doctorName || "—"} via ${channel || "both"}`,
        resource_type: "reminder",
        created_at: new Date().toISOString(),
      },
    ]);

    return NextResponse.json({
      success: true,
      delivered: false,
      reason: "logging_only",
      smsSent: false,
      emailSent: false,
      message: `Reminder logged for ${patientName} — nothing was sent (this route only writes an audit row)`,
    });
  } catch (error: any) {
    console.error("Send reminder error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to send reminder" },
      { status: 500 }
    );
  }
}
