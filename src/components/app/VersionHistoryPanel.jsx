import { useState, useSyncExternalStore } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { buildRestoreElements, formatSnapshotAge, versionSnapshotStore } from "../../features/canvas/versionSnapshots.js";

const CheckIcon = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg>
);

/** Body of the Version History popover: current version, snapshot list with Restore, and "Save snapshot". */
export default function VersionHistoryPanel({ activityKey, api, disabled, now, editedAt, onShowActivity }) {
  useSyncExternalStore(versionSnapshotStore.subscribe, versionSnapshotStore.getVersion);
  const snapshots = versionSnapshotStore.list(activityKey);
  const [status, setStatus] = useState("");
  const canAct = Boolean(api?.getSceneElements && api?.updateScene) && !disabled;

  const saveSnapshot = () => {
    if (!canAct) return;
    const saved = versionSnapshotStore.add(activityKey, { elements: api.getSceneElements() || [], label: "Manual snapshot" });
    setStatus(saved ? "Snapshot saved" : "Could not save the snapshot (browser storage is full)");
  };

  const restore = (snapshot) => {
    if (!canAct) return;
    const current = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements() || [];
    // Keep the pre-restore state as its own snapshot so a restore can never lose work.
    versionSnapshotStore.add(activityKey, { elements: api.getSceneElements() || [], label: "Before restore" });
    api.updateScene({ elements: buildRestoreElements(snapshot.elements, current), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    setStatus(`Restored ${formatSnapshotAge(snapshot.createdAt, now).toLowerCase()} version`);
  };

  return (
    <div className="vh-panel">
      <div className="vh-head">
        <span className="vh-title">Version History</span>
        <button type="button" className="vh-save" onClick={saveSnapshot} disabled={!canAct} title="Save a checkpoint of this canvas">Save snapshot</button>
      </div>
      <ul className="vh-list" aria-label="Saved versions">
        <li className="vh-row is-current" aria-current="true">
          <span className="vh-row-main">
            <span className="vh-row-label">Current version</span>
            <span className="vh-row-age">{editedAt ? formatSnapshotAge(editedAt, now) : "Just now"}</span>
          </span>
          <span className="vh-active" title="You are viewing this version"><CheckIcon /><span className="sr-only">Active</span></span>
        </li>
        {snapshots.map((snapshot) => (
          <li className="vh-row" key={snapshot.id}>
            <span className="vh-row-main">
              <span className="vh-row-label">{snapshot.label}</span>
              <span className="vh-row-age" title={new Date(snapshot.createdAt).toLocaleString()}>{formatSnapshotAge(snapshot.createdAt, now)} · {snapshot.elementCount} {snapshot.elementCount === 1 ? "element" : "elements"}</span>
            </span>
            <button type="button" className="vh-restore" onClick={() => restore(snapshot)} disabled={!canAct} aria-label={`Restore ${snapshot.label.toLowerCase()} from ${formatSnapshotAge(snapshot.createdAt, now)}`}>Restore</button>
          </li>
        ))}
        {snapshots.length === 0 && <li className="vh-empty">No snapshots yet. Save one to create a restore point.</li>}
      </ul>
      <p className="vh-status" role="status" aria-live="polite">{status}</p>
      <div className="vh-foot">
        <button type="button" className="vh-link" onClick={onShowActivity}>Activity &amp; start date…</button>
      </div>
    </div>
  );
}
