import { timingSafeEqual } from "crypto";

/**
 * Constant-time check of the `Authorization: Bearer <CRON_SECRET>` header that
 * Vercel attaches to scheduled cron invocations. Fails closed when CRON_SECRET
 * is not configured, so an unset env var can never leave the job world-callable.
 */
export function isAuthorizedCronRequest(request: Request): boolean {
  const expected = process.env.CRON_SECRET;
  if (!expected) return false;

  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!provided) return false;

  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** JSON 401 used by the hardened route handlers. */
export function unauthorized(message = "Unauthorized") {
  return new Response(JSON.stringify({ error: message }), {
    status: 401,
    headers: { "content-type": "application/json" },
  });
}
