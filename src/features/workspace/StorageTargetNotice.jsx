import { useEffect, useState } from "react";
import { STORAGE_MODES, providerLabel, switchStorageTarget } from "../../services/storage/storageTargets.js";
import { checkStorageTargetHealth } from "../../services/storage/storageHealth.js";
import { useStorageTarget } from "../../services/storage/useStorageTarget.js";
import "./storage-target-notice.css";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TARGET_NAME = {
  [STORAGE_MODES.LOCAL]: "This Device storage",
  [STORAGE_MODES.CLOUD]: "Cloud Workspace",
  [STORAGE_MODES.CUSTOM]: "Developer Mode (Custom Postgres)",
};

/**
 * Verifies the remembered storage target on startup and whenever the target changes. If it cannot be reached it
 * reports an explicit alert with retry and target-switch actions; it never silently falls back or creates an empty workspace.
 */
export default function StorageTargetNotice({ isDarkTheme, onOpenStorage }) {
  const { mode, epoch } = useStorageTarget();
  const [failure, setFailure] = useState("");
  const [nonce, setNonce] = useState(0);
  const [checking, setChecking] = useState(false);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setChecking(true);
    (async () => {
      let result = await checkStorageTargetHealth(mode);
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

  const handleSwitchTo = async (targetMode) => {
    if (switching) return;
    setSwitching(true);
    try {
      await switchStorageTarget(targetMode);
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="storage-notice" data-theme={isDarkTheme ? "dark" : "light"} role="alert">
      <div className="storage-notice-body">
        <strong>{TARGET_NAME[mode] || providerLabel(mode)} is unavailable</strong>
        <span>{failure}</span>
        <small>Your existing data was not modified or cleared, and Sketchizi did not silently fall back or create an empty workspace.</small>
      </div>
      <div className="storage-notice-actions">
        <button type="button" disabled={checking || switching} onClick={() => setNonce((n) => n + 1)}>
          {checking ? "Checking…" : "Retry"}
        </button>
        {mode === STORAGE_MODES.CUSTOM && (
          <>
            <button type="button" disabled={checking || switching} onClick={() => handleSwitchTo(STORAGE_MODES.CLOUD)}>
              Switch to Cloud (Neon)
            </button>
            <button type="button" disabled={checking || switching} onClick={() => handleSwitchTo(STORAGE_MODES.LOCAL)}>
              Switch to This Device
            </button>
          </>
        )}
        <button type="button" disabled={checking || switching} onClick={onOpenStorage}>
          {mode === STORAGE_MODES.CUSTOM ? "Developer wizard" : "Storage settings"}
        </button>
      </div>
    </div>
  );
}
