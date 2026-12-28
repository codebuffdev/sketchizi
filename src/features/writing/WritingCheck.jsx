import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import AiCheckButton from "./AiCheckButton.jsx";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { applyFix } from "./fieldText.js";
import { explain, issueKey } from "./grammarRules.js";
import { createWritingChecker, isWritingCheckSupported } from "./writingChecker.js";
import { ignoreIssue } from "./writingSettings.js";
import "./writing-check.css";

const HOVER_MS = 180;
const LEAVE_MS = 320;
const isNextKey = (event) => (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key === ".";

const FixLabel = ({ issue, fix }) => {
  if (fix.type === "remove" || (fix.type === "replace" && !fix.text)) return <>Remove {issue.words.trim() ? <del>{issue.words}</del> : "the space"}</>;
  if (fix.type === "insert") return <>{issue.words}<b>{fix.text}</b></>;
  return fix.text.trim() ? fix.text : "One space";
};

/**
 * Grammar help while writing. A mistake has a wavy blue line; pointing at it, or Ctrl+. from the keyboard, opens a small
 * card with the fixes. The text keeps the caret the whole time, so Enter and the arrows work the card only after Ctrl+.
 */
export default function WritingCheck() {
  const [card, setCard] = useState(null); // { issue, keyboard, active }
  const [place, setPlace] = useState(null);
  const [field, setField] = useState(null); // the text that can be checked with AI
  const cardRef = useRef(null);
  const checkerRef = useRef(null);
  const current = useRef(null);
  current.current = card;

  const close = useCallback(() => setCard(null), []);
  const fixIt = useCallback((issue, fix) => {
    setCard(null);
    if (!issue.field.isConnected) return;
    applyFix(issue.field, issue, fix);
    checkerRef.current?.recheck();
  }, []);

  useEffect(() => {
    if (!isWritingCheckSupported()) return undefined;
    const checker = createWritingChecker({ onHide: close, onField: setField });
    checkerRef.current = checker;
    let timer = 0, pending = null;
    const show = (issue) => { pending = null; setCard({ issue, keyboard: false, active: -1 }); };
    const onMove = (event) => {
      if (event.pointerType === "touch" || event.buttons) return;
      const open = current.current;
      if (open?.keyboard) return;
      if (cardRef.current?.contains(event.target)) { clearTimeout(timer); pending = null; return; }
      const issue = checker.issueAt(event.target, event.clientX, event.clientY);
      const next = issue || "none";
      if (issue && issue === open?.issue) { clearTimeout(timer); pending = null; return; }
      if (next === pending || (!issue && !open && !pending)) return;
      clearTimeout(timer);
      pending = next;
      timer = setTimeout(() => { pending = null; if (issue) show(issue); else close(); }, issue ? HOVER_MS : LEAVE_MS);
    };
    const onPress = (event) => {
      if (cardRef.current?.contains(event.target)) return;
      clearTimeout(timer);
      const issue = checker.issueAt(event.target, event.clientX, event.clientY);
      if (issue) show(issue); else if (current.current) close();
    };
    const onKey = (event) => {
      const open = current.current;
      if (isNextKey(event)) {
        const issue = checker.nextIssue(open?.issue);
        if (!issue) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        setCard({ issue, keyboard: true, active: 0 });
        return;
      }
      if (!open?.keyboard || ["Control", "Meta", "Shift", "Alt", "Escape"].includes(event.key)) return;
      const count = open.issue.fixes.length;
      if (!count) { close(); return; }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") setCard({ ...open, active: (open.active + (event.key === "ArrowDown" ? 1 : count - 1)) % count });
      else if (event.key === "Enter") fixIt(open.issue, open.issue.fixes[open.active]);
      else { close(); return; }
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    document.addEventListener("pointermove", onMove, true);
    document.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onKey, true);
      checker.destroy();
    };
  }, [close, fixIt]);

  const issue = card?.issue;
  useEffect(() => {
    if (!issue) return undefined;
    const scrolled = (event) => { if (event.target.contains?.(issue.field)) close(); };
    const release = closeOnEscape(close);
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("wheel", close, { capture: true, passive: true });
    window.addEventListener("resize", close);
    return () => {
      release();
      window.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("wheel", close, true);
      window.removeEventListener("resize", close);
    };
  }, [close, issue]);

  useLayoutEffect(() => {
    if (!issue) { setPlace(null); return; }
    const word = issue.range.getClientRects()[0] || issue.range.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = cardRef.current;
    const below = word.bottom + 7 + height <= window.innerHeight - 8;
    setPlace({ left: Math.max(8, Math.min(word.left - 6, window.innerWidth - width - 8)), top: below ? word.bottom + 7 : Math.max(8, word.top - height - 7) });
  }, [issue]);

  const aiButton = field ? <AiCheckButton key="ai" field={field} checker={checkerRef.current} hidden={Boolean(issue)} /> : null;
  if (!issue) return aiButton;
  const keepCaret = (event) => event.preventDefault();
  return (<>
    {aiButton}
    <div ref={cardRef} className="sk-writing-card" role="dialog" aria-label={issue.spelling ? "Spelling suggestion" : "Grammar suggestion"} style={place || { left: 0, top: 0, visibility: "hidden" }} onMouseDown={keepCaret} onPointerDown={keepCaret}>
      <p role="status">{explain(issue.message)}</p>
      <div className="sk-writing-fixes">
        {issue.fixes.map((fix, index) => (
          <button key={`${fix.type}${fix.text}`} type="button" className={index === Math.max(card.active, 0) ? "is-first" : ""} onClick={() => fixIt(issue, fix)}><FixLabel issue={issue} fix={fix} /></button>
        ))}
        <button type="button" className="sk-writing-ignore" title="Do not show this again" onClick={() => { close(); ignoreIssue(issueKey(issue)); }}>Ignore</button>
      </div>
    </div>
  </>);
}
