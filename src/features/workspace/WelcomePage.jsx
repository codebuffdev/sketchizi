import { useEffect, useMemo, useRef, useState } from "react";
import { STUDIO_FILES, studioForFiles } from "../devops/studioForFile.js";
import { describeClosedAt, describeClosedContent } from "./closedTabs.js";
import { BROWSER_FILES_ICON } from "./tabCloudState.js";
import { WELCOME_CHOICES, choiceForTabMode, welcomeChoice } from "./welcomeChoices.js";
import { filterWelcomeGroups } from "./welcomeCatalog.js";
import { getWorkspaceTabMode } from "./WorkspaceModeIcon.jsx";

const RECENT = 3;
const Icon = ({ d }) => <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={d} /></svg>;

function Example({ choice }) {
  const { lines = [], dashes = [], boxes = [], marks = [], texts = [] } = choice.art;
  const path = (className) => (item, index) => <path key={className + index} className={className} pathLength={className === "is-drawn" ? 1 : undefined} d={item.d} style={{ stroke: item.stroke, strokeWidth: item.width }} />;
  return (
    <svg key={choice.mode} className="startup-canvas-example" viewBox="0 0 800 520" role="img" aria-label={choice.example}>
      {lines.map(path("is-drawn"))}{dashes.map(path("is-dashed"))}
      {boxes.map((item, index) => <rect key={index} x={item.x} y={item.y} width={item.w} height={item.h} rx={item.r} style={{ fill: item.fill, stroke: item.stroke }} />)}
      {marks.map(path("is-mark"))}
      {texts.map((item, index) => <text key={index} className={item.mono ? "is-code" : undefined} x={item.x} y={item.y} textAnchor={item.anchor} style={{ fill: item.fill, fontSize: item.size, fontWeight: item.weight }}>{item.t}</text>)}
    </svg>
  );
}

/**
 * The page before a canvas: what can be made on the left, an example of the one pointed at on the right.
 * `dropRef` receives what is dropped or dragged on it: the guard that keeps drops off the canvas behind hands them over.
 */
export default function WelcomePage({ version, shortcut, searchRef, dropRef, dev, account, closedTabs, onChoose, onOpenStudio, onReopen, onDelete, onDevMode, onBrowserFiles, onLocalFile, onRemoteFiles, onBack }) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState("system-design");
  const [allRecent, setAllRecent] = useState(false);
  const recentRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState("");
  const fileRef = useRef(null);
  const hoverRef = useRef(0);
  useEffect(() => () => window.clearTimeout(hoverRef.current), []);
  const groups = useMemo(() => filterWelcomeGroups(WELCOME_CHOICES, { query }), [query]);
  const hits = groups.flatMap((entry) => entry.choices);
  const blank = hits.filter((choice) => !choice.fromFile), files = hits.filter((choice) => choice.fromFile);
  const current = welcomeChoice(shown);

  useEffect(() => {
    let leave = 0;
    dropRef.current = async (event) => {
      const list = [...(event.dataTransfer?.files || [])];
      window.clearTimeout(leave);
      if (event.type === "dragover") {
        const carries = [...(event.dataTransfer?.types || [])].includes("Files");
        setDragging(carries);
        if (carries) leave = window.setTimeout(() => setDragging(false), 250); // dragover repeats while the file is over the page
        return;
      }
      setDragging(false);
      if (!list.length) return;
      const { studio, files: usable } = await studioForFiles(list);
      if (studio) { setMessage(""); onOpenStudio(studio, usable); }
      else setMessage(/\.(sketchizi|excalidraw|json)$/i.test(list[0].name) ? `${list[0].name} is a drawing: open it with “Computer” at the top.` : `${list[0].name} can’t become a diagram. It takes a Compose, Kubernetes, SQL, Terraform or GitHub Actions file.`);
    };
    return () => { window.clearTimeout(leave); dropRef.current = null; };
  }, [dropRef, onOpenStudio]);

  const type = (value) => {
    setQuery(value);
    const first = value.trim() && filterWelcomeGroups(WELCOME_CHOICES, { query: value })[0]?.choices[0];
    if (first) setShown(first.mode);
  };
  const onKeyDown = (event) => {
    if (event.key === "Escape" && query) {
      event.preventDefault(); event.stopPropagation(); setQuery("");
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const at = hits.findIndex((choice) => choice.mode === shown);
      const next = hits[Math.max(0, Math.min(hits.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))];
      if (next) setShown(next.mode);
    } else if (event.key === "Enter") {
      const choice = hits.find((item) => item.mode === shown) || hits[0];
      if (choice) { event.preventDefault(); onChoose(choice.mode); }
    }
  };
  // The example waits a moment, so that crossing other names on the way to its button does not change it.
  const look = (mode) => { window.clearTimeout(hoverRef.current); hoverRef.current = window.setTimeout(() => setShown(mode), 90); };
  const pointing = (choice) => ({ "data-canvas": choice.mode, onMouseEnter: () => look(choice.mode), onMouseLeave: () => window.clearTimeout(hoverRef.current), onFocus: () => setShown(choice.mode), onClick: () => onChoose(choice.mode) });
  const listOpen = allRecent && closedTabs.length > RECENT, recent = listOpen ? closedTabs : closedTabs.slice(0, RECENT);
  // The whole list lies over the example; Escape or a click elsewhere puts it away.
  useEffect(() => {
    if (!listOpen) return undefined;
    const onDown = (event) => { if (!recentRef.current?.contains(event.target)) setAllRecent(false); };
    const onKey = (event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setAllRecent(false); } };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("pointerdown", onDown, true); window.removeEventListener("keydown", onKey, true); };
  }, [listOpen]);

  return (
    <section className={`startup-canvas-chooser${dragging ? " is-dropping" : ""}`} role="dialog" aria-modal="true" aria-labelledby="startup-canvas-title">
      <header className="startup-canvas-topbar">
        <div className="startup-canvas-brand">
          <img className="startup-canvas-logo" src="/sketchizi-icon.svg" alt="" width="34" height="34" />
          <span className="startup-canvas-eyebrow">Sketchizi</span>
          <span className="startup-canvas-version">v{version}</span>
          {dev.badge && <span className="startup-canvas-dev-badge" role="status"><span className="startup-canvas-dev-dot is-pulsing" aria-hidden="true" />{dev.badge}</span>}
        </div>
        <div className="startup-canvas-topbar-actions">
          {onBack && <button type="button" className="startup-canvas-open-btn" onClick={onBack}><Icon d="M19 12H5M11 6l-6 6 6 6" />Back to your tabs</button>}
          <div className="startup-canvas-open-actions">
            <button type="button" className={`startup-canvas-open-btn${dev.connected ? " is-dev-storage" : ""}`} onClick={onDevMode} aria-label={dev.cta} title={`${dev.cta}: files are kept in ${dev.storage}`}><Icon d="M8 7 3 12l5 5M16 7l5 5-5 5" />Dev mode</button>
            <div className="startup-canvas-open-from" role="group" aria-label="Open a file from">
              <span>Open from</span>
              <button type="button" className="startup-canvas-open-btn" onClick={onBrowserFiles} aria-label="Files in this browser" title="Files you saved in this browser"><Icon d={BROWSER_FILES_ICON} />Browser</button>
              <button type="button" className="startup-canvas-open-btn" onClick={onLocalFile} aria-label="Open Local File" title="Open Local File: from this device"><Icon d="M3 6h6l2 2.5h10V19H3z" />Computer</button>
              <button type="button" className={`startup-canvas-open-btn${dev.connected ? " is-dev-storage" : ""}`} onClick={onRemoteFiles} data-storage-target={dev.connected ? "dev" : "cloud"} aria-label={dev.openRemote.label} title={`${dev.openRemote.label}: ${dev.openRemote.hint}`}>
                <Icon d={dev.openRemote.icon === "database" ? "M4.5 5.5c0-1.7 3.4-3 7.5-3s7.5 1.3 7.5 3-3.4 3-7.5 3-7.5-1.3-7.5-3v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" : "M7 18a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6-.6 4.3 4.3 0 0 1 .3 8.6z"} /><span><span className="is-long">{dev.connected ? "Dev " : "Sketchizi "}</span><span className="is-short">{dev.connected ? "storage" : "cloud"}</span></span>
              </button>
            </div>
          </div>
          <div className="startup-canvas-auth">{account}</div>
        </div>
      </header>

      <div className="startup-canvas-layout">
        <div className="startup-canvas-body">
          <h2 id="startup-canvas-title">What would you like to create today?</h2>
          <label className="startup-canvas-search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5 21 21" /></svg>
            <input ref={searchRef} type="search" value={query} onChange={(event) => type(event.target.value)} onKeyDown={onKeyDown} placeholder="Try flowchart, roadmap or SQL" aria-label="Search canvas types and file formats" autoComplete="off" spellCheck={false} />
            <kbd aria-hidden="true">{shortcut}</kbd>
          </label>
          {blank.length > 0 && (
            <div className="startup-canvas-options">
              {blank.map((choice) => (
                <button key={choice.mode} type="button" className={`startup-canvas-option startup-canvas-option-${choice.mode}${choice.mode === shown ? " is-shown" : ""}`} {...pointing(choice)}>
                  <Icon d={choice.icon} /><span><strong>{choice.label}</strong><small>{choice.description}</small></span>
                </button>
              ))}
            </div>
          )}
          {files.length > 0 && (
            <section className="startup-canvas-files" aria-labelledby="startup-canvas-files-title">
              <h3 id="startup-canvas-files-title">Turn a file into a diagram</h3>
              <p>Drop one anywhere on this page, or pick a format.</p>
              <div className="startup-canvas-files-row">
                {files.map((choice) => <button key={choice.mode} type="button" className={`startup-canvas-file${choice.mode === shown ? " is-shown" : ""}`} {...pointing(choice)}>{choice.label}</button>)}
              </div>
            </section>
          )}
          {!hits.length && (
            <div className="startup-canvas-empty" role="status">
              <p>No canvas matches “{query.trim()}”. Try what you want to make, like “mindmap”, or a format, like “Terraform”.</p>
              <button type="button" onClick={() => setQuery("")}>Show all canvases</button>
            </div>
          )}
          <p className="startup-canvas-message" role="status">{message}</p>
        </div>

        <div className="startup-canvas-side">
          {closedTabs.length > 0 && (
            <section ref={recentRef} className={`startup-canvas-recent-place${listOpen ? " is-open" : ""}`} aria-labelledby="startup-canvas-recent-title">
              <div className="startup-canvas-recent-head">
                <h3 id="startup-canvas-recent-title">Continue where you left off</h3>
                {closedTabs.length > RECENT && <button type="button" aria-expanded={listOpen} onClick={() => setAllRecent((open) => !open)}>{listOpen ? "Show fewer" : `Show all ${closedTabs.length}`}</button>}
              </div>
              <ul className="startup-canvas-recents" aria-label="Local drafts · recently closed">
                {recent.map((record) => {
                  const choice = choiceForTabMode(getWorkspaceTabMode({ ...record.tab, snapshot: record.snapshot }));
                  return (
                    <li key={record.closedId} data-canvas={choice.mode}>
                      <button type="button" className="startup-canvas-recent" onClick={() => onReopen(record.closedId)} title={`Reopen ${record.name}: ${describeClosedContent(record)}, a draft kept in this browser`}>
                        <Icon d={choice.icon} /><span><strong>{record.name}</strong><small>{describeClosedAt(record)}</small></span>
                      </button>
                      <button type="button" className="startup-canvas-recent-delete" aria-label={`Delete draft ${record.name}`} title="Delete this draft permanently" onClick={() => onDelete(record.closedId)}><Icon d="M7 7l10 10M17 7 7 17" /></button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <section className="startup-canvas-preview" aria-label="Example" data-canvas={current.mode}>
            <div className="startup-canvas-plate"><Example choice={current} /></div>
            <footer>
              <div><strong>{current.label}</strong><small>{current.example}</small></div>
              <button type="button" onClick={() => (current.fromFile ? fileRef.current?.click() : onChoose(current.mode))}>{current.start}</button>
            </footer>
          </section>
          <input ref={fileRef} type="file" hidden multiple accept={STUDIO_FILES[shown]} aria-label={`Choose a ${current.label} file`} onChange={(event) => {
            const picked = [...event.target.files];
            event.target.value = "";
            if (picked.length) onOpenStudio(shown, picked);
          }} />
        </div>
      </div>
      {dragging && <div className="startup-canvas-drop" aria-hidden="true">Drop the file to turn it into a diagram</div>}
    </section>
  );
}
