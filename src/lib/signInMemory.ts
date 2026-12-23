// Remembers whether this browser should be signed in, so a session that ends
// by itself (expired cookie, server-side sign-out) can be told apart from
// tapping Log out or never having signed in. Shared across tabs, so logging
// out in one doesn't read as an unexpected sign-out in another. Holds only
// 'in' or 'out', never who.

export const SIGN_IN_MEMORY_KEY = 'newshacker:signInExpected';
// Rewritten on every sign-in. Signing back in after a session expires leaves
// the record above at 'in', and an unchanged value tells other tabs nothing.
const LAST_SIGN_IN_KEY = 'newshacker:lastSignIn';
const CHANGE_EVENT = 'newshacker:signInExpectedChanged';

export type SignInMemory = 'in' | 'out' | null;

export function getSignInMemory(): SignInMemory {
  try {
    const value = window.localStorage.getItem(SIGN_IN_MEMORY_KEY);
    return value === 'in' || value === 'out' ? value : null;
  } catch (err) {
    // Storage blocked: the notice just never shows.
    console.debug('[signInMemory] read failed:', errorName(err));
    return null;
  }
}

export function setSignInMemory(value: 'in' | 'out'): void {
  if (getSignInMemory() === value) return;
  try {
    window.localStorage.setItem(SIGN_IN_MEMORY_KEY, value);
  } catch (err) {
    console.debug('[signInMemory] write failed:', errorName(err));
    return;
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Call after signing in. Tells other tabs to check again. */
export function recordSignIn(): void {
  try {
    // Before the record, so other tabs drop their old answer first.
    window.localStorage.setItem(LAST_SIGN_IN_KEY, String(Date.now()));
  } catch (err) {
    console.debug('[signInMemory] write failed:', errorName(err));
  }
  setSignInMemory('in');
}

export function subscribeSignInMemory(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener);
  // Fires for writes made by other tabs.
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
}

export function subscribeSignInElsewhere(listener: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (
      (e.key === LAST_SIGN_IN_KEY && e.newValue) ||
      (e.key === SIGN_IN_MEMORY_KEY && e.newValue === 'in')
    ) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

function errorName(err: unknown): string {
  return err instanceof Error ? err.name : 'unknown error';
}
