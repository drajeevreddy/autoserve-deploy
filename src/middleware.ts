import { type NextRequest, NextResponse } from "next/server";

/**
 * Default-deny routing: every path requires a session unless it is explicitly
 * listed here.
 *
 * Middleware runs on the Edge runtime, where the MySQL driver is unavailable,
 * so this only checks that a session cookie exists. The cookie is verified
 * against the database by `@/lib/auth` in every page and server action.
 *
 * /api/* is excluded from this matcher on purpose: those handlers authenticate
 * themselves (CRON_SECRET, or a session via `@/lib/auth`) and must be able to
 * return a real 401 rather than a login redirect.
 */
const SESSION_COOKIE = "doccare_session";

const PUBLIC_PREFIXES = [
  "/auth", // login / signup / verify / forgot-password / reset-password / callback
  "/portal", // patient portal; its data actions require a session
  "/robots.txt",
  "/sitemap.xml",
  "/favicon.ico",
];

function isPublic(pathname: string): boolean {
  return PUBLIC_PREFIXES.some(
    (prefix) =>
      pathname === prefix ||
      pathname.startsWith(`${prefix}/`) ||
      pathname === `${prefix}.txt` ||
      pathname === `${prefix}.xml`
  );
}

export function middleware(request: NextRequest) {
  const signedIn = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const { pathname } = request.nextUrl;

  // Root: signed-in users go to the dashboard; everyone else sees the landing page.
  if (pathname === "/" && signedIn) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  // Signed-in users have no business on the auth screens.
  if (signedIn && pathname.startsWith("/auth") && !pathname.startsWith("/auth/callback")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!signedIn && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/login";
    url.search = "";
    url.searchParams.set("redirect", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next({ request });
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
