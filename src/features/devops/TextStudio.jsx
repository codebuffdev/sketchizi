import { useIncomingFiles } from "./useIncomingFiles.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StudioSwitch from "./StudioSwitch.jsx";
import StudioTabs from "./StudioTabs.jsx";
import StudioFindings from "./StudioFindings.jsx";
import DiagramActions from "./DiagramActions.jsx";
import StudioEditor from "./StudioEditor.jsx";
import StudioDivider from "./StudioDivider.jsx";
import StudioCompare from "./compare/StudioCompare.jsx";
import { readStudioDraft, writeStudioDraft } from "./devopsStudio.js";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { groupFindings, summarizeGroups, worstByResource } from "../studio-validation/findingGroups.js";
import "../docker-compose/ui/docker-compose-studio.css"; // the frame, the editor and the bars are the same

const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/**
 * A studio that turns text into a diagram: the text on the right, what it means on the left. The Terraform and GitHub
 * Actions studios are this with their own reader. `studio`:
 * - id, title, starter, and for the editor colour, opens and editorName
 * - parse(text) → model, check(model) → findings, canDraw(model), summary(model) → { name, words }
 * - files: { accept, label, title, join(files) → { text, count, skipped }, nothing } and exportName
 * - tabs(model) → [{ id, label, count }], hasContent(model) when there is something to list but nothing to draw, `empty` is said when there is nothing to show
 * - compare(old, new) → a comparison, see compare/comparison.js
 * `children({ tab, model, worst, selected, select })` shows a tab; select(id, line) marks one thing and its line.
 */
export default function TextStudio({ studio, onClose, onCreateDiagram, onCompare, onSwitch, diagramTabs = [], blankStart = false, incomingFiles = null, children }) {
  const { id, title, starter, parse, check, files } = studio;
  const [comparing, setComparing] = useState(null); // what draws the comparison, once there is one
  const [text, setText] = useState(() => readStudioDraft(id) ?? starter);
  const [savedText, setSavedText] = useState(starter);
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState(null);
  const [message, setMessage] = useState(null); // { text, error }
  const fileInputRef = useRef(null);
  const editorRef = useRef(null);

  const model = useMemo(() => parse(text), [parse, text]);
  const findings = useMemo(() => check(model), [check, model]);
  const checks = useMemo(() => summarizeGroups(groupFindings(findings)), [findings]);
  const worst = useMemo(() => worstByResource(findings), [findings]);
  const drawable = studio.canDraw(model);
  const summary = studio.summary(model);
  const tabs = studio.tabs(model);
  const active = tab || tabs[0].id;
  const dirty = text !== savedText;
  // An imported file is kept too, not only what was typed.
  useEffect(() => { if (text !== starter || readStudioDraft(id) !== null) writeStudioDraft(id, text); }, [id, starter, text]);
  // Nothing is lost by closing: the text is still there when the studio is opened again.
  const close = useCallback(() => onClose?.(), [onClose]);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => closeOnEscape(() => closeRef.current()), []);

  const showLine = (line) => editorRef.current?.showLine(line);
  const select = (thing, line) => { setSelected(thing); showLine(line); };

  const importFiles = async (event) => {
    const picked = [...(event.target.files || [])];
    event.target.value = "";
    if (!picked.length) return;
    try {
      const joined = await files.join(picked);
      if (!studio.canDraw(parse(joined.text)) && !studio.hasContent?.(parse(joined.text))) throw new Error(`${files.nothing} in ${picked.length === 1 ? picked[0].name : "these files"}.`);
      setText(joined.text);
      setSavedText(joined.text);
      setSelected("");
      setMessage({ text: `Imported ${picked.length === 1 ? picked[0].name : plural(joined.count, "file")}.${joined.skipped.length ? ` Left out: ${joined.skipped.join(", ")}.` : ""}` });
    } catch (cause) { setMessage({ text: `Nothing was imported. ${cause?.message || "The file could not be read."}`, error: true }); }
  };
  useIncomingFiles(incomingFiles, importFiles);
  const exportText = () => {
    const url = URL.createObjectURL(new Blob([text.endsWith("\n") ? text : `${text}\n`], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = studio.exportName;
    anchor.click();
    URL.revokeObjectURL(url);
    setSavedText(text);
    setMessage({ text: `${studio.exportName} downloaded.` });
  };
  const createDiagram = async (target) => {
    try {
      if (await onCreateDiagram?.(model, { target }) === false) return;
      setSavedText(text);
      close();
    } catch (cause) { setMessage({ text: cause?.message || "Could not create the diagram.", error: true }); }
  };
  const createComparison = async (comparison, target) => {
    if (await onCompare?.(id, comparison, { target }) === false) return false;
    close();
    return true;
  };

  return <div className="docker-studio-overlay docker-studio-k8s-layout" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className={`docker-studio docker-studio-yaml-first ${id}-studio`} role="dialog" aria-modal="true" aria-labelledby={`${id}-studio-title`}>
      <header className="docker-studio-header docker-studio-header-compact">
        <h1 id={`${id}-studio-title`} className="devops-sr-only">{title} Studio</h1>
        <img className="devops-mark" src="/sketchizi-icon.svg" alt="" />
        <StudioSwitch active={id} onSwitch={onSwitch} />
        <div className="docker-studio-toolbar-context" aria-label="Summary">
          <strong>{summary.name}</strong>
          <span>{summary.words}</span>
          {dirty && <em>Edited</em>}
        </div>
        <div className="docker-studio-toolbar-actions" role="group" aria-label={`${title} actions`}>
          <input ref={fileInputRef} type="file" multiple accept={files.accept} hidden onChange={importFiles} aria-label={`Import ${title} files`} />
          <button type="button" className="docker-studio-secondary" onClick={() => fileInputRef.current?.click()} title={files.title}>{files.label}</button>
          <button type="button" className="docker-studio-secondary" onClick={exportText} disabled={!text.trim()}>Export</button>
          <DiagramActions prefix="docker-studio" comparing={active === "compare" ? comparing || {} : null} tabs={diagramTabs} blankStart={blankStart} onCreate={createDiagram} disabled={!drawable} />
        </div>
        <button type="button" className="docker-studio-close" onClick={close} aria-label={`Close ${title} Studio`}>×</button>
      </header>
      <div className="docker-studio-k8s-workspace">
        <StudioEditor ref={editorRef} name={studio.editorName || title} value={text} onChange={(next) => { setText(next); setMessage(null); }} colour={studio.colour} opens={studio.opens} />
        <StudioDivider />
        <aside className="docker-studio-resource-pane" aria-label="What the text means">
          <StudioTabs label={`${title} Studio views`} active={active} onSelect={setTab} tabs={[...tabs, { id: "validation", label: "Validation", count: checks.count, tone: checks.severity }, { id: "compare", label: "Compare" }]} />
          {active === "compare" && <StudioCompare id={id} text={text} onText={(next) => { setText(next); setMessage(null); }} compare={studio.compare} accept={files.accept} join={files.join}
            onOpen={(item) => select(item.open, item.line)} onCreate={createComparison} onReady={setComparing} />}
          {active !== "validation" && active !== "compare" && (drawable || studio.hasContent?.(model)
            ? children({ tab: active, model, worst, selected, select })
            : <div className="docker-studio-empty-check">{studio.empty} to see it here.</div>)}
          {active === "validation" && (text.trim()
            ? <StudioFindings findings={findings} nameOf={(resource) => resource} onOpen={(resource) => showLine(findings.find((finding) => finding.resource === resource)?.line)} />
            : <div className="docker-studio-empty-check">{studio.empty} to have it checked.</div>)}
        </aside>
      </div>
      {message && <div className={message.error ? "docker-studio-message error" : "docker-studio-message"} role={message.error ? "alert" : "status"}>{message.text}</div>}
    </section>
  </div>;
}

/** One thing the text describes: a picture, a name and a few words. */
export function StudioTile({ icon, name, about, title, selected, problem, onClick }) {
  return <article className={selected ? "devops-tile is-selected" : "devops-tile"}>
    <button type="button" className="devops-tile-main" onClick={onClick} aria-pressed={selected} title={title}>
      <img src={icon} alt="" />
      <span><strong>{name}</strong><small>{about}</small></span>
      {problem && <i className={`is-${problem}`} role="img" aria-label={problem === "error" ? "Has an error" : "Has a warning"} />}
    </button>
  </article>;
}

/** Links with a sentence each: `[{ key, from, to, words, line }]`. */
export function StudioLinks({ links, none, label, onOpen }) {
  return <section className="devops-links sql-links" aria-label={label}>
    {!links.length && <p className="devops-none">{none}</p>}
    <dl>{links.map((link) => <div key={link.key}>
      <dt><button type="button" onClick={() => onOpen(link.line)} title="Show in the text">{link.from} <span aria-label="to">→</span> {link.to}</button></dt>
      <dd>{link.words}</dd>
    </div>)}</dl>
  </section>;
}
