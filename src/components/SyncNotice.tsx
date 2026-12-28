import { useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth, useRecheckAuthOnSignInElsewhere } from '../hooks/useAuth';
import { useCloudSyncHealth } from '../hooks/useCloudSyncHealth';
import { reloadForSecurityChallenge } from '../lib/securityChallenge';
import {
  getSignInMemory,
  setSignInMemory,
  subscribeSignInMemory,
} from '../lib/signInMemory';
import { TooltipButton } from './TooltipButton';
import './SyncNotice.css';

/** Says when sync has stopped and the reader has to act: the session ended by
 * itself, or a security check is blocking requests. */
export function SyncNotice() {
  // Before the memory subscription below, so the stale answer is gone by the
  // time this re-renders.
  useRecheckAuthOnSignInElsewhere();
  const { isSignedOut } = useAuth();
  const { health } = useCloudSyncHealth();
  const { pathname } = useLocation();
  const memory = useSyncExternalStore(subscribeSignInMemory, getSignInMemory);

  if (isSignedOut && memory === 'in' && pathname !== '/login') {
    return (
      <div className="sync-notice" role="status">
        <p className="sync-notice__text">You were signed out. Sync is off.</p>
        <Link
          to="/login"
          state={{ from: pathname }}
          className="sync-notice__action"
        >
          Sign in
        </Link>
        <TooltipButton
          type="button"
          tooltip="Dismiss"
          aria-label="Dismiss"
          className="sync-notice__action"
          onClick={() => setSignInMemory('out')}
        >
          <span aria-hidden="true">×</span>
        </TooltipButton>
      </div>
    );
  }

  if (health === 'blocked') {
    return (
      <div className="sync-notice" role="status">
        <p className="sync-notice__text">
          A security check is blocking sync.
        </p>
        <TooltipButton
          type="button"
          tooltip="Reload"
          className="sync-notice__action"
          onClick={() => void reloadForSecurityChallenge()}
        >
          Reload
        </TooltipButton>
      </div>
    );
  }

  return null;
}
