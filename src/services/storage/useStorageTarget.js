import { useMemo, useSyncExternalStore } from "react";
import {
  getActiveStorageMode,
  getStorageEpoch,
  getStorageStoreVersion,
  getTargetHealth,
  resolveRemoteTarget,
  subscribeStorageTarget,
} from "./storageTargets.js";

/**
 * Reactive view of the active storage target. Components that load or show provider data should depend on
 * `epoch`: it changes on every switch, so their effects reload from the new target and drop late responses.
 */
export function useStorageTarget() {
  const version = useSyncExternalStore(subscribeStorageTarget, getStorageStoreVersion, getStorageStoreVersion);
  return useMemo(() => {
    const mode = getActiveStorageMode();
    return { mode, epoch: getStorageEpoch(), providerKey: resolveRemoteTarget().key, health: getTargetHealth(mode) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
}
