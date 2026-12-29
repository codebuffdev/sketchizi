import { useLayoutEffect, useRef, useState } from "react";

/** A name or text typed in its place. `onDone(text)` answers with what is wrong with it; `null` leaves it as it was. */
export function NameEditor({ value, label, many = false, placeholder, onDone, onWrong }) {
  const [text, setText] = useState(value), [wrong, setWrong] = useState("");
  const box = useRef(null), over = useRef(false);
  useLayoutEffect(() => { box.current.focus({ preventScroll: true }); box.current.select(); }, []);
  const finish = (next, leaving) => {
    if (over.current) return;
    const error = onDone(next);
    if (!error) { over.current = true; return; }
    if (!leaving) { setWrong(error); return; }
    // Whoever clicks elsewhere is done with it: the old name stays, and the reason is said.
    over.current = true;
    onDone(null);
    onWrong?.(error);
  };
  const Box = many ? "textarea" : "input";
  return (
    <span className="nl-typing" data-text={text} onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
      <Box ref={box} rows={many ? 1 : undefined} value={text} placeholder={placeholder} aria-label={label} aria-invalid={Boolean(wrong)} spellCheck={many} autoComplete="off" maxLength={many ? 600 : 63}
        onChange={(event) => { setText(event.target.value); setWrong(""); }} onBlur={() => finish(text, true)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") { event.preventDefault(); finish(many ? text : null); }
          else if (event.key === "Enter" && (!many || event.ctrlKey || event.metaKey)) { event.preventDefault(); finish(text); }
        }} />
      {wrong && <span className="nl-wrong" role="alert">{wrong}</span>}
    </span>
  );
}

/** An area with its name, or a note. The inside of an area lets clicks through to the canvas; its edge and name hold it. */
export default function NetworkMark({ mark, selected, alone, editing, onDown, onResize, onEdit, onPick, onDone }) {
  const area = mark.kind === "area", place = { transform: `translate(${mark.x}px, ${mark.y}px)`, ...(area ? { width: mark.width, height: mark.height } : {}) };
  const hold = editing ? {} : {
    role: "button", tabIndex: 0, "aria-pressed": selected, "aria-label": area ? `Area ${mark.text}`.trim() : `Note: ${mark.text}`, onPointerDown: onDown, onDoubleClick: onEdit,
    onKeyDown: (event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); if (alone) onEdit(); else onPick(); } },
  };
  if (!area) return <div className={`nl-memo${selected ? " is-selected" : ""}`} style={place} {...hold}>{editing ? <NameEditor many value={mark.text} label="Text of the note" placeholder="Write a note" onDone={onDone} /> : mark.text}</div>;
  return (
    <div className={`nl-zone${selected ? " is-selected" : ""}`} style={place}>
      {["n", "e", "s", "w"].map((side) => <i key={side} className={`is-${side}`} onPointerDown={onDown} onDoubleClick={onEdit} />)}
      {(editing || mark.text || selected) && <span className={`nl-zone-name${mark.text ? "" : " is-empty"}`} title={editing ? undefined : `${mark.text || "Area"} (double-click to rename)`} {...hold}>{editing ? <NameEditor value={mark.text} label="Name of the area" placeholder="Name, such as Office" onDone={onDone} /> : mark.text || "Area"}</span>}
      {alone && !editing && ["nw", "ne", "sw", "se"].map((side) => <i key={side} className={`is-${side}`} onPointerDown={(event) => onResize(event, mark, side)} />)}
    </div>
  );
}
