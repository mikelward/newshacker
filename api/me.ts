// GET /api/me — returns `{ username }` when the caller has a valid
// `hn_session` cookie, 401 otherwise.
//
// "Valid" means the cookie carries the signature /api/login issued with
// it (see verifiedSessionValue below), so a cookie typed into devtools
// reads as signed out. We do NOT round-trip to news.ycombinator.com:
// any downstream HN request that uses the cookie fails with HN's own
// auth error if HN has since revoked the session. This keeps the
// boot-time auth check free of an external dependency.

import { createHmac, timingSafeEqual } from 'node:crypto';

const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? 'hn_session';

// Mirrors the validator in api/login.ts — usernames are letters, digits,
// dashes, underscores; 2–32 chars.
const HN_USERNAME_RE = /^[a-zA-Z0-9_-]{2,32}$/;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, no-store',
    },
  });
}

// Parse a `Cookie:` header value into a name → value map. Values are URL
// decoded to reverse the `encodeURIComponent` we apply at Set-Cookie
// time. Non-spec cookies (no `=`) are ignored.
export function parseCookieHeader(header: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const raw of header.split(';')) {
    const part = raw.trim();
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(value);
    } catch {
      out[name] = value;
    }
  }
  return out;
}

export function usernameFromSessionValue(value: string | undefined): string | null {
  if (!value) return null;
  const amp = value.indexOf('&');
  const candidate = amp === -1 ? value : value.slice(0, amp);
  return HN_USERNAME_RE.test(candidate) ? candidate : null;
}

const LOG_TAG = 'api/me';

// --- Signed session cookie -------------------------------------------------
// /api/login issues `hn_session` (the raw HN cookie value, which the HN-proxy
// endpoints forward to news.ycombinator.com unchanged) alongside
// `hn_session_sig`, an HMAC-SHA256 of that value keyed by SESSION_SECRET.
// Anyone can type a cookie into devtools, but only the server can produce a
// matching signature, so a session is trusted only when the two agree.
// Unsigned or mis-signed cookies read as signed out.
//
// Duplicated in api/login.ts, api/me.ts, api/sync.ts, api/connect-token.ts and
// api/admin-telemetry-action.ts (Vercel drops cross-file api/ imports; see
// api/imports.test.ts). Keep the copies in sync.
const SESSION_SIG_COOKIE_NAME = `${SESSION_COOKIE_NAME}_sig`;
const SESSION_SIG_CONTEXT = 'newshacker-session-v1:';
// Used only when SESSION_SECRET is unset in local dev / tests (the same modes
// isOpenCronAccessAllowed in api/warm-summaries.ts treats as dev), so login
// works out of the box there. Never used in production or preview.
const DEV_SESSION_SECRET = 'newshacker-dev-only-session-secret';

function isDevSessionSecretAllowed(): boolean {
  return (
    process.env.NODE_ENV === 'development' ||
    process.env.NODE_ENV === 'test' ||
    process.env.VERCEL_ENV === 'development'
  );
}

// The signing key, or null when none is configured in a deployed
// environment — in which case every cookie-based session fails closed.
function sessionSecret(): string | null {
  const secret = process.env.SESSION_SECRET;
  if (secret) return secret;
  if (isDevSessionSecretAllowed()) return DEV_SESSION_SECRET;
  console.error(
    `[${LOG_TAG}] SESSION_SECRET is not set; treating every session cookie as signed out`,
  );
  return null;
}

function signSessionValue(value: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(SESSION_SIG_CONTEXT + value)
    .digest('hex');
}

// The `hn_session` value when its signature checks out, else null.
// Constant-time compare so the signature can't be guessed byte by byte.
function verifiedSessionValue(cookies: Record<string, string>): string | null {
  const value = cookies[SESSION_COOKIE_NAME];
  const sig = cookies[SESSION_SIG_COOKIE_NAME];
  if (!value || !sig) return null;
  const secret = sessionSecret();
  if (!secret) return null;
  const expected = Buffer.from(signSessionValue(value, secret), 'utf8');
  const given = Buffer.from(sig, 'utf8');
  if (given.length !== expected.length) return null;
  return timingSafeEqual(given, expected) ? value : null;
}

export async function handleMeRequest(request: Request): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return json({ error: 'Method not allowed' }, 405);
  }
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const username = usernameFromSessionValue(verifiedSessionValue(cookies) ?? undefined);
  if (!username) return json({ error: 'Not authenticated' }, 401);
  return json({ username });
}

export async function GET(request: Request): Promise<Response> {
  return handleMeRequest(request);
}
