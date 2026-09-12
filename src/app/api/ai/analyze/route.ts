import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";

// ---------------------------------------------------------------------------
// PHI EGRESS — read before changing this route.
//
// What leaves the clinic's own systems: the patient's full name plus the
// clinical payload assembled by buildComparisonPrompt() below — laboratory
// results (values, units, reference ranges), vitals, the latest/previous
// diagnosis/assessment and plan, HbA1c history, and blood-sugar logs.
//
// To whom: NVIDIA Corporation's hosted NIM inference endpoint
// (https://integrate.api.nvidia.com/v1/chat/completions), running the model
// "meta/llama-3.1-70b-instruct". NVIDIA is a third-party sub-processor that
// sits outside the clinic's infrastructure. No Data Processing Agreement is
// in place with NVIDIA at the time of writing — see docs/phi-disclosure.md.
//
// Controls in force: the call is staff-only (requireStaff below), rate-limited
// per user, gated in the UI behind an explicit patient-consent acknowledgement,
// and every transmission writes a PHI-egress row to activity_logs.
// ---------------------------------------------------------------------------

// This route spends the clinic's NVIDIA key on PHI, so it is staff-only and
// rate-limited per user. The limit is per serverless instance (best effort);
// the authorization check is the real control.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 5;
const requestLog = new Map<string, number[]>();
function rateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (requestLog.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  requestLog.set(userId, recent);
  return recent.length > MAX_PER_WINDOW;
}

// NVIDIA NIM API — Llama 3.1 70B endpoint
const NVIDIA_NIM_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const MODEL_NAME = "meta/llama-3.1-70b-instruct";

const MEDICAL_GROUNDING = `You are a clinical decision-support assistant for an endocrinology clinic. Your ONLY job is to compare a patient's latest report against their previous report and highlight what changed.

STRICT RULES:
1. Only analyze the report data provided in this prompt. Do not infer, guess, or fabricate values.
2. Ground all clinical interpretation in authoritative, trusted sources: ADA Standards of Care in Diabetes, WHO guidelines, KDIGO for kidney function, ACC/AHA for cardiovascular risk, and standard laboratory reference ranges.
3. If a value is missing or not provided, state "not available" — never invent data.
4. You are NOT a general medical assistant. Do not diagnose new conditions beyond what the data supports.
5. For each changed metric, explain: what changed, direction (improved/worsened/stable), clinical significance, and which guideline supports the interpretation.
6. Always end with a clear disclaimer that this is decision-support, not a diagnosis, and the physician must make final clinical decisions.
7. Keep the response concise, structured, and clinical — no marketing language.`;

export async function POST(request: Request) {
  let caller: Awaited<ReturnType<typeof requireStaff>>;
  try {
    caller = await requireStaff();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (rateLimited(caller.userId)) {
    return NextResponse.json(
      { error: "Too many analysis requests. Please wait a minute and try again." },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const { comparisonData, patientName } = body;

    if (!comparisonData) {
      return NextResponse.json({ error: "No comparison data provided" }, { status: 400 });
    }

    // Read the NVIDIA key with the service-role client only *after* the caller
    // has been authorized above: clinic_settings is admin-only under RLS
    // precisely because it stores this secret.
    const { data: settings } = await createAdminClient()
      .from("clinic_settings")
      .select("nvidia_api_key")
      .limit(1)
      .maybeSingle();
    const apiKey = settings?.nvidia_api_key;

    if (!apiKey) {
      return NextResponse.json(
        { error: "NVIDIA API key not configured. Add it in Settings → Billing & AI." },
        { status: 400 }
      );
    }

    // Build a focused clinical summary for the model
    const prompt = buildComparisonPrompt(comparisonData, patientName);

    // Audit the egress. This runs at the moment of transmission, after the
    // caller has been authorized and the API key resolved, so the log records
    // that PHI was sent to a third-party processor. Best-effort: an audit
    // failure is reported to the server log rather than blocking clinical use,
    // but it must never be silent (a PHI transfer without a record is the
    // exact gap this row exists to close).
    try {
      const { error: auditError } = await createAdminClient()
        .from("activity_logs")
        .insert([
          {
            action: `PHI sent to AI provider (NVIDIA, model ${MODEL_NAME})`,
            resource_type: "ai_analysis",
            // Stamp the tenant and actor explicitly: the service role has no
            // session, so the before-insert trigger cannot derive them.
            clinic_id: caller.clinicId,
            user_id: caller.userId,
            created_at: new Date().toISOString(),
          },
        ]);
      if (auditError) {
        console.error("AI analysis PHI-egress audit insert failed:", auditError.message);
      }
    } catch (auditError) {
      console.error("AI analysis PHI-egress audit insert threw:", auditError);
    }

    const response = await fetch(NVIDIA_NIM_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL_NAME,
        messages: [
          { role: "system", content: MEDICAL_GROUNDING },
          { role: "user", content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 1024,
        top_p: 0.9,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("NVIDIA NIM API error:", response.status, errorText);
      return NextResponse.json(
        { error: `NVIDIA API error (${response.status}). Check your API key and try again.` },
        { status: response.status }
      );
    }

    const result = await response.json();
    const analysis = result.choices?.[0]?.message?.content || "No analysis returned.";

    return NextResponse.json({ analysis });
  } catch (error: any) {
    console.error("AI analysis error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to generate analysis" },
      { status: 500 }
    );
  }
}

function buildComparisonPrompt(data: any, patientName: string): string {
  const lines: string[] = [];

  lines.push(`PATIENT: ${patientName || "Unknown"}`);
  lines.push("");
  lines.push("=== LATEST REPORT ===");

  // Labs
  if (data.labComparison?.length) {
    lines.push("--- Laboratory Results ---");
    data.labComparison.forEach((lab: any) => {
      const latest = lab.latest;
      const prev = lab.previous;
      lines.push(`Test: ${lab.test_name}`);
      lines.push(`  Latest: ${latest?.result || "not available"} ${latest?.unit || ""} (ref: ${latest?.ref_range || "N/A"}) [${latest?.created_at?.split("T")[0] || "unknown date"}]`);
      if (prev) {
        lines.push(`  Previous: ${prev.result || "not available"} ${prev.unit || ""} (ref: ${prev.ref_range || "N/A"}) [${prev.created_at?.split("T")[0] || "unknown date"}]`);
      } else {
        lines.push(`  Previous: no prior result in 3-month window`);
      }
    });
  }

  // Latest note vitals
  const latestNote = data.latestNote;
  if (latestNote?.vitals && Object.keys(latestNote.vitals).length) {
    lines.push("--- Latest Vitals ---");
    const v = latestNote.vitals;
    if (v.bp_systolic) lines.push(`BP: ${v.bp_systolic}/${v.bp_diastolic || "N/A"}`);
    if (v.pulse) lines.push(`Pulse: ${v.pulse} bpm`);
    if (v.glucose) lines.push(`Glucose: ${v.glucose} mg/dL`);
    if (v.temperature) lines.push(`Temperature: ${v.temperature}°F`);
    if (v.oxygen_saturation) lines.push(`SpO2: ${v.oxygen_saturation}%`);
    if (v.respiratory_rate) lines.push(`Respiratory rate: ${v.respiratory_rate}`);
  }
  if (latestNote?.assessment) {
    lines.push(`Latest Diagnosis/Assessment: ${latestNote.assessment}`);
  }
  if (latestNote?.plan) {
    lines.push(`Latest Plan: ${latestNote.plan}`);
  }

  // Previous note
  const previousNote = data.previousNote;
  if (previousNote) {
    lines.push("");
    lines.push("=== PREVIOUS REPORT ===");
    if (previousNote.vitals && Object.keys(previousNote.vitals).length) {
      const v = previousNote.vitals;
      if (v.bp_systolic) lines.push(`BP: ${v.bp_systolic}/${v.bp_diastolic || "N/A"}`);
      if (v.pulse) lines.push(`Pulse: ${v.pulse} bpm`);
      if (v.glucose) lines.push(`Glucose: ${v.glucose} mg/dL`);
      if (v.temperature) lines.push(`Temperature: ${v.temperature}°F`);
      if (v.oxygen_saturation) lines.push(`SpO2: ${v.oxygen_saturation}%`);
      if (v.respiratory_rate) lines.push(`Respiratory rate: ${v.respiratory_rate}`);
    }
    if (previousNote.assessment) {
      lines.push(`Previous Diagnosis/Assessment: ${previousNote.assessment}`);
    }
    if (previousNote.plan) {
      lines.push(`Previous Plan: ${previousNote.plan}`);
    }
  }

  // HbA1c
  if (data.hba1cRecords?.length) {
    lines.push("");
    lines.push("--- HbA1c History ---");
    data.hba1cRecords.forEach((r: any) => {
      lines.push(`${r.date}: ${r.value}%`);
    });
  }

  // Blood sugar
  if (data.bloodSugarLogs?.length) {
    lines.push("");
    lines.push("--- Blood Sugar Logs ---");
    data.bloodSugarLogs.forEach((r: any) => {
      lines.push(`${r.recorded_at?.split("T")[0] || "unknown"}: ${r.value} mg/dL (${r.type})`);
    });
  }

  lines.push("");
  lines.push("=== INSTRUCTIONS ===");
  lines.push("Compare the latest vs previous report. Highlight what improved, worsened, or stayed stable. Reference relevant clinical guidelines (ADA, WHO, KDIGO, ACC/AHA). Be concise and structured.");

  return lines.join("\n");
}

export const runtime = "nodejs";
