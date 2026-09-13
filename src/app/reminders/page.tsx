"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadError } from "@/components/load-error";
import { Tabs } from "@/components/ui/tabs";
import { formatDate, localDateKey } from "@/lib/utils";
import { Bell, Calendar, CheckCircle2, Clock, Mail, Send, History, Stethoscope, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { getAppointments, getAllActivityLogs, updateReminderServerAction } from "@/lib/queries";

interface Appointment {
  id: string;
  patient_name?: string;
  patients: { first_name: string; last_name: string } | null;
  appointment_date: string;
  appointment_time: string;
  doctor_name: string;
  type: string;
  status: string;
}

interface ReminderLog {
  id: string;
  action: string;
  created_at: string;
}

// Only email is implemented (see src/lib/email.ts); SMS has no provider wired
// up, so the UI must never offer it or claim a reminder went "via sms"/"via both".
const REMINDER_SENT_PREFIX = "Reminder sent to";

interface ReminderActionResult {
  success?: boolean;
  delivered?: boolean;
  reason?: string | null;
  detail?: string | null;
  patientName?: string | null;
}

function isReminderLog(log: ReminderLog) {
  return typeof log.action === "string" && log.action.startsWith("Reminder");
}

function isSentLog(action?: string | null) {
  return typeof action === "string" && action.startsWith(REMINDER_SENT_PREFIX);
}

// Turn the honest server result into an honest toast. A failed send returns a
// truthy object, so branching on the object itself used to report success for
// reminders that were never delivered.
function reportReminderOutcome(result: ReminderActionResult | null | undefined, fallbackName: string) {
  if (!result) {
    toast.error(`No response from the reminder service — a reminder to ${fallbackName} was not sent.`);
    return;
  }
  const name = result.patientName || fallbackName;
  if (result.delivered) {
    toast.success(`Reminder email sent to ${name}.`);
    return;
  }
  switch (result.reason) {
    case "not_configured":
      toast.error(`Email reminders are not configured, so nothing was sent to ${name}.`);
      break;
    case "no_email":
      toast.error(`${name} has no email on file, so nothing was sent.`);
      break;
    case "provider_error":
    case "network_error":
      toast.error(`The reminder email to ${name} could not be delivered${result.detail ? `: ${result.detail}` : "."}`);
      break;
    default:
      toast.error(`The reminder to ${name} was not sent${result.detail ? `: ${result.detail}` : "."}`);
  }
}

export default function RemindersPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [reminderLogs, setReminderLogs] = useState<ReminderLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  // Reminder audit rows include both "Reminder sent …" and "Reminder NOT SENT …"
  // actions, so fetch the wider activity feed and keep every reminder row.
  const refreshReminderLogs = () =>
    getAllActivityLogs(200).then((logs) =>
      setReminderLogs((logs as ReminderLog[]).filter(isReminderLog))
    );

  // A failed load used to fall through to the empty states ("No appointments
  // today") while two appointments sat in the database. Track the failure so the
  // page can say so and offer a retry instead of lying.
  const loadAll = useCallback(() => {
    setLoadError(false);
    setLoading(true);
    Promise.all([
      getAppointments(),
      getAllActivityLogs(200),
    ]).then(([appts, logs]) => {
      setAppointments(appts as Appointment[]);
      setReminderLogs((logs as ReminderLog[]).filter(isReminderLog));
    }).catch(() => setLoadError(true)).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const today = localDateKey();
  const upcoming = (appointments || []).filter(
    (a) => a.appointment_date >= today && (a.status === "scheduled" || a.status === "checked_in")
  ).sort((a, b) => a.appointment_date.localeCompare(b.appointment_date));

  const todayAppts = upcoming.filter((a) => a.appointment_date === today);
  const futureAppts = upcoming.filter((a) => a.appointment_date > today);

  const sentReminderLogs = reminderLogs.filter((log) => isSentLog(log.action));
  const notSentReminderLogs = reminderLogs.filter((log) => !isSentLog(log.action));
  const remindersSent = sentReminderLogs.length;

  const handleSendReminder = async (apt: Appointment) => {
    setSendingId(apt.id);
    try {
      const result = await updateReminderServerAction({
        appointmentId: apt.id,
        channel: "email",
      });
      reportReminderOutcome(result, patientName(apt));
      await refreshReminderLogs();
    } catch (err: any) {
      toast.error(err?.message || "Failed to send reminder");
    } finally {
      setSendingId(null);
    }
  };

  // Latest reminder audit row for a patient. A failed attempt is a real row, so
  // callers must check isSentLog() before showing a "Sent" badge.
  const getReminderForAppointment = (apt: Appointment): ReminderLog | undefined => {
    const name = patientName(apt);
    if (!name) return undefined;
    return reminderLogs.find((log) => log.action.includes(name));
  };

  const patientName = (apt: Appointment) =>
    apt.patient_name || (apt.patients ? `${apt.patients.first_name} ${apt.patients.last_name}` : "Unknown");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-primary">Appointment Reminders</h1>
          <p className="text-sm text-secondary">Send and manage appointment reminders for patients</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-secondary"
            title="Reminders are delivered by email only — SMS is not available."
          >
            <Mail className="h-3 w-3" /> Email only
          </span>
          <Link href="/settings?tab=reminders">
            <Button variant="outline" size="sm">
              <Bell className="h-4 w-4 mr-1" /> Settings
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-secondary">Upcoming Appointments</p>
            <Calendar className="h-4 w-4 text-accent" />
          </div>
          <p className="mt-1 text-xl font-semibold text-primary">{upcoming.length}</p>
          <p className="text-xs text-secondary mt-0.5">{todayAppts.length} today</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-secondary">Reminders Sent</p>
            <Send className="h-4 w-4 text-success" />
          </div>
          <p className="mt-1 text-xl font-semibold text-success">{remindersSent}</p>
          <p className="text-xs text-secondary mt-0.5">
            {notSentReminderLogs.length > 0 ? `${notSentReminderLogs.length} not sent` : "all time"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-secondary">Appointments Today</p>
            <Clock className="h-4 w-4 text-accent" />
          </div>
          <p className="mt-1 text-xl font-semibold text-primary">{todayAppts.length}</p>
          <p className="text-xs text-secondary mt-0.5">need reminders</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-secondary">Pending Reminders</p>
            <Bell className="h-4 w-4 text-warning" />
          </div>
          <p className="mt-1 text-xl font-semibold text-warning">{upcoming.length}</p>
          <p className="text-xs text-secondary mt-0.5">awaiting send</p>
        </div>
      </div>

      <Tabs tabs={[
        {
          id: "today",
          label: "Today",
          badge: todayAppts.length || undefined,
          content: loadError ? (
            <Card>
              <CardContent className="p-0">
                <LoadError title="Could not load today's appointments" onRetry={loadAll} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                {todayAppts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12">
                    <Calendar className="h-10 w-10 text-secondary/40 mb-3" />
                    <p className="text-sm text-secondary">No appointments today</p>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {todayAppts.map((apt) => {
                      const latestReminder = getReminderForAppointment(apt);
                      const reminderSent = isSentLog(latestReminder?.action);
                      return (
                        <div key={apt.id} className="flex items-center gap-4 px-5 py-4 hover:bg-hover/50 transition-colors">
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-light shrink-0">
                            <Stethoscope className="h-4 w-4 text-accent" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-primary">{patientName(apt)}</p>
                            <p className="text-xs text-secondary">
                              {apt.appointment_time?.slice(0,5)} &middot; {apt.doctor_name} &middot; {apt.type}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {reminderSent ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-3 py-1 text-xs font-medium text-success">
                                <CheckCircle2 className="h-3 w-3" /> Sent
                              </span>
                            ) : (
                              <>
                                {latestReminder && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-3 py-1 text-xs font-medium text-warning">
                                    <AlertTriangle className="h-3 w-3" /> Not sent
                                  </span>
                                )}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleSendReminder(apt)}
                                  loading={sendingId === apt.id}
                                  disabled={sendingId === apt.id}
                                >
                                  <Send className="h-3 w-3 mr-1" /> Send Reminder
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          ),
        },
        {
          id: "upcoming",
          label: "Upcoming",
          badge: futureAppts.length || undefined,
          content: (
            <Card>
              <CardContent className="p-0">
                {futureAppts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12">
                    <Calendar className="h-10 w-10 text-secondary/40 mb-3" />
                    <p className="text-sm text-secondary">No upcoming appointments</p>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {futureAppts.map((apt) => {
                      const latestReminder = getReminderForAppointment(apt);
                      const reminderSent = isSentLog(latestReminder?.action);
                      return (
                        <div key={apt.id} className="flex items-center gap-4 px-5 py-4 hover:bg-hover/50 transition-colors">
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-light shrink-0">
                            <Calendar className="h-4 w-4 text-accent" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-primary">{patientName(apt)}</p>
                            <p className="text-xs text-secondary">
                              {formatDate(apt.appointment_date)} at {apt.appointment_time?.slice(0,5)} &middot; {apt.doctor_name}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {reminderSent ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-3 py-1 text-xs font-medium text-success">
                                <CheckCircle2 className="h-3 w-3" /> Sent
                              </span>
                            ) : (
                              <>
                                {latestReminder && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-3 py-1 text-xs font-medium text-warning">
                                    <AlertTriangle className="h-3 w-3" /> Not sent
                                  </span>
                                )}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleSendReminder(apt)}
                                  loading={sendingId === apt.id}
                                  disabled={sendingId === apt.id}
                                >
                                  <Send className="h-3 w-3 mr-1" /> Send
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          ),
        },
        {
          id: "history",
          label: "History",
          badge: reminderLogs.length || undefined,
          content: (
            <Card>
              <CardContent className="p-0">
                {reminderLogs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12">
                    <History className="h-10 w-10 text-secondary/40 mb-3" />
                    <p className="text-sm text-secondary">No reminder activity yet</p>
                    <p className="text-xs text-secondary mt-1">Sent reminders and failed attempts will appear here</p>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {reminderLogs.map((log) => {
                      const sent = isSentLog(log.action);
                      const body = sent
                        ? log.action.slice(REMINDER_SENT_PREFIX.length)
                        : log.action.replace(/^Reminder\s+/i, "");
                      const [patient, ...rest] = body.split(" for ");
                      return (
                        <div key={log.id} className="flex items-center gap-3 px-5 py-3 hover:bg-hover/50 transition-colors">
                          <div className={`flex h-8 w-8 items-center justify-center rounded-full shrink-0 ${sent ? "bg-success/10" : "bg-warning/10"}`}>
                            {sent ? (
                              <CheckCircle2 className="h-4 w-4 text-success" />
                            ) : (
                              <AlertTriangle className="h-4 w-4 text-warning" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm text-primary">{patient}</p>
                            <p className="text-xs text-secondary">{rest.join(" for ")}</p>
                          </div>
                          <span className="text-[10px] text-secondary/60 shrink-0">
                            {log.created_at ? (() => {
                              try { return new Date(log.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
                              catch { return ""; }
                            })() : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          ),
        },
      ]} />
    </div>
  );
}
