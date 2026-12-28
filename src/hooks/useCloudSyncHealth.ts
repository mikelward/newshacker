import { useSyncExternalStore } from 'react';
import {
  getCloudSyncHealth,
  getCloudSyncLastOkAt,
  subscribeCloudSyncDebug,
  type CloudSyncHealth,
} from '../lib/cloudSync';

export function useCloudSyncHealth(): {
  health: CloudSyncHealth;
  lastOkAt: number;
} {
  const health = useSyncExternalStore(
    subscribeCloudSyncDebug,
    getCloudSyncHealth,
  );
  const lastOkAt = useSyncExternalStore(
    subscribeCloudSyncDebug,
    getCloudSyncLastOkAt,
  );
  return { health, lastOkAt };
}
