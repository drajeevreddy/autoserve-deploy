import { NextResponse } from "next/server";

/**
 * Legacy Supabase OAuth callback. The hosted app uses its own email/password
 * sessions, so this simply sends visitors to the dashboard (or the login page).
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const next = searchParams.get("next") ?? "/dashboard";
  return NextResponse.redirect(`${origin}${next.startsWith("/") ? next : "/dashboard"}`);
}
