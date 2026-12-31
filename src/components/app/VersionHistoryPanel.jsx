import { useState, useSyncExternalStore } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { useCloudVersions } from "../../features/workspace/cloudVersions.js";
import { formatBytes } from "../../features/workspace/diagramSize.js";
import { buildRestoreElements, formatSnapshotAge, versionSnapshotStore } from "../../features/canvas/versionSnapshots.js";

/**
 * "Version Control" accordion section of the History popover: current version card, saved snapshots with Restore,
 * and a compact "Save snapshot" action in the header (it never toggles the accordion).
 */
export default function VersionControlSection({ uid, open, onToggle, activityKey, api, disabled, now, editedAt, cloudFile = null, onOpenVersion }) {
  useSyncExternalStore(versionSnapshotStore.subscribe, versionSnapshotStore.getVersion);
  const snapshots = versionSnapshotStore.list(activityKey);
  const [status, setStatus] = useState("");
  const canAct = Boolean(api?.getSceneElements && api?.updateScene) && !disabled;

  const cloud = useCloudVersions(cloudFile?.id, open);
  const [opening, setOpening] = useState(0);
  const openVersion = async (version) => {
    setOpening(version.revision);
    setStatus("");
    try { await onOpenVersion({ diagramId: cloudFile.id, name: cloudFile.name, revision: version.revision, savedAt: version.savedAt }); }
    catch (error) { setStatus(error?.message || "Could not open this version."); }
    setOpening(0);
  };

  const saveSnapshot = (event) => {
    event.stopPropagation();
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
    <div className="sd-section sd-section--versions">
      <div className="sd-head-row">
        <button type="button" className="sd-toggle" id={`${uid}-versions-toggle`} aria-expanded={open} aria-controls={`${uid}-versions`} onClick={onToggle}>
          <svg className="sd-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
          <span className="sd-title">Version Control</span>
        </button>
        <button type="button" className="vh-save" onClick={saveSnapshot} disabled={!canAct} title="Save a checkpoint of this canvas">Save snapshot</button>
      </div>
      <p className="vh-status" role="status" aria-live="polite">{status}</p>
      <div className={`sd-collapse${open ? " is-open" : ""}`} id={`${uid}-versions`} role="region" aria-labelledby={`${uid}-versions-toggle`}>
        <div className="sd-collapse-inner">
          <ul className="vh-list" aria-label="Saved versions">
            <li className="vh-row is-current" aria-current="true">
              <span className="vh-row-main">
                <span className="vh-row-label">Current version</span>
                <span className="vh-row-age">{editedAt ? formatSnapshotAge(editedAt, now) : "Just now"}</span>
              </span>
              <span className="vh-active">Active</span>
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
            {cloudFile && cloud.versions.map((version) => (
              <li className="vh-row" key={version.revision}>
                <span className="vh-row-main">
                  <span className="vh-row-label">Cloud version</span>
                  <span className="vh-row-age" title={new Date(version.savedAt).toLocaleString()}>{formatSnapshotAge(version.savedAt, now)} · {formatBytes(version.serializedBytes)}</span>
                </span>
                <button type="button" className="vh-restore" onClick={() => openVersion(version)} disabled={Boolean(opening)} title="Opens in a new tab. The file stays as it is" aria-label={`Open a copy of the cloud version from ${formatSnapshotAge(version.savedAt, now)}`}>{opening === version.revision ? "Opening…" : "Open copy"}</button>
              </li>
            ))}
            {cloudFile && cloud.status === "failed" && <li className="vh-empty">Cloud versions could not be loaded.</li>}
            {snapshots.length === 0 && !(cloudFile && cloud.versions.length) && <li className="vh-empty">No snapshots yet. Save one to create a restore point.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
