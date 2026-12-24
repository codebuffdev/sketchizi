import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { readStudioDraft, writeStudioDraft } from "../devopsStudio.js";
import { STATUS_WORDS, countChanges } from "./comparison.js";
import "./studio-compare.css";

const MAX_BYTES = 2_000_000;
const SIGNS = { "+": ["+", "New"], "-": ["−", "Gone"], "~": ["~", "Changed"] };
const readOld = (id) => { try { const kept = JSON.parse(readStudioDraft(`${id}.old`) || "null"); return kept && typeof kept.text === "string" && kept.text.trim() ? kept : null; } catch { return null; } };

const linesOf = (text) => { const count = text.split("\n").length; return `${count} line${count === 1 ? "" : "s"}`; };
const EXAMPLE = [["added", "+", "Added", "only in the new version"], ["removed", "−", "Removed", "only in the old version"], ["changed", "~", "Changed", "in both, with what is different"]];

/** The YAML files picked together as one text. */
export async function joinYamlFiles(files) {
  const texts = await Promise.all(files.map((file) => file.text()));
  return { text: texts.map((text) => text.replace(/^\s*---\s*\n/, "").trim()).join("\n---\n"), count: files.length, skipped: [] };
}

/**
 * The view that compares the text of a studio, the new version, with an older one. `compare(old, new)` gives a comparison
 * (see comparison.js), `join` makes one text of several files (without it one file can be picked), `onOpen(item)` shows a
 * change in the text, `onCreate(comparison, target)` draws it on a tab of its own ("tab") or an open one and gives false when that did not work, `onText` replaces the text.
 * The buttons that draw are those of the studio: `onReady({ draw })` gives them what to do, `onReady(null)` when there is nothing to show.
 */
export default function StudioCompare({ id, text, onText, compare, accept, join = null, onOpen, onCreate, onReady }) {
  const [old, setOld] = useState(() => readOld(id)); // { name, text, tracking } tracking: it is the text as it was when "Track my edits" was pressed
  const [editing, setEditing] = useState(false);
  const [loaded, setLoaded] = useState(null); // the file last put in the editor from here: { name, text, before }
  const [over, setOver] = useState(""); // the side a file is dragged over
  const [problem, setProblem] = useState("");
  const sideRef = useRef("old");
  const fileRef = useRef(null);
  const drawingRef = useRef(false);
  useEffect(() => { writeStudioDraft(`${id}.old`, old ? JSON.stringify(old) : ""); }, [id, old]);
  const typed = useDeferredValue(text);
  const oldText = useDeferredValue(old?.text ?? "");
  const comparison = useMemo(() => (oldText.trim() && typed.trim() ? compare(oldText, typed) : null), [compare, oldText, typed]);

  const isLoaded = loaded?.text === text;

  const take = async (files, side) => {
    if (!files.length) return;
    try {
      if (files.length > 1 && !join) throw new Error("Choose one file.");
      if (files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) throw new Error("These files are too large to compare.");
      const joined = join ? await join(files) : { text: await files[0].text(), count: 1 };
      if (!joined.text.trim()) throw new Error("The file is empty.");
      const name = joined.count > 1 ? `${joined.count} files` : files.find((file) => !joined.skipped?.includes(file.name))?.name || files[0].name;
      if (side === "new") { setLoaded({ name, text: joined.text, before: text }); onText(joined.text); }
      else { setOld({ name, text: joined.text }); setEditing(false); }
      setProblem("");
    } catch (cause) { setProblem(cause?.message || "The file could not be read."); }
  };
  const choose = (side) => { sideRef.current = side; fileRef.current?.click(); };
  const pick = (event) => { const files = [...(event.target.files || [])]; event.target.value = ""; take(files, sideRef.current); };
  const sideAt = (event) => event.target.closest?.("[data-side]")?.dataset.side || (old ? "" : "old");
  const drag = (event) => { if (![...event.dataTransfer.types].includes("Files")) return; event.preventDefault(); event.stopPropagation(); setOver(sideAt(event)); };
  const drop = (event) => {
    if (![...event.dataTransfer.types].includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    setOver("");
    const side = sideAt(event);
    if (side) take([...event.dataTransfer.files], side);
  };
  const write = (event) => {
    const next = event.target.value;
    setProblem("");
    setOld(next.trim() ? { name: old?.name || "Pasted text", text: next } : null);
    setEditing(event.nativeEvent.inputType !== "insertFromPaste" || Boolean(old));
  };
  const swap = () => { const now = text; onText(old.text); setOld({ name: isLoaded ? loaded.name : "Text from the editor", text: now }); setLoaded(null); };
  const draw = async (target) => {
    if (drawingRef.current) return;
    drawingRef.current = true;
    try { await onCreate(comparison, target); } catch (cause) { setProblem(cause?.message || "The diagram could not be made."); } finally { drawingRef.current = false; }
  };
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const counts = comparison && !comparison.error ? countChanges(comparison) : null;
  const ready = Boolean(counts?.all);
  useEffect(() => { onReady(ready ? { draw: (target) => drawRef.current(target) } : null); return () => onReady(null); }, [onReady, ready]);
  const files = join ? "Choose files" : "Choose a file";

  return <section className="devops-compare" aria-label="Compare two versions" onDragEnter={drag} onDragOver={drag} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(""); }} onDrop={drop}>
    <input ref={fileRef} type="file" accept={accept} multiple={Boolean(join)} hidden onChange={pick} aria-label="File to compare" />
    <div className="devops-compare-sides">
      <div data-side="old" role="group" aria-label="Old version" className={`${old ? "" : "is-empty"}${over === "old" ? " is-over" : ""}`}>
        <h3>Old version{old?.tracking && <span className="devops-compare-live" title="Everything you change in the editor from now on shows up below">Tracking your edits</span>}</h3>
        {old && <p title={old.name}><strong>{old.name}</strong> <small>{linesOf(old.text)}</small></p>}
        {(!old || editing) && <textarea aria-label="Text of the old version" value={old?.text || ""} spellCheck="false" autoCapitalize="off" autoCorrect="off" placeholder={`Paste it here, or drop ${join ? "files" : "a file"}`} onChange={write} />}
        <div>
          {!old && <button type="button" className="is-main" onClick={() => choose("old")}>{files}</button>}
          {old && <>
            <button type="button" onClick={() => setEditing((open) => !open)} aria-expanded={editing}>{editing ? "Hide text" : "Show text"}</button>
            <button type="button" onClick={() => { setOld(null); setEditing(false); setProblem(""); }}>{old.tracking ? "Stop tracking" : "Remove"}</button>
          </>}
        </div>
      </div>
      {old ? <button type="button" className="devops-compare-swap" onClick={swap} aria-label="Swap old and new" title="Swap old and new">⇄</button> : <span className="devops-compare-swap" aria-hidden="true">→</span>}
      <div data-side="new" role="group" aria-label="New version" className={over === "new" ? "is-over" : ""}>
        <h3>New version</h3>
        <p>{text.trim() ? <><strong>{isLoaded ? loaded.name : "Text in the editor"}</strong> <small>{linesOf(text)}</small></> : "The editor is empty."}</p>
        <div>
          <button type="button" onClick={() => choose("new")} title="It replaces the text in the editor">{files}</button>
          {isLoaded && <button type="button" onClick={() => { onText(loaded.before); setLoaded(null); }} title="Bring back the text that was in the editor">Undo</button>}
        </div>
      </div>
    </div>
    {problem && <p className="is-problem" role="alert">{problem}</p>}
    {!old && <>
      {text.trim() && <p className="devops-compare-keep">No old file? <button type="button" onClick={() => { setOld({ name: "Text before your edits", text, tracking: true }); setProblem(""); }}>Track my edits from now on</button></p>}
      <div className="devops-compare-example" aria-label="What you will see">
        <h4>What you will see</h4>
        <ul>{EXAMPLE.map(([status, sign, word, about]) => <li key={status} className={`is-${status}`}><i aria-hidden="true">{sign}</i><strong>{word}</strong> {about}</li>)}</ul>
        <p>And the same as a diagram, in these colours.</p>
      </div>
    </>}
    {comparison?.error && <p className="is-problem" role="alert">{comparison.error}</p>}
    {old && !text.trim() && <p>Write the new version in the editor, or choose its file.</p>}
    {old && counts && <>
      <div className="devops-compare-result">
        <p role="status">{counts.all ? ["added", "removed", "changed"].filter((status) => counts[status]).map((status) => <span key={status} className={`is-${status}`}>{counts[status]} {status}</span>) : old.text === text ? "Both are the same so far. Edit the text in the editor and the changes show up here." : "Nothing changed. Comments and the order of the text do not count."}</p>
      </div>
      <ul>{comparison.items.map((item, index) => <li key={index} className={`is-${item.status}`}>
        <p>{item.open ? <button type="button" onClick={() => onOpen(item)} title="Show in the text">{item.name || item.kind}</button> : <strong>{item.name || item.kind}</strong>} <small>{STATUS_WORDS[item.status]} {item.kind}</small></p>
        {item.notes.length > 0 && <ul>{item.notes.map((note, i) => <li key={i} className={note.sign === "+" ? "is-added" : note.sign === "-" ? "is-removed" : ""}><i aria-label={SIGNS[note.sign][1]}>{SIGNS[note.sign][0]}</i>{note.text}</li>)}</ul>}
      </li>)}</ul>
    </>}
  </section>;
}
