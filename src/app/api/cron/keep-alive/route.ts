import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { isAuthorizedCronRequest, unauthorized } from "@/lib/secrets";

// ─── Cron Job: Supabase Keep-Alive ────────────────────────
// Pings Supabase so a free-tier project is not paused.
// Scheduled by vercel.json; Vercel sends `Authorization: Bearer $CRON_SECRET`.
//
// This is a privileged, unattended job, so it is the one place the service-role
// client is used without a caller to authorize - the CRON_SECRET is the
// authorization. It fails closed (401) when CRON_SECRET is unset.

export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return unauthorized();
  }

  try {
    const supabase = createAdminClient();
    const start = Date.now();

    const { error } = await supabase
      .from("patients")
      .select("id", { count: "exact", head: true })
      .limit(1);

    if (error) {
      console.warn("[KeepAlive] Query warning:", error.message);
    }

    return NextResponse.json({
      status: "ok",
      supabase: true,
      latencyMs: Date.now() - start,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("[KeepAlive] Failed:", error.message);
    return NextResponse.json({ status: "error", message: error.message }, { status: 500 });
  }
}

export const runtime = "nodejs";
