// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleLoginRequest, signSessionValue } from './login';
import {
  handleMeRequest,
  parseCookieHeader,
  usernameFromSessionValue,
} from './me';

const TEST_SESSION_SECRET = 'test-session-secret';
function sessionCookie(value: string, secret = TEST_SESSION_SECRET): string {
  return `hn_session=${encodeURIComponent(value)}; hn_session_sig=${signSessionValue(value, secret)}`;
}

beforeEach(() => {
  vi.stubEnv('SESSION_SECRET', TEST_SESSION_SECRET);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

// Sign in through /api/login against a stubbed HN and turn its Set-Cookie
// headers into the Cookie header a browser would send back.
async function cookieFromLogin(hnCookie: string): Promise<string> {
  const fetchImpl = vi.fn(async () => {
    const headers = new Headers();
    headers.append('set-cookie', `user=${hnCookie}; Path=/; HttpOnly`);
    return new Response('', { status: 302, headers });
  });
  const res = await handleLoginRequest(
    new Request('https://newshacker.app/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'pw' }),
    }),
    { fetchImpl: fetchImpl as unknown as typeof fetch },
  );
  expect(res.status).toBe(200);
  return res.headers
    .getSetCookie()
    .map((line) => line.split(';')[0])
    .join('; ');
}

function requestWithCookie(cookie: string | null): Request {
  const headers = new Headers();
  if (cookie !== null) headers.set('cookie', cookie);
  return new Request('https://newshacker.app/api/me', {
    method: 'GET',
    headers,
  });
}

describe('parseCookieHeader', () => {
  it('returns an empty map for null/undefined/empty input', () => {
    expect(parseCookieHeader(null)).toEqual({});
    expect(parseCookieHeader(undefined)).toEqual({});
    expect(parseCookieHeader('')).toEqual({});
  });

  it('parses a single cookie', () => {
    expect(parseCookieHeader('hn_session=alice%26hash')).toEqual({
      hn_session: 'alice&hash',
    });
  });

  it('parses multiple cookies', () => {
    const cookies = parseCookieHeader('a=1; b=2; hn_session=alice%26hash');
    expect(cookies).toEqual({ a: '1', b: '2', hn_session: 'alice&hash' });
  });

  it('ignores cookies without a name or value-separator', () => {
    expect(parseCookieHeader('=value; noequals; a=1')).toEqual({ a: '1' });
  });
});

describe('usernameFromSessionValue', () => {
  it('extracts username from `alice&hash`', () => {
    expect(usernameFromSessionValue('alice&hash')).toBe('alice');
  });
  it('rejects bad values', () => {
    expect(usernameFromSessionValue('')).toBeNull();
    expect(usernameFromSessionValue(undefined)).toBeNull();
    expect(usernameFromSessionValue('a&x')).toBeNull(); // too short
  });
});

describe('handleMeRequest', () => {
  it('returns 401 when no cookie is set', async () => {
    const res = await handleMeRequest(requestWithCookie(null));
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toMatch(/no-store/);
  });

  it('returns 401 when the session cookie is absent among other cookies', async () => {
    const res = await handleMeRequest(requestWithCookie('foo=bar; baz=qux'));
    expect(res.status).toBe(401);
  });

  it('returns the username for a signed session cookie', async () => {
    const res = await handleMeRequest(
      requestWithCookie(sessionCookie('alice&hash')),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ username: 'alice' });
  });

  it('accepts the cookies /api/login issues', async () => {
    const cookie = await cookieFromLogin('alice&hash');
    const res = await handleMeRequest(requestWithCookie(cookie));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ username: 'alice' });
  });

  it('returns 401 for a hand-made cookie with no signature', async () => {
    const res = await handleMeRequest(requestWithCookie('hn_session=alice%26x'));
    expect(res.status).toBe(401);
  });

  it('returns 401 when the cookie value is swapped under a genuine signature', async () => {
    const issued = await cookieFromLogin('bob&hash');
    const swapped = issued.replace('hn_session=bob%26hash', 'hn_session=alice%26hash');
    expect(swapped).not.toBe(issued);
    const res = await handleMeRequest(requestWithCookie(swapped));
    expect(res.status).toBe(401);
  });

  it('returns 401 for a cookie signed with another key', async () => {
    const res = await handleMeRequest(
      requestWithCookie(sessionCookie('alice&hash', 'some-other-key')),
    );
    expect(res.status).toBe(401);
  });

  it('fails closed in production when SESSION_SECRET is unset', async () => {
    vi.stubEnv('SESSION_SECRET', '');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'production');
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await handleMeRequest(requestWithCookie(sessionCookie('alice&hash')));
      expect(res.status).toBe(401);
      expect(errors).toHaveBeenCalledWith(
        expect.stringContaining('SESSION_SECRET is not set'),
      );
    } finally {
      errors.mockRestore();
    }
  });

  it('works with the built-in dev key when SESSION_SECRET is unset in tests', async () => {
    vi.stubEnv('SESSION_SECRET', '');
    const cookie = await cookieFromLogin('alice&hash');
    const res = await handleMeRequest(requestWithCookie(cookie));
    expect(res.status).toBe(200);
  });

  it('returns 401 if the session cookie value is malformed', async () => {
    const res = await handleMeRequest(requestWithCookie(sessionCookie('a')));
    expect(res.status).toBe(401);
  });

  it('rejects non-GET methods with 405', async () => {
    const res = await handleMeRequest(
      new Request('https://newshacker.app/api/me', { method: 'POST' }),
    );
    expect(res.status).toBe(405);
  });
});
