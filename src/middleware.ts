import { updateSession } from "@/lib/supabase/middleware";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Default-deny routing: every path requires a session unless it is explicitly
 * listed here. The previous version did the opposite (a protected-route list),
 * which meant /pharmacy, /reminders, /history, /compare, /queue-board, /kiosk
 * and /doctors/schedule were served to anonymous visitors - and the server
 * actions they import ran with the service-role key.
 *
 * /api/* is excluded from this matcher on purpose: those handlers authenticate
 * themselves (CRON_SECRET, or a session via @/lib/auth) and must be able to
 * return a real 401 rather than a login redirect.
 */
const PUBLIC_PREFIXES = [
  "/auth", // login / signup / verify / forgot-password / reset-password / callback
  "/portal", // patient portal; its data actions require a session
  "/robots.txt",
  "/sitemap.xml",
  "/favicon.ico",
];

function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname === `${prefix}.txt` || pathname === `${prefix}.xml`
  );
}

export async function middleware(request: NextRequest) {
  const { supabaseResponse, user } = await updateSession(request);
  const { pathname } = request.nextUrl;

  // Root: send people to the right place.
  if (pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = user ? "/dashboard" : "/auth/login";
    return NextResponse.redirect(url);
  }

  // Signed-in users have no business on the auth screens.
  if (user && pathname.startsWith("/auth") && !pathname.startsWith("/auth/callback")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!user && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/login";
    url.search = "";
    url.searchParams.set("redirect", pathname);
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    /*
     * Everything except _next static assets, the image optimizer, favicon and
     * the API routes (which authenticate themselves).
     */
    "/((?!_next/static|_next/image|favicon.ico|api).*)",
  ],
};
