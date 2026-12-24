import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import AddToTab from "../AddToTab.jsx";
import { readStudioDraft, writeStudioDraft } from "../devopsStudio.js";
import { STATUS_WORDS, countChanges } from "./comparison.js";
import "./studio-compare.css";

const MAX_BYTES = 2_000_000;
const SIGNS = { "+": ["+", "New"], "-": ["−", "Gone"], "~": ["~", "Changed"] };
const readOld = (id) => { try { const kept = JSON.parse(readStudioDraft(`${id}.old`) || "null"); return kept && typeof kept.text === "string" ? kept : null; } catch { return null; } };

/** The YAML files picked together as one text. */
export async function joinYamlFiles(files) {
  const texts = await Promise.all(files.map((file) => file.text()));
  return { text: texts.map((text) => text.replace(/^\s*---\s*\n/, "").trim()).join("\n---\n"), count: files.length, skipped: [] };
}

/**
 * The view that compares the text of a studio, the new version, with an older one. `compare(old, new)` gives a comparison
 * (see comparison.js), `join` makes one text of several files (without it one file can be picked), `onOpen(item)` shows a
 * change in the text, `onCreate(comparison, target)` draws it on a tab of its own ("tab") or one of `tabs` and gives false when that did not work, `onText` replaces the text.
 */
export default function StudioCompare({ id, text, onText, compare, accept, join = null, tabs = [], onOpen, onCreate }) {
  const [old, setOld] = useState(() => readOld(id)); // { name, text }
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const fileRef = useRef(null);
  useEffect(() => { writeStudioDraft(`${id}.old`, old ? JSON.stringify(old) : ""); }, [id, old]);
  const typed = useDeferredValue(text);
  const oldText = useDeferredValue(old?.text ?? "");
  const comparison = useMemo(() => (oldText.trim() && typed.trim() ? compare(oldText, typed) : null), [compare, oldText, typed]);

  const pick = async (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = "";
    if (!files.length) return;
    try {
      if (files.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) throw new Error("These files are too large to compare.");
      const joined = join ? await join(files) : { text: await files[0].text(), count: 1 };
      if (!joined.text.trim()) throw new Error("The file is empty.");
      setOld({ name: joined.count > 1 ? `${joined.count} files` : files.find((file) => !joined.skipped?.includes(file.name))?.name || files[0].name, text: joined.text });
      setEditing(false);
      setProblem("");
    } catch (cause) { setProblem(cause?.message || "The file could not be read."); }
  };
  const swap = () => { const now = text; onText(old.text); setOld({ name: "the text from the editor", text: now }); };
  const draw = async (target) => {
    setBusy(true);
    try { if (await onCreate(comparison, target) === false) setBusy(false); } catch (cause) { setProblem(cause?.message || "The diagram could not be made."); setBusy(false); }
  };
  const input = <input ref={fileRef} type="file" accept={accept} multiple={Boolean(join)} hidden onChange={pick} aria-label="Old version" />;

  if (!old) {
    return <section className="devops-compare" aria-label="Compare two versions">
      {input}
      <h3>Compare two versions</h3>
      <p>The text in the editor is the new version. Where is the old one?</p>
      <div className="devops-compare-buttons">
        <button type="button" className="is-main" onClick={() => fileRef.current?.click()}>Choose {join ? "files" : "a file"}</button>
        <button type="button" onClick={() => { setOld({ name: "pasted text", text: "" }); setEditing(true); }}>Paste it</button>
        <button type="button" onClick={() => setOld({ name: "the text as it was", text })} disabled={!text.trim()} title="Then edit the text, or import the new version">Keep the current text</button>
      </div>
      {problem && <p className="is-problem" role="alert">{problem}</p>}
    </section>;
  }

  const counts = comparison && !comparison.error ? countChanges(comparison) : null;
  return <section className="devops-compare" aria-label="Compare two versions">
    {input}
    <div className="devops-compare-old">
      <span>Old version: <strong>{old.name}</strong></span>
      <button type="button" onClick={() => setEditing((open) => !open)} aria-expanded={editing}>{editing ? "Hide" : "Show"}</button>
      <button type="button" onClick={() => fileRef.current?.click()}>Other file</button>
      <button type="button" onClick={swap} disabled={!old.text.trim()} title="The old version becomes the new one">Swap</button>
      <button type="button" onClick={() => { setOld(null); setEditing(false); setProblem(""); }}>Remove</button>
    </div>
    {editing && <textarea aria-label="Text of the old version" value={old.text} spellCheck="false" autoCapitalize="off" autoCorrect="off" placeholder="Paste the old version here" onChange={(event) => setOld({ ...old, text: event.target.value })} />}
    {problem && <p className="is-problem" role="alert">{problem}</p>}
    {comparison?.error && <p className="is-problem" role="alert">{comparison.error}</p>}
    {!comparison && <p>{old.text.trim() ? "Write, paste or import the new version in the editor." : "Paste the old version to see what changed."}</p>}
    {counts && <>
      <div className="devops-compare-result">
        <p role="status">{counts.all ? ["added", "removed", "changed"].filter((status) => counts[status]).map((status) => <span key={status} className={`is-${status}`}>{counts[status]} {status}</span>) : "Nothing changed. Comments and the order of the text do not count."}</p>
        {counts.all > 0 && <div>
          <AddToTab tabs={tabs.map((tab) => ({ ...tab, updates: false }))} disabled={busy} onPick={draw} />
          <button type="button" className="is-main" onClick={() => draw("tab")} disabled={busy} title="Open both versions as one diagram in a new tab">{busy ? "Opening…" : "Show as diagram"}</button>
        </div>}
      </div>
      <ul>{comparison.items.map((item, index) => <li key={index} className={`is-${item.status}`}>
        <p>{item.open ? <button type="button" onClick={() => onOpen(item)} title="Show in the text">{item.name || item.kind}</button> : <strong>{item.name || item.kind}</strong>} <small>{STATUS_WORDS[item.status]} {item.kind}</small></p>
        {item.notes.length > 0 && <ul>{item.notes.map((note, i) => <li key={i} className={note.sign === "+" ? "is-added" : note.sign === "-" ? "is-removed" : ""}><i aria-label={SIGNS[note.sign][1]}>{SIGNS[note.sign][0]}</i>{note.text}</li>)}</ul>}
      </li>)}</ul>
    </>}
  </section>;
}
