import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SyncNotice } from './SyncNotice';
import { AccountStatus } from './AccountStatus';
import { useAuth } from '../hooks/useAuth';
import { renderWithProviders } from '../test/renderUtils';
import { SIGN_IN_MEMORY_KEY } from '../lib/signInMemory';
import { startCloudSync, stopCloudSync } from '../lib/cloudSync';

function LogoutButton() {
  const { logout } = useAuth();
  return <button onClick={() => void logout()}>log out</button>;
}

function LoginButton() {
  const { login } = useAuth();
  return <button onClick={() => void login('alice', 'pw')}>log in</button>;
}

const NOTICE = /you were signed out/i;

describe('sync notice and account status', () => {
  let me: () => Response;
  let sync: () => Response;
  const signedOut = () => new Response('{}', { status: 401 });
  const signedIn = () => Response.json({ username: 'alice' });

  beforeEach(() => {
    window.localStorage.clear();
    me = signedOut;
    sync = () =>
      Response.json({ pinned: [], favorite: [], hidden: [], done: [] });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) =>
        String(input) === '/api/me'
          ? me()
          : String(input) === '/api/sync'
            ? sync()
            : new Response('{}'),
      ),
    );
  });
  afterEach(() => {
    stopCloudSync();
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  const ui = (
    <>
      <SyncNotice />
      <AccountStatus />
      <LogoutButton />
    </>
  );

  it('appears when a session ends by itself, until dismissed', async () => {
    me = signedIn;
    const { client } = renderWithProviders(ui);
    await screen.findByText('alice');
    expect(screen.queryByText(NOTICE)).toBeNull();

    me = signedOut;
    await client.refetchQueries({ queryKey: ['me'] });
    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
    expect(screen.getByText('Signed out. Sync is off.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Sign in' })[0]).toHaveAttribute(
      'href',
      '/login',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('covers a browser signed in before the record existed', async () => {
    me = signedIn;
    const { client } = renderWithProviders(ui);
    await screen.findByText('alice');
    window.localStorage.removeItem(SIGN_IN_MEMORY_KEY);
    me = signedOut;
    await client.refetchQueries({ queryKey: ['me'] });
    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
  });

  it('stays quiet after Log out, and for someone who never signed in', async () => {
    const first = renderWithProviders(ui);
    await screen.findByText('Signed out. Sync is off.');
    expect(screen.queryByText(NOTICE)).toBeNull();
    first.unmount();

    me = signedIn;
    const { client } = renderWithProviders(ui);
    await screen.findByText('alice');
    me = signedOut;
    await userEvent.click(screen.getByRole('button', { name: 'log out' }));
    await client.refetchQueries({ queryKey: ['me'] });
    await screen.findByText('Signed out. Sync is off.');
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('stays quiet when a sign-in check lands while logging out', async () => {
    me = signedIn;
    const { client } = renderWithProviders(ui);
    await screen.findByText('alice');
    const answer = globalThis.fetch;
    let finishLogout!: () => void;
    vi.stubGlobal('fetch', (input: RequestInfo | URL) =>
      String(input) === '/api/logout'
        ? new Promise<Response>((resolve) => {
            finishLogout = () => resolve(new Response('{}'));
          })
        : answer(input),
    );
    await userEvent.click(screen.getByRole('button', { name: 'log out' }));
    await client.refetchQueries({ queryKey: ['me'] });
    me = signedOut;
    finishLogout();
    await screen.findByText('Signed out. Sync is off.');
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(window.localStorage.getItem(SIGN_IN_MEMORY_KEY)).toBe('out');
  });

  it('rechecks instead of warning when another tab signs in', async () => {
    renderWithProviders(ui);
    await screen.findByText('Signed out. Sync is off.');

    let answerCheck!: (res: Response) => void;
    vi.stubGlobal(
      'fetch',
      () => new Promise<Response>((resolve) => (answerCheck = resolve)),
    );
    // What the browser does here when another tab writes the record.
    window.localStorage.setItem(SIGN_IN_MEMORY_KEY, 'in');
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: SIGN_IN_MEMORY_KEY, newValue: 'in' }),
      );
    });
    expect(screen.queryByText(NOTICE)).toBeNull();
    await waitFor(() => expect(answerCheck).toBeDefined());
    answerCheck(signedIn());
    expect(await screen.findByText('alice')).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('clears in every tab when one signs back in after expiry', async () => {
    window.localStorage.setItem(SIGN_IN_MEMORY_KEY, 'in');
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', (input: RequestInfo | URL) =>
      String(input) === '/api/login'
        ? Promise.resolve(signedIn())
        : answer(input),
    );
    const tabA = renderWithProviders(<LoginButton />);
    await waitFor(() => expect(tabA.client.isFetching()).toBe(0));
    const before = { ...window.localStorage };
    await userEvent.click(screen.getByRole('button', { name: 'log in' }));
    await waitFor(() =>
      expect(tabA.client.getQueryData(['me'])).toEqual({ username: 'alice' }),
    );
    const changed = Object.entries({ ...window.localStorage }).filter(
      ([key, value]) => before[key] !== value,
    );
    tabA.unmount();

    renderWithProviders(ui);
    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
    me = signedIn;
    act(() => {
      for (const [key, newValue] of changed) {
        window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
      }
    });
    expect(await screen.findByText('alice')).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("doesn't call an unreachable server a sign-out", async () => {
    window.localStorage.setItem(SIGN_IN_MEMORY_KEY, 'in');
    me = () => new Response('{}', { status: 503 });
    renderWithProviders(ui);
    expect(
      await screen.findByText("Couldn't check sign-in"),
    ).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('says when a security check blocks sync, and when it works', async () => {
    me = signedIn;
    sync = () =>
      new Response('<!doctype html>', {
        status: 429,
        headers: { 'x-vercel-mitigated': 'challenge' },
      });
    renderWithProviders(ui);
    await screen.findByText('alice');
    await startCloudSync('alice', { debounceMs: 0 });
    expect(
      await screen.findByText('A security check is blocking sync.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();

    stopCloudSync();
    sync = () =>
      Response.json({ pinned: [], favorite: [], hidden: [], done: [] });
    await startCloudSync('alice', { debounceMs: 0 });
    await waitFor(() =>
      expect(screen.getByText('Synced just now')).toBeInTheDocument(),
    );
    expect(screen.queryByText('A security check is blocking sync.')).toBeNull();
  });
});
