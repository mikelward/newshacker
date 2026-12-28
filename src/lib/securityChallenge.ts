// Detects Vercel Security Checkpoint (or similar browser security challenge)
// responses returned on same-origin `/api/*` fetches.
//
// When a PWA service worker serves `/index.html` from precache, the browser
// never hits the origin on navigation, so it never receives or solves a
// top-level security challenge page. Subsequent `/api/*` calls bypass the
// navigation fallback and receive HTTP 429 with `x-vercel-mitigated: challenge`
// and an HTML challenge body. Detecting that lets the UI tell the reader what
// happened and offer a Reload instead of a doomed Retry or generic error.
export const SECURITY_CHALLENGE_MESSAGE =
  'Blocked by a security check. Reload the page to continue.';

export class SecurityChallengeError extends Error {
  constructor(message = SECURITY_CHALLENGE_MESSAGE) {
    super(message);
    this.name = 'SecurityChallengeError';
  }
}

export function isSecurityChallengeResponse(res: Response): boolean {
  const mitigated = res.headers?.get('x-vercel-mitigated');
  if (mitigated?.toLowerCase() === 'challenge') return true;
  // Defense-in-depth: our own API routes return JSON on 429 (e.g. summary rate
  // limiting), whereas an edge security checkpoint returns an HTML challenge
  // page on 429.
  if (res.status === 429) {
    const contentType = res.headers?.get('content-type') ?? '';
    if (contentType.toLowerCase().includes('text/html')) return true;
  }
  return false;
}

export function isSecurityChallengeError(
  err: unknown,
): err is SecurityChallengeError {
  return err instanceof SecurityChallengeError;
}

// Unregisters active service workers before reloading so the browser hits the
// origin directly instead of re-serving precached `/index.html` via Workbox's
// navigateFallback. Once the browser clears the security checkpoint and boots
// the page, registerSW.js automatically re-registers the service worker.
export async function reloadForSecurityChallenge(): Promise<void> {
  if (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof navigator.serviceWorker?.getRegistrations === 'function'
  ) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    } catch (err) {
      // Best-effort: if unregistering fails (e.g. restricted webview),
      // still reload so the browser can attempt a fresh navigation.
      console.debug(
        'Failed to unregister service worker before security-challenge reload:',
        err,
      );
    }
  }
  window.location.reload();
}
