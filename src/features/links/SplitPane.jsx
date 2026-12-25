import { useMemo } from "react";
import DiagramView from "./DiagramView.jsx";
import { buildLinkAddress } from "./linkAddress.js";
import { getLinkHost } from "./linkBridge.js";

/**
 * Right-hand pane of the split view: a live, read-only view of a canvas tab next to the open document.
 * Link clicks in the document that point at a canvas land here (`target` = { tabId, elementId }) instead of leaving the doc.
 */
export default function SplitPane({ tabs, target, onTarget, onOpenTab, onClose }) {
  const host = getLinkHost();
  const canvases = useMemo(() => tabs.filter((t) => t && !t.isTodoTab && !["markdown", "thinking", "network", "ai-lab"].includes(t.type || t.mode)), [tabs]);
  const current = canvases.find((t) => t.id === target?.tabId) ?? canvases[0] ?? null;
  const address = current ? buildLinkAddress(current.id, target?.frameId ? { kind: "el", id: target.frameId } : null) : "";
  return (
    <aside className="sk-split-pane" aria-label="Split view: canvas">
      <header className="sk-split-head">
        <span className="sk-split-kicker">CANVAS</span>
        <select value={current?.id ?? ""} onChange={(e) => onTarget({ tabId: e.target.value, elementId: null })} aria-label="Canvas shown in split view">
          {canvases.length === 0 && <option value="">No canvas tabs</option>}
          {canvases.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {current && <button type="button" onClick={() => onOpenTab(current.id)}>Open ↗</button>}
        <button type="button" onClick={onClose} aria-label="Close split view">×</button>
      </header>
      <div className="sk-split-body">
        {current
          ? <DiagramView key={current.id} address={address} highlightId={target?.elementId ?? null} interactive maxHeight="100%" />
          : <div className="sk-diagram-empty">Create a canvas tab to see it here.</div>}
      </div>
      {host && <footer className="sk-split-foot">Read-only view. Click a shape’s link pill to jump to the document.</footer>}
    </aside>
  );
}
