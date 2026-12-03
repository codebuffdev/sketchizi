import { useEffect, useState } from "react";
import { STORAGE_MODES, providerLabel } from "../../services/storage/storageTargets.js";
import { checkStorageTargetHealth } from "../../services/storage/storageHealth.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import "./storage-target-notice.css";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TARGET_NAME = {
  [STORAGE_MODES.LOCAL]: "This Device storage",
  [STORAGE_MODES.CLOUD]: "Cloud Workspace",
  [STORAGE_MODES.CUSTOM]: "Custom Postgres",
};

/**
 * Verifies the remembered storage target on startup and whenever the target changes. If it cannot be reached it
 * says so. It never switches to another target and never creates an empty workspace: the person decides.
 */
export default function StorageTargetNotice({ isDarkTheme, onOpenStorage }) {
  const { mode, epoch } = useStorageTarget();
  const [failure, setFailure] = useState("");
  const [nonce, setNonce] = useState(0);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setChecking(true);
    (async () => {
      let result = await checkStorageTargetHealth(mode);
      // The free hosted backend can need a minute to wake: give Cloud one more try before reporting it.
      if (!result.ok && mode === STORAGE_MODES.CLOUD && nonce === 0 && !cancelled) {
        await sleep(5000);
        if (!cancelled) result = await checkStorageTargetHealth(mode);
      }
      if (cancelled) return;
      setFailure(result.ok ? "" : result.error);
      setChecking(false);
    })();
    return () => { cancelled = true; };
  }, [mode, epoch, nonce]);

  if (!failure) return null;
  return (
    <div className="storage-notice" data-theme={isDarkTheme ? "dark" : "light"} role="alert">
      <div className="storage-notice-body">
        <strong>{TARGET_NAME[mode] || providerLabel(mode)} is unavailable</strong>
        <span>{failure}</span>
        <small>Your data has not been changed, and Sketchizi has not switched to another storage target.</small>
      </div>
      <div className="storage-notice-actions">
        <button type="button" disabled={checking} onClick={() => setNonce((n) => n + 1)}>{checking ? "Checking…" : "Retry"}</button>
        <button type="button" onClick={onOpenStorage}>Storage settings</button>
      </div>
    </div>
  );
}
