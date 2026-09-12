/**
 * Outbound email delivery.
 *
 * The only provider wired up today is Resend (https://resend.com), called over
 * the built-in `fetch` so no new npm dependency is required.
 *
 * ⚠️  SUB-PROCESSOR CHANGE  ⚠️
 * Turning this on in production means patient data — the patient's email
 * address and, in the message body, their name — leaves the system and is
 * processed by Resend (and any sub-processors it uses). That makes Resend a
 * sub-processor: a signed Data Processing Agreement (DPA) is REQUIRED before any
 * real patient email is sent, and the clinic's privacy notice / patient consent
 * should name the provider. Until that paperwork is in place, leave the env vars
 * below unset so `isEmailConfigured()` returns false and callers record an
 * honest "NOT SENT (email not configured)" instead of a false success.
 *
 * Required env vars:
 *   - RESEND_API_KEY       — provider API key
 *   - REMINDER_FROM_EMAIL  — verified From: address (e.g. reminders@clinic.tld)
 */

export type SendEmailParams = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export type SendEmailResult =
  | { ok: true; id: string }
  | {
      ok: false;
      reason: "not_configured" | "provider_error" | "network_error";
      detail?: string;
    };

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * True only when both env vars needed to send are present. Callers use this to
 * tell "we never tried / cannot try" (`not_configured`) apart from a real
 * provider failure, so a missing key can never be reported as a successful send.
 */
export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.REMINDER_FROM_EMAIL);
}

/**
 * Send a single transactional email via Resend.
 *
 * Never throws for a provider/network failure — it returns a discriminated
 * result and lets the caller decide what to record. The 10s AbortController
 * timeout keeps a hanging provider from stalling an unattended cron run.
 */
export async function sendEmail({
  to,
  subject,
  text,
  html,
}: SendEmailParams): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.REMINDER_FROM_EMAIL;
  if (!apiKey || !from) {
    return { ok: false, reason: "not_configured" };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to,
        subject,
        text,
        ...(html ? { html } : {}),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      // Drain the body for diagnostics; the provider never echoes the API key.
      const detail = await response.text().catch(() => "");
      return {
        ok: false,
        reason: "provider_error",
        detail: detail || `HTTP ${response.status}`,
      };
    }

    const data = (await response.json().catch(() => null)) as { id?: string } | null;
    return { ok: true, id: data?.id ?? "" };
  } catch (error) {
    // Aborts (timeout) and DNS/TLS/socket failures land here.
    return {
      ok: false,
      reason: "network_error",
      detail: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}
