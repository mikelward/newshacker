import { useCallback, useEffect, useMemo } from 'react';
import {
  defaultShouldDehydrateQuery,
  useQuery,
  useQueryClient,
  type Query,
} from '@tanstack/react-query';
import { trackedFetch } from '../lib/networkStatus';
import { noteCloudSyncAuthChange } from '../lib/cloudSync';
import {
  SecurityChallengeError,
  isSecurityChallengeResponse,
} from '../lib/securityChallenge';
import {
  getSignInMemory,
  recordSignIn,
  setSignInMemory,
  subscribeSignInElsewhere,
} from '../lib/signInMemory';

export interface AuthUser {
  username: string;
}

export const ME_QUERY_KEY = ['me'] as const;

// Dehydration predicate for the app's PersistQueryClientProvider (wired in
// main.tsx). React Query only persists *successful* queries by default, but
// the `['me']` auth query deliberately enters an *error* state — while
// keeping the last known-good user in memory — when /api/me fails
// ambiguously (see fetchMe). Without overriding this, the next throttled
// snapshot would drop `['me']` from IndexedDB, so a reload inside the same
// offline/app-update window would boot back to anonymous even though the
// user is still signed in. Keep a data-bearing `['me']` query in the
// snapshot regardless of status; React Query restores it (status stays
// 'error', data preserved) and the refetch triggers re-confirm it. A
// logged-out `['me']` (data === null) still rides the default path.
export function shouldDehydrateAppQuery(query: Query): boolean {
  // Comment bodies persist to disk only for pinned stories. The pin
  // machinery (pinnedQueryRetention.ts) locks every pinned-relevant
  // query — roots, summaries, and comments including nested replies —
  // at gcTime Infinity, so that lock IS the membership test here. The
  // general 7-day comment cache stays in memory for the session (thread
  // re-opens within a sitting still hydrate instantly), but stops
  // accumulating in the persisted blob: a long-lived profile had grown
  // ~7,000 comment queries / ~7 MB there, and boot must read, parse,
  // and hydrate all of it before the first query may resolve — the
  // measured slow-open cost on reloads — while every snapshot
  // re-serialized it once per second of cache activity. Unpinned
  // comments lost across a restart are re-fetched through the normal
  // batch path (and usually answered by the service worker's HTTP
  // cache), which is the cheap side of that trade. Unpinning doesn't
  // immediately un-persist: the lock is deliberately monotonic (see
  // pinnedQueryRetention.ts on why unpin doesn't lower gcTime), so an
  // unpinned story's comments keep persisting until the next reload
  // reseats them at the default gcTime — bounded by one session's pins,
  // and never worse than the persist-everything behavior this replaced.
  if (query.queryKey[0] === 'comment') {
    return (
      query.gcTime === Number.POSITIVE_INFINITY &&
      defaultShouldDehydrateQuery(query)
    );
  }
  if (defaultShouldDehydrateQuery(query)) return true;
  return query.queryKey[0] === ME_QUERY_KEY[0] && query.state.data != null;
}

export class LoginError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'LoginError';
    this.status = status;
  }
}

// Raised when /api/me couldn't give us a trustworthy answer (offline,
// deploy-window 5xx, a service-worker error page). Distinct from a real
// 401, which is the origin's own proof that the caller is signed out.
export class AuthUnavailableError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'AuthUnavailableError';
    this.status = status;
  }
}

async function fetchMe(signal?: AbortSignal): Promise<AuthUser | null> {
  let res: Response;
  try {
    res = await trackedFetch('/api/me', { signal });
  } catch (err) {
    // Offline / transient network failure. The request never reached our
    // origin, so this is NOT proof the user is logged out — throw so React
    // Query keeps the last known-good (persisted) auth state instead of
    // blanking a signed-in user to anonymous the moment one request fails
    // (e.g. mid service-worker update). The `refetch*` wiring in useAuth
    // re-checks in the background once connectivity is back.
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new AuthUnavailableError(
      err instanceof Error ? err.message : 'Could not reach /api/me',
    );
  }
  // Only a 401 from our own origin is proof of "signed out" — the session
  // cookie is absent or invalid (see api/me.ts, which has no upstream
  // dependency and can't 5xx from one). Return null so the logged-out state
  // is recorded and not retried.
  if (res.status === 401) return null;
  // Any other non-OK status is ambiguous — a deploy-window 5xx, a proxy
  // 502/503, a stale SW error page. Throw to preserve the last-good state
  // rather than logging the user out on it.
  if (!res.ok) {
    throw new AuthUnavailableError(`/api/me returned ${res.status}`, res.status);
  }
  const body = (await res.json().catch(() => null)) as Partial<AuthUser> | null;
  if (!body || typeof body.username !== 'string') {
    throw new AuthUnavailableError('/api/me returned an unexpected body');
  }
  return { username: body.username };
}

async function postLogin(username: string, password: string): Promise<AuthUser> {
  const res = await trackedFetch('/api/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (isSecurityChallengeResponse(res)) throw new SecurityChallengeError();
  if (res.status === 401) {
    throw new LoginError('Incorrect username or password.', 401);
  }
  if (!res.ok) {
    let message = 'Login failed.';
    try {
      const body = (await res.json()) as { error?: string };
      if (body && typeof body.error === 'string') message = body.error;
    } catch {
      // keep default
    }
    throw new LoginError(message, res.status);
  }
  return (await res.json()) as AuthUser;
}

async function postLogout(): Promise<void> {
  try {
    await trackedFetch('/api/logout', { method: 'POST' });
  } catch {
    // Best-effort: if the call fails we still clear local state so the
    // user isn't stuck "logged in" on the client.
  }
}

export function useAuth() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: async ({ signal }) => {
      const user = await fetchMe(signal);
      // An aborted check lost to a login or logout that already recorded
      // the newer answer.
      if (signal.aborted) return user;
      if (user) {
        setSignInMemory('in');
      } else if (
        getSignInMemory() === null &&
        client.getQueryData<AuthUser | null>(ME_QUERY_KEY)
      ) {
        // Signed in before this browser kept the record, and now isn't.
        setSignInMemory('in');
      }
      return user;
    },
    // A 30-day session cookie means the answer rarely changes within a
    // browsing session, so serve it fresh for an hour. But DO re-check in
    // the background when the tab regains focus or the device reconnects:
    // that's how we notice a session that expired while the tab was away,
    // and how a logged-in state that a transient boot-time failure couldn't
    // confirm recovers on its own instead of sitting stuck as anonymous.
    // Both refetch triggers are stale-gated by staleTime, so they fire at
    // most once an hour — no per-focus request storm.
    staleTime: 60 * 60 * 1000,
    // No retry here: a failed /api/me leaves the query in an error state but
    // React Query keeps the last known-good (persisted) data, so a signed-in
    // user stays signed in through a transient failure (see fetchMe, which
    // throws rather than returning null on ambiguous failures). Recovery
    // comes from the refetch triggers above — in particular
    // refetchOnReconnect, which fires when the connectivity tracker's
    // recovery probe restores onlineManager after the blip that caused the
    // failure — the same "lean on reconnect, not retry" shape the feed uses.
    retry: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const login = useCallback(
    async (username: string, password: string): Promise<AuthUser> => {
      const user = await postLogin(username, password);
      // Cancel any in-flight /api/me refetch (a focus/reconnect background
      // refresh) before writing the authoritative result. Otherwise a
      // refetch that started while logged out could resolve to null *after*
      // this and clobber the just-signed-in user back to anonymous.
      await client.cancelQueries({ queryKey: ME_QUERY_KEY });
      client.setQueryData(ME_QUERY_KEY, user);
      recordSignIn();
      // The cookie just changed identity. Cloud sync's boot-primed
      // `/api/sync` response was fetched with the *previous* one, so it
      // can't be attributed to this user — tell it to discard the prime
      // before the runtime for this account starts and consumes it.
      noteCloudSyncAuthChange();
      return user;
    },
    [client],
  );

  const logout = useCallback(async (): Promise<void> => {
    // First, so a sign-out check landing mid-request knows it was asked for.
    setSignInMemory('out');
    await postLogout();
    // Same race, inverted: a background /api/me refetch in flight when the
    // user taps Log out could resolve to `{ username }` after we clear the
    // cache and resurrect the signed-in UI even though the cookie is gone.
    // Cancel it (aborts the fetch and drops its result) before writing null.
    await client.cancelQueries({ queryKey: ME_QUERY_KEY });
    // Again: a check that finished during the logout request said "signed in".
    setSignInMemory('out');
    client.setQueryData(ME_QUERY_KEY, null);
    // Same reason as login: the cookie is gone, so a primed response
    // fetched under it belongs to nobody who is signed in now.
    noteCloudSyncAuthChange();
  }, [client]);

  return useMemo(
    () => ({
      user: query.data ?? null,
      isLoading: query.isLoading,
      isAuthenticated: !!query.data,
      // The server said so, as opposed to not having been able to ask.
      isSignedOut: query.isSuccess && !query.data,
      login,
      logout,
    }),
    [query.data, query.isLoading, query.isSuccess, login, logout],
  );
}

// Another tab signing in makes this tab's "signed out" answer wrong, and it
// would otherwise count as fresh for an hour. Drop it, so nothing acts on it
// while we ask again. Mount once.
export function useRecheckAuthOnSignInElsewhere(): void {
  const client = useQueryClient();
  useEffect(
    () =>
      subscribeSignInElsewhere(() => {
        if (client.getQueryData<AuthUser | null>(ME_QUERY_KEY)) {
          // Signed in here too, but it may now be a different account.
          void client.invalidateQueries({ queryKey: ME_QUERY_KEY });
        } else {
          void client.resetQueries({ queryKey: ME_QUERY_KEY });
        }
      }),
    [client],
  );
}

export { fetchMe as _fetchMeForTests, postLogin as _postLoginForTests };
