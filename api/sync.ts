// GET  /api/sync — returns the current user's synced pinned / favorite /
// hidden / done lists from Redis. 401 without a signed-in session.
// POST /api/sync — accepts a delta `{ pinned?, favorite?, hidden?, done? }`
// where each list is `Array<{ id, at, deleted? }>`. Merges per-id
// last-write-wins into the per-user Redis entry and returns the merged
// state so the client can re-align in one round trip.
//
// Identity is the HN username parsed from the hn_session cookie, trusted
// only when the cookie carries the signature /api/login issued with it
// (the same check as api/me.ts), or the owner of a bearer app token.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { Redis } from '@upstash/redis';

const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? 'hn_session';
const HN_USERNAME_RE = /^[a-zA-Z0-9_-]{2,32}$/;

const KV_KEY_PREFIX = 'newshacker:sync:';

// Keep per-list entry counts bounded. Pinned/favorite/hidden/done are all
// human-curated lists — 10k per list is a couple orders of magnitude
// above any realistic user and comfortably within Upstash's 1 MB per
// value free-tier limit (our entries are ~40–60 bytes each, so 10k ≈
// 500 KB worst case).
const MAX_ENTRIES_PER_LIST = 10_000;
// A hard ceiling on request body size to keep a rogue client from
// tying up a function. 256 KiB is generous for even a max-size delta.
const MAX_BODY_BYTES = 256 * 1024;

const LISTS = ['pinned', 'favorite', 'hidden', 'done'] as const;

// Avatar prefs are a single LWW record (not a list), so they get their
// own shape. The raw email is intentionally absent — the client only
// ever sends the SHA-256 hash, preserving today's privacy property
// that raw emails never leave the device.
type AvatarSource = 'github' | 'gravatar' | 'none';
// Matches GitHub's actual username rules (1–39 chars, alnum or
// non-adjacent hyphens). Kept inlined here rather than shared with the
// client's copy in src/lib/avatarPrefs.ts because Vercel's bundler has
// been flaky about tracing imports that cross the api/ boundary — see
// the file header comment in this file.
const AVATAR_GITHUB_USERNAME_RE =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/;
const AVATAR_HASH_HEX_RE = /^[a-f0-9]{64}$/;

export interface SyncEntry {
  id: number;
  at: number;
  deleted?: true;
}

export interface SyncAvatar {
  source: AvatarSource;
  githubUsername?: string;
  gravatarHash?: string;
  at: number;
}

// Per-user `/hot` rule. Mirrors `HotThresholds` in src/lib/hotThresholds.ts
// (intentionally duplicated — api/*.ts can't import from src/ on Vercel,
// see file header comment). Four bounded numbers + two on/off flags +
// one `at` for last-write-wins. Off (`*Enabled = false`) means that
// branch's disjunct evaluates to `false`, removing it from the OR.
export interface SyncHotThresholds {
  topEnabled: boolean;
  topScoreMin: number;
  topDescendantsMin: number;
  newEnabled: boolean;
  newVelocityMin: number;
  newDescendantsMin: number;
  at: number;
}

export interface SyncState {
  pinned: SyncEntry[];
  favorite: SyncEntry[];
  hidden: SyncEntry[];
  done: SyncEntry[];
  avatar?: SyncAvatar;
  hotThresholds?: SyncHotThresholds;
  // Server-written: when a signed-in newshacker browser last pushed (as opposed
  // to a companion app's bearer token). Reported only to companion apps, inside
  // `account` (see respondWithState).
  browserPushedAt?: number;
}

function emptyState(): SyncState {
  return { pinned: [], favorite: [], hidden: [], done: [] };
}

// Parse a Cookie header into name→value. Duplicated from api/me.ts
// deliberately — Vercel's per-file function bundler has been flaky
// about tracing shared modules outside api/, and the helper is short.
// See IMPLEMENTATION_PLAN.md § 5-infra for the planned consolidation.
function parseCookieHeader(
  header: string | null | undefined,
): Record<string, string> {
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

function usernameFromSessionValue(value: string | undefined): string | null {
  if (!value) return null;
  const amp = value.indexOf('&');
  const candidate = amp === -1 ? value : value.slice(0, amp);
  return HN_USERNAME_RE.test(candidate) ? candidate : null;
}

const LOG_TAG = 'api/sync';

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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, no-store',
    },
  });
}

function isValidEntry(x: unknown): x is SyncEntry {
  if (typeof x !== 'object' || x === null) return false;
  const e = x as Record<string, unknown>;
  if (typeof e.id !== 'number' || !Number.isSafeInteger(e.id) || e.id <= 0) {
    return false;
  }
  if (typeof e.at !== 'number' || !Number.isFinite(e.at) || e.at < 0) {
    return false;
  }
  if ('deleted' in e && e.deleted !== true && e.deleted !== undefined) {
    return false;
  }
  return true;
}

function normalizeList(value: unknown): SyncEntry[] {
  if (!Array.isArray(value)) return [];
  const out: SyncEntry[] = [];
  for (const raw of value) {
    if (!isValidEntry(raw)) continue;
    const entry: SyncEntry = { id: raw.id, at: raw.at };
    if (raw.deleted === true) entry.deleted = true;
    out.push(entry);
  }
  return out;
}

function isAvatarSource(value: unknown): value is AvatarSource {
  return (
    value === 'github' || value === 'gravatar' || value === 'none'
  );
}

function normalizeAvatar(value: unknown): SyncAvatar | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (!isAvatarSource(v.source)) return undefined;
  if (typeof v.at !== 'number' || !Number.isFinite(v.at) || v.at < 0) {
    return undefined;
  }
  const out: SyncAvatar = { source: v.source, at: v.at };
  if (
    typeof v.githubUsername === 'string' &&
    AVATAR_GITHUB_USERNAME_RE.test(v.githubUsername)
  ) {
    out.githubUsername = v.githubUsername;
  }
  if (
    typeof v.gravatarHash === 'string' &&
    AVATAR_HASH_HEX_RE.test(v.gravatarHash)
  ) {
    out.gravatarHash = v.gravatarHash;
  }
  return out;
}

// Strict validator for the singleton `hotThresholds` record. Returns
// `undefined` on any malformed input — the client always sends a
// complete record (its own client-side `sanitize` fills missing fields
// with defaults), so a partial payload from the wire is treated as
// "no record" rather than silently filled out with server-side defaults
// that might disagree with the client's defaults during a deploy skew.
//
// We don't enforce upper bounds here on purpose: the worst a misbehaving
// client can do by writing a wildly large value is empty its own `/hot`,
// and the client-side `sanitize` clamps to the slider range on read.
// Lower-bound is non-negative — `>= 0` with the new `>=` semantics is
// the "remove this gate" sentinel and there's no meaningful negative.
function normalizeHotThresholds(value: unknown): SyncHotThresholds | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const v = value as Record<string, unknown>;
  if (typeof v.topEnabled !== 'boolean') return undefined;
  if (typeof v.newEnabled !== 'boolean') return undefined;
  const numFields: Array<keyof SyncHotThresholds> = [
    'topScoreMin',
    'topDescendantsMin',
    'newVelocityMin',
    'newDescendantsMin',
  ];
  for (const k of numFields) {
    const n = v[k];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) return undefined;
  }
  if (typeof v.at !== 'number' || !Number.isFinite(v.at) || v.at < 0) {
    return undefined;
  }
  return {
    topEnabled: v.topEnabled,
    topScoreMin: Math.round(v.topScoreMin as number),
    topDescendantsMin: Math.round(v.topDescendantsMin as number),
    newEnabled: v.newEnabled,
    newVelocityMin: Math.round(v.newVelocityMin as number),
    newDescendantsMin: Math.round(v.newDescendantsMin as number),
    at: v.at,
  };
}

function normalizeState(raw: unknown): SyncState {
  if (typeof raw !== 'object' || raw === null) return emptyState();
  const obj = raw as Record<string, unknown>;
  const state: SyncState = {
    pinned: normalizeList(obj.pinned),
    favorite: normalizeList(obj.favorite),
    hidden: normalizeList(obj.hidden),
    done: normalizeList(obj.done),
  };
  const avatar = normalizeAvatar(obj.avatar);
  if (avatar) state.avatar = avatar;
  const hot = normalizeHotThresholds(obj.hotThresholds);
  if (hot) state.hotThresholds = hot;
  if (
    typeof obj.browserPushedAt === 'number' &&
    Number.isFinite(obj.browserPushedAt) &&
    obj.browserPushedAt > 0
  ) {
    state.browserPushedAt = obj.browserPushedAt;
  }
  return state;
}

// Per-id last-write-wins merge. The entry with the highest `at` for a
// given id wins, whether it's additive or a tombstone. Ties keep the
// incumbent (so repeated identical pushes are idempotent).
export function mergeEntries(
  current: SyncEntry[],
  incoming: SyncEntry[],
): SyncEntry[] {
  const byId = new Map<number, SyncEntry>();
  for (const e of current) byId.set(e.id, e);
  for (const e of incoming) {
    const existing = byId.get(e.id);
    if (!existing || e.at > existing.at) byId.set(e.id, e);
  }
  return Array.from(byId.values()).sort((a, b) => a.id - b.id);
}

// Single-record LWW for the avatar. Strictly-newer `at` wins; ties
// keep the incumbent (idempotent repeat pushes).
export function mergeAvatar(
  current: SyncAvatar | undefined,
  incoming: SyncAvatar | undefined,
): SyncAvatar | undefined {
  if (!incoming) return current;
  if (!current) return incoming;
  return incoming.at > current.at ? incoming : current;
}

// Same single-record LWW for `hotThresholds`. Ties keep the incumbent
// so a repeated identical push is idempotent.
export function mergeHotThresholds(
  current: SyncHotThresholds | undefined,
  incoming: SyncHotThresholds | undefined,
): SyncHotThresholds | undefined {
  if (!incoming) return current;
  if (!current) return incoming;
  return incoming.at > current.at ? incoming : current;
}

function capList(list: SyncEntry[]): SyncEntry[] {
  if (list.length <= MAX_ENTRIES_PER_LIST) return list;
  // When the cap bites, keep the most recent entries (highest `at`).
  return [...list]
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_ENTRIES_PER_LIST)
    .sort((a, b) => a.id - b.id);
}

export interface SyncStore {
  get(username: string): Promise<SyncState>;
  set(username: string, state: SyncState): Promise<void>;
}

let defaultStore: SyncStore | null | undefined;

function createDefaultStore(): SyncStore | null {
  const url =
    process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const redis = new Redis({ url, token });
  return {
    async get(username) {
      const raw = await redis.get<unknown>(`${KV_KEY_PREFIX}${username}`);
      if (raw == null) return emptyState();
      // Upstash returns JSON as an object when stored via its JS client,
      // and as a string when stored externally — handle both.
      const parsed = typeof raw === 'string' ? safeParse(raw) : raw;
      return normalizeState(parsed);
    },
    async set(username, state) {
      await redis.set(
        `${KV_KEY_PREFIX}${username}`,
        JSON.stringify(state),
      );
    },
  };
}

function safeParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function getDefaultStore(): SyncStore | null {
  if (defaultStore === undefined) defaultStore = createDefaultStore();
  return defaultStore;
}

/** Resolve a raw bearer app token to its owner's HN username, or null when
 * unknown/revoked. App tokens (minted by api/connect-token.ts) let a trusted
 * companion app (Readmo) act as the signed-in user server-to-server, without a
 * browser cookie — SameSite/ITP make the cross-site cookie unreliable. The
 * lookup mirrors connect-token.ts's storage: hash the raw token, read
 * `newshacker:apptoken:<hash>` → username. Duplicated here (not imported)
 * because Vercel drops cross-file api/ imports; see api/imports.test.ts. */
export type TokenResolver = (rawToken: string) => Promise<string | null>;

const APP_TOKEN_KEY_PREFIX = 'newshacker:apptoken:';
const APP_TOKEN_WIRE_PREFIX = 'nht_';

// SHA-256 hex via Web Crypto (global on Vercel Node 18+ and vitest node env).
// Kept byte-identical to connect-token.ts's sha256Hex so a token minted there
// resolves here.
async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  const t = m?.[1]?.trim();
  return t && t.startsWith(APP_TOKEN_WIRE_PREFIX) ? t : null;
}

let defaultResolver: TokenResolver | null | undefined;

function createDefaultResolver(): TokenResolver | null {
  const url =
    process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  const redis = new Redis({ url, token });
  return async (rawToken) => {
    const hash = await sha256Hex(rawToken);
    const u = await redis.get<unknown>(`${APP_TOKEN_KEY_PREFIX}${hash}`);
    const str = typeof u === 'number' ? String(u) : u;
    return typeof str === 'string' && HN_USERNAME_RE.test(str) ? str : null;
  };
}

function getDefaultResolver(): TokenResolver | null {
  if (defaultResolver === undefined) defaultResolver = createDefaultResolver();
  return defaultResolver;
}

interface Caller {
  username: string;
  via: 'cookie' | 'token';
}

/** Identify the caller: the signed `hn_session` cookie first (browser path),
 * then a `Bearer <app-token>` (companion-app path). Cookie wins when both are
 * present, so a user's own browser session is never shadowed by a stale token.
 * `'unavailable'` means the token store couldn't be read, which says nothing
 * about the token — a 401 there would tell the companion app to reconnect. */
async function authenticate(
  request: Request,
  resolveToken: TokenResolver | null,
): Promise<Caller | 'unavailable' | null> {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const fromCookie = usernameFromSessionValue(
    verifiedSessionValue(cookies) ?? undefined,
  );
  if (fromCookie) return { username: fromCookie, via: 'cookie' };
  const bearer = bearerToken(request);
  if (bearer && resolveToken) {
    try {
      const username = await resolveToken(bearer);
      return username ? { username, via: 'token' } : null;
    } catch (err) {
      logStoreFailure('token lookup', err);
      return 'unavailable';
    }
  }
  return null;
}

// The error's name only: a store client's message can carry the URL it called.
function logStoreFailure(op: string, err: unknown): void {
  console.error(
    `[${LOG_TAG}] ${op} failed: ${err instanceof Error ? err.name : 'unknown error'}`,
  );
}

/** A companion app also learns whose account its token is for and when a
 * newshacker browser last pushed, so it can show both. */
function respondWithState(state: SyncState, caller: Caller): Response {
  const { browserPushedAt, ...lists } = state;
  if (caller.via === 'cookie') return json(lists);
  return json({
    ...lists,
    account: {
      username: caller.username,
      ...(browserPushedAt ? { browserPushedAt } : {}),
    },
  });
}

export interface SyncDeps {
  // `null` = explicitly disable the shared store (used by tests); `undefined`
  // = use the lazily-initialised Upstash default.
  store?: SyncStore | null;
  // Bearer-token resolver. `null` = disable the bearer path (cookie only);
  // `undefined` = use the lazily-initialised Upstash-backed default.
  resolveToken?: TokenResolver | null;
}

export async function handleSyncRequest(
  request: Request,
  deps: SyncDeps = {},
): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const resolveToken =
    deps.resolveToken === undefined ? getDefaultResolver() : deps.resolveToken;
  const caller = await authenticate(request, resolveToken);
  if (caller === 'unavailable') {
    return json({ error: 'Sync store unavailable' }, 503);
  }
  if (!caller) return json({ error: 'Not authenticated' }, 401);
  const { username } = caller;

  const store = deps.store === undefined ? getDefaultStore() : deps.store;
  if (!store) {
    return json({ error: 'Sync is not configured' }, 503);
  }

  if (method === 'GET') {
    let state: SyncState;
    try {
      state = await store.get(username);
    } catch (err) {
      // Not an empty 200: "no lists" and "couldn't read the lists" look the
      // same to the caller, who would report a successful sync. Clients keep
      // their local state on any non-2xx.
      logStoreFailure('read', err);
      return json({ error: 'Sync store unavailable' }, 503);
    }
    return respondWithState(state, caller);
  }

  // POST — parse + validate the body, merge, store, return.
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > MAX_BODY_BYTES) {
    return json({ error: 'Body too large' }, 413);
  }
  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return json({ error: 'Invalid body' }, 400);
  }
  if (rawText.length > MAX_BODY_BYTES) {
    return json({ error: 'Body too large' }, 413);
  }
  let parsed: unknown;
  try {
    parsed = rawText ? JSON.parse(rawText) : {};
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return json({ error: 'Invalid body shape' }, 400);
  }
  const delta = parsed as Record<string, unknown>;

  let current: SyncState;
  try {
    current = await store.get(username);
  } catch (err) {
    logStoreFailure('read', err);
    return json({ error: 'Sync store unavailable' }, 503);
  }

  const merged: SyncState = emptyState();
  for (const list of LISTS) {
    const incoming = normalizeList(delta[list]);
    merged[list] = capList(mergeEntries(current[list], incoming));
  }
  const mergedAvatar = mergeAvatar(
    current.avatar,
    normalizeAvatar(delta.avatar),
  );
  if (mergedAvatar) merged.avatar = mergedAvatar;

  const mergedHot = mergeHotThresholds(
    current.hotThresholds,
    normalizeHotThresholds(delta.hotThresholds),
  );
  if (mergedHot) merged.hotThresholds = mergedHot;

  const browserPushedAt =
    caller.via === 'cookie' ? Date.now() : current.browserPushedAt;
  if (browserPushedAt) merged.browserPushedAt = browserPushedAt;

  try {
    await store.set(username, merged);
  } catch (err) {
    logStoreFailure('write', err);
    return json({ error: 'Sync store unavailable' }, 503);
  }

  return respondWithState(merged, caller);
}

export async function GET(request: Request): Promise<Response> {
  return handleSyncRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleSyncRequest(request);
}

// No `default` export: Vercel's Node runtime invokes a module's default
// export as a Node-style `(req, res) => void` handler, so the Fetch
// `Request` we expect here would arrive as an IncomingMessage and
// `request.headers.get(...)` would throw. Exporting only the named
// GET/POST methods routes this through Vercel's Web-standard handler
// path instead, matching the rest of api/ (api/me.ts, api/login.ts,
// api/logout.ts).

// Test-only exports — kept small and named with an underscore so they're
// obviously not part of the public API.
export const _internals = {
  MAX_ENTRIES_PER_LIST,
  MAX_BODY_BYTES,
  normalizeList,
  normalizeState,
  normalizeAvatar,
  normalizeHotThresholds,
  capList,
};
