import { Link } from 'react-router';
import { useAuth } from '../hooks/useAuth';
import { useCloudSyncHealth } from '../hooks/useCloudSyncHealth';
import type { CloudSyncHealth } from '../lib/cloudSync';
import { formatTimeAgo } from '../lib/format';

function describeSync(health: CloudSyncHealth, lastOkAt: number): string {
  const ago = lastOkAt ? formatTimeAgo(Math.floor(lastOkAt / 1000)) : '';
  const synced = ago === 'just now' ? 'Synced just now' : `Synced ${ago} ago`;
  switch (health) {
    case 'ok':
      return synced;
    case 'blocked':
      return 'Sync is blocked by a security check';
    case 'failed':
      return "Couldn't sync";
    default:
      return 'Syncing…';
  }
}

/** Settings *Account* section: who is signed in, and whether sync works. */
export function AccountStatus() {
  const { user, isSignedOut, isLoading } = useAuth();
  const { health, lastOkAt } = useCloudSyncHealth();

  let status;
  if (user) {
    status = (
      <>
        <p className="settings-page__status">
          Signed in as <strong>{user.username}</strong>
        </p>
        <p className="settings-page__status">{describeSync(health, lastOkAt)}</p>
      </>
    );
  } else if (isSignedOut) {
    status = (
      <>
        <p className="settings-page__status">Signed out. Sync is off.</p>
        <Link
          to="/login"
          state={{ from: '/settings' }}
          className="settings-page__sign-in"
        >
          Sign in
        </Link>
      </>
    );
  } else {
    status = (
      <p className="settings-page__status">
        {isLoading ? 'Checking sign-in…' : "Couldn't check sign-in"}
      </p>
    );
  }

  return (
    <section className="settings-page__section">
      <h2 className="settings-page__heading">Account</h2>
      {status}
    </section>
  );
}
