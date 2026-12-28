// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isSecurityChallengeError,
  isSecurityChallengeResponse,
  reloadForSecurityChallenge,
  SECURITY_CHALLENGE_MESSAGE,
  SecurityChallengeError,
} from './securityChallenge';

describe('securityChallenge', () => {
  it('detects x-vercel-mitigated: challenge header', () => {
    const res = new Response('<html>challenge</html>', {
      status: 429,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'x-vercel-mitigated': 'challenge',
      },
    });
    expect(isSecurityChallengeResponse(res)).toBe(true);
  });

  it('detects 429 HTML responses even without the Vercel header', () => {
    const res = new Response('<html>Verify your browser</html>', {
      status: 429,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
    expect(isSecurityChallengeResponse(res)).toBe(true);
  });

  it('does not misclassify JSON 429 rate-limit responses', () => {
    const res = new Response(
      JSON.stringify({ error: 'Too many requests', reason: 'rate_limited' }),
      {
        status: 429,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      },
    );
    expect(isSecurityChallengeResponse(res)).toBe(false);
  });

  it('does not misclassify normal 200 or 500 responses', () => {
    expect(
      isSecurityChallengeResponse(
        new Response('[]', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    ).toBe(false);
    expect(
      isSecurityChallengeResponse(
        new Response('<html>502 Bad Gateway</html>', {
          status: 502,
          headers: { 'content-type': 'text/html' },
        }),
      ),
    ).toBe(false);
  });

  it('identifies SecurityChallengeError instances', () => {
    const err = new SecurityChallengeError();
    expect(err.name).toBe('SecurityChallengeError');
    expect(err.message).toBe(SECURITY_CHALLENGE_MESSAGE);
    expect(isSecurityChallengeError(err)).toBe(true);
    expect(isSecurityChallengeError(new Error('other'))).toBe(false);
    expect(isSecurityChallengeError(null)).toBe(false);
  });
});

describe('reloadForSecurityChallenge', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('unregisters active service workers before reloading', async () => {
    const events: string[] = [];
    const unregisterA = vi.fn(async () => {
      events.push('unregister:a');
      return true;
    });
    const unregisterB = vi.fn(async () => {
      events.push('unregister:b');
      return true;
    });
    const reload = vi.fn(() => {
      events.push('reload');
    });

    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistrations: vi.fn(async () => [
          { unregister: unregisterA },
          { unregister: unregisterB },
        ]),
      },
    });
    vi.stubGlobal('window', { location: { reload } });

    await reloadForSecurityChallenge();

    expect(unregisterA).toHaveBeenCalledOnce();
    expect(unregisterB).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
    expect(events).toEqual(['unregister:a', 'unregister:b', 'reload']);
  });

  it('still reloads if service worker unregistration throws', async () => {
    const reload = vi.fn();
    const debugSpy = vi.spyOn(console, 'debug').mockImplementation(() => {});

    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistrations: vi.fn(async () => {
          throw new Error('blocked');
        }),
      },
    });
    vi.stubGlobal('window', { location: { reload } });

    await reloadForSecurityChallenge();

    expect(reload).toHaveBeenCalledOnce();
    expect(debugSpy).toHaveBeenCalledOnce();
  });
});
