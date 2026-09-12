import { createAdminClient } from "@/lib/supabase/server";

/**
 * Scheduled-reminder processor.
 *
 * This is the ONE place the service-role client is still used, because it runs
 * unattended from a Vercel cron job where there is no user session. It is safe
 * only when every caller is authenticated and authorized first:
 *
 *   - GET/POST /api/cron/process-reminders  -> requires CRON_SECRET (constant-time)
 *   - the "Run Now" button in /settings      -> requireClinicAdmin() first
 *
 * Never import this from a module that is reachable without a session.
 */

type ReminderConfig = {
  enabled: boolean;
  default_channel: string;
  first_reminder_hours: number;
  second_reminder_hours: number;
  clinic_id?: string | null;
};

const DEFAULT_CONFIG: ReminderConfig = {
  enabled: false,
  default_channel: "both",
  first_reminder_hours: 24,
  second_reminder_hours: 1,
};

export async function runScheduledReminders() {
  const db = createAdminClient();
  const now = new Date();
  const nowStr = now.toISOString();
  const horizon = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString().split("T")[0];
  let sent = 0;
  let errors = 0;
  let queued = 0;

  const { data: configRow } = await db
    .from("auto_reminder_config")
    .select("enabled, default_channel, first_reminder_hours, second_reminder_hours, clinic_id")
    .limit(1)
    .maybeSingle();
  const config: ReminderConfig = configRow ?? DEFAULT_CONFIG;

  // Step 1: queue reminders for upcoming appointments that have none yet
  if (config.enabled) {
    const today = now.toISOString().split("T")[0];
    const { data: upcoming } = await db
      .from("appointments")
      .select("id, appointment_date, appointment_time")
      .gte("appointment_date", today)
      .lte("appointment_date", horizon)
      .in("status", ["scheduled", "checked_in"])
      .order("appointment_date", { ascending: true })
      .limit(100);

    for (const apt of upcoming || []) {
      try {
        const { data: existing } = await db
          .from("scheduled_reminders")
          .select("id")
          .eq("appointment_id", apt.id)
          .maybeSingle();
        if (existing) continue;

        const apptAt = new Date(`${apt.appointment_date}T${apt.appointment_time || "09:00"}`);
        const firstAt = new Date(apptAt.getTime() - config.first_reminder_hours * 3600_000);
        const secondAt =
          config.second_reminder_hours > 0
            ? new Date(apptAt.getTime() - config.second_reminder_hours * 3600_000)
            : null;

        await db.from("scheduled_reminders").insert([
          {
            appointment_id: apt.id,
            first_reminder_scheduled_at: firstAt.toISOString(),
            second_reminder_scheduled_at: secondAt?.toISOString() || null,
            channel: config.default_channel,
            status: "pending",
          },
        ]);
        queued++;
      } catch {
        // already-queued rows are fine
      }
    }
  }

  // Step 2: send the reminders that are due
  const { data: pending, error: fetchError } = await db
    .from("scheduled_reminders")
    .select("*, appointments(patient_name, appointment_date, appointment_time, doctor_name, clinic_id)")
    .in("status", ["pending", "first_sent"])
    .lte("first_reminder_scheduled_at", nowStr)
    .limit(50);
  if (fetchError) throw fetchError;

  const { data: secondDue } = await db
    .from("scheduled_reminders")
    .select("*, appointments(patient_name, appointment_date, appointment_time, doctor_name, clinic_id)")
    .eq("status", "first_sent")
    .lte("second_reminder_scheduled_at", nowStr)
    .limit(50);

  const seen = new Set<string>();
  for (const item of [...(pending || []), ...(secondDue || [])]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);

    try {
      const apt = (item as any).appointments;
      if (!apt) continue;

      const firstIsDue =
        item.first_reminder_scheduled_at &&
        new Date(item.first_reminder_scheduled_at) <= now &&
        !item.first_reminder_sent_at;
      const secondIsDue =
        item.second_reminder_scheduled_at &&
        new Date(item.second_reminder_scheduled_at) <= now &&
        !item.second_reminder_sent_at;
      if (!firstIsDue && !secondIsDue) continue;

      const label = firstIsDue ? "first" : "second";
      const channel = item.channel || "both";

      await db.from("activity_logs").insert([
        {
          action: `Reminder sent to ${apt.patient_name} for ${apt.appointment_date} at ${apt.appointment_time?.slice(0, 5)} with ${apt.doctor_name} via ${channel} [Auto-reminder (${label})]`,
          resource_type: "reminder",
          // Stamp the tenant: the service role has no session, so the
          // before-insert trigger cannot derive it.
          clinic_id: apt.clinic_id ?? null,
          created_at: nowStr,
        },
      ]);

      const updates: Record<string, any> = {};
      if (firstIsDue) {
        updates.first_reminder_sent_at = nowStr;
        updates.status = item.second_reminder_scheduled_at ? "first_sent" : "both_sent";
      }
      if (secondIsDue) {
        updates.second_reminder_sent_at = nowStr;
        updates.status = "both_sent";
      }
      if (Object.keys(updates).length) {
        await db.from("scheduled_reminders").update(updates).eq("id", item.id);
        sent++;
      }
    } catch (err) {
      console.error("Error processing scheduled reminder:", err);
      errors++;
    }
  }

  if (queued > 0 || sent > 0 || errors > 0) {
    await db.from("auto_reminder_logs").insert([
      {
        processed_at: nowStr,
        reminders_queued: queued,
        reminders_sent: sent,
        errors,
        details: { checkedItems: seen.size },
        clinic_id: config.clinic_id ?? null,
      },
    ]);
  }

  return { queued, checked: seen.size, sent, errors };
}
