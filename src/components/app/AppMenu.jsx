import useOnePanel from "../../features/navigation/onePanel.js";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import { getWritingSettings, setGrammarEnabled, subscribeWritingSettings } from "../../features/writing/writingSettings.js";
import { setTabStyle, TAB_STYLES, useTabStyle } from "../../features/workspace/tabStyle.js";
import { BarIcon, PanelRow, Segment, SwitchRow } from "./barParts.jsx";

const GRAMMAR_STATUS = { loading: "Getting ready…", failed: "Could not load. It tries again while you write." };
const TAB_ICONS = { bar: "tabBar", button: "tabButton", side: "tabSide" };
const MAKER_URL = import.meta.env?.VITE_GITHUB_URL || "https://github.com/codebuffdev";

/** Everything on the canvas goes in one step, so one Undo brings it back. */
export function clearCanvas(api) {
  api.updateScene({
    elements: api.getSceneElementsIncludingDeleted().map((element) => (element.isDeleted ? element : newElementWith(element, { isDeleted: true }))),
    appState: { selectedElementIds: {}, editingGroupId: null, selectedGroupIds: {} },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}

/** ☰ from 768px up. What is about the open drawing is in the save state, Share and View; this is about the app. */
export default function AppMenu({ onOpen, run, onOpenDev, devOn, clearApi }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const rootRef = useRef(null);
  const { style } = useTabStyle();
  useOnePanel("menu", open, () => setOpen(false));
  const grammar = useSyncExternalStore(subscribeWritingSettings, getWritingSettings);
  useEffect(() => {
    if (!open) { setAsking(false); return undefined; }
    const outside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const forget = closeOnEscape(() => { setOpen(false); rootRef.current?.querySelector("button")?.focus(); });
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("pointerdown", outside, true); forget(); };
  }, [open]);
  const go = (action) => () => { setOpen(false); action?.(); };
  const command = (id) => { const execute = run(id); return execute ? go(execute) : null; };
  const templates = command("templates.design-catalog"), library = command("tools.icon-library"), text = command("tools.text-to-diagram"), keys = command("application.shortcuts");
  return (
    <div className="ob-menu" ref={rootRef}>
      <button type="button" className={`desktop-app-menu-trigger desktop-app-menu-trigger-floating${open ? " active" : ""}`} data-hamburger-trigger
        aria-label={open ? "Close application menu" : "Open application menu"} title="Menu" aria-haspopup="dialog" aria-expanded={open} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>
        <BarIcon name="menu" size={20} />
      </button>
      {open && (
        <div className="ob-panel ob-menu-panel" role="dialog" aria-label="Menu">
          {(templates || library || text) && <div className="ob-group">
            {templates && <PanelRow icon="templates" label="Templates" onClick={templates} />}
            {library && <PanelRow icon="library" label="Icon library" hint="/" isKey onClick={library} />}
            {text && <PanelRow icon="make" label="Text to diagram" hint="AI" onClick={text} />}
          </div>}
          <div className="ob-group">
            <div className="ob-row is-still"><BarIcon name="tabBar" /><span>Tabs</span><Segment label="How tabs are shown" value={style} options={TAB_STYLES} icons={TAB_ICONS} onChange={setTabStyle} /></div>
            <SwitchRow icon="spelling" name="Check my grammar" label="Check my grammar" note={grammar.enabled ? GRAMMAR_STATUS[grammar.status] : ""} on={grammar.enabled} onChange={setGrammarEnabled} />
            <PanelRow icon="code" label="Dev mode" hint={devOn ? "On" : "Off"} title={devOn ? "Files go to your own database" : "Keep files in your own database"} aria-label="Developer Mode" onClick={go(onOpenDev)} />
          </div>
          <div className="ob-group">
            {keys && <PanelRow icon="keys" label="Keyboard shortcuts" hint="?" isKey onClick={keys} />}
            <PanelRow icon="help" label="Guides" href="/resources/" />
            {clearApi && (asking ? (
              <div className="ob-ask" role="alertdialog" aria-label="Clear this canvas?">
                <strong>Clear this canvas?</strong><small>Everything on it goes. Undo brings it back.</small>
                <span><button type="button" className="ob-plain" autoFocus onClick={() => setAsking(false)}>Keep it</button><button type="button" className="ob-plain is-danger" onClick={go(() => clearCanvas(clearApi))}>Clear it</button></span>
              </div>
            ) : <PanelRow icon="trash" label="Clear this canvas" danger onClick={() => setAsking(true)} />)}
          </div>
          <div className="ob-group ob-menu-links">
            <a href="/reviews">Write a review</a>
            <a href={MAKER_URL} target="_blank" rel="noreferrer noopener">Meet the maker</a>
          </div>
        </div>
      )}
    </div>
  );
}
