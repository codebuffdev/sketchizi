import { useEffect, useRef, useState } from "react";

/** The chapter that is open, and a small menu with the others. Arrow keys move, Escape or a click elsewhere closes. */
export default function ChapterMenu({ chapters, chapter, onChoose }) {
  const [open, setOpen] = useState(false), root = useRef(null), button = useRef(null), at = chapters.indexOf(chapter);
  const items = () => [...(root.current?.querySelectorAll('[role^="menuitem"]') || [])];
  useEffect(() => {
    if (!open) return undefined;
    items()[at]?.focus();
    const away = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, at]);
  const close = () => { setOpen(false); button.current?.focus(); };
  const onKeyDown = (event) => {
    if (!open) return;
    if (event.key === "Escape") { event.stopPropagation(); close(); return; }
    if (event.key === "Tab") { setOpen(false); return; }
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key], all = items();
    if (!move) return;
    event.preventDefault();
    all[(all.indexOf(document.activeElement) + move + all.length) % all.length]?.focus();
  };
  return (
    <div ref={root} className="ai-chapter" onKeyDown={onKeyDown}>
      <button ref={button} type="button" className="is-chapter" aria-haspopup="menu" aria-expanded={open} aria-label={`Chapter ${at + 1}: ${chapter.title}. Choose a chapter`} title={`Chapter ${at + 1}: ${chapter.title}`} onClick={() => setOpen(!open)}>Ch. {at + 1}<svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="m2 3.500 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      {open && (
        <div className="ai-chapters" role="menu" aria-label="Chapters">
          {chapters.map((item, index) => <button key={item.id} type="button" role="menuitemradio" aria-checked={item === chapter} onClick={() => { close(); onChoose(item.id); }}><b>{index + 1}</b><span><strong>{item.title}</strong><small>{item.about}</small></span></button>)}
        </div>
      )}
    </div>
  );
}
