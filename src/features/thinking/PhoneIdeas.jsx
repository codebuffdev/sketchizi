import { useState } from "react";
import { PhIcon, PhoneCorners, PhoneRow, PhoneSegment, PhoneSheet, useSheet } from "../../components/app/phone/phoneParts.jsx";
import { SEMANTIC_TYPES } from "./thinkingModel.js";

const KINDS = ["note", "question", "insight"].map((id) => [id, SEMANTIC_TYPES[id].label]);
const icon = (paths) => <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>;

/** Brainstorming on a phone: write an idea and add it. Everything else is behind the dots beside it. `tools` and `board`: rows for that sheet. */
export default function PhoneIdeas({ onAdd, tools, board, inHand, hint, onDone, onUndo, onRedo, onFit }) {
  const [kind, setKind] = useState("note");
  const [text, setText] = useState("");
  const [sheet, setSheet, close] = useSheet();
  const row = ({ label, note, icon: art, on, disabled, run }) => <PhoneRow key={label} art={art ? icon(art) : null} label={label} note={note} hint={on === undefined ? undefined : on ? "On" : "Off"} aria-label={label} aria-pressed={on} disabled={disabled} onClick={() => { close(); run(); }} />;
  return <>
    <PhoneCorners onUndo={onUndo} onRedo={onRedo} onFit={onFit} />
    {inHand && <div className="ph ph-hint" role="status"><span>{hint}</span><button type="button" onClick={onDone}>Done</button></div>}
    <form className="ph ph-ideas" aria-label="Add an idea" onSubmit={(event) => { event.preventDefault(); if (!text.trim()) return; onAdd(kind, text.trim()); setText(""); }}>
      <PhoneSegment label="Kind of idea" value={kind} options={KINDS} onChange={setKind} />
      <div>
        <button type="button" className="ph-icon" aria-label="Board tools" aria-haspopup="dialog" onClick={() => setSheet("more")}><PhIcon name="dots" /></button>
        <input value={text} maxLength={400} placeholder="Add an idea" aria-label="Add an idea" autoComplete="off" enterKeyHint="send" onChange={(event) => setText(event.target.value)} onKeyDown={(event) => event.stopPropagation()} />
        <button type="submit" className="ph-gold" disabled={!text.trim()}>Add</button>
      </div>
    </form>
    {sheet === "more" && <PhoneSheet title="Board tools" onClose={close}>{tools.map(row)}<hr />{board.map(row)}</PhoneSheet>}
  </>;
}
