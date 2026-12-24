import { useEffect, useRef, useState } from "react";
import "@fontsource-variable/fira-code";
import { completeLine, promptOf, runLine } from "./networkCli.js";

const MAX_LINES = 600;
const kindOfLine = (text) => (text.startsWith("» ") ? "is-hint" : text.startsWith("% ") || text.startsWith("%I") || text.startsWith("%N") || text.startsWith("%D") ? "is-error" : "");

/** `session`: `{ state, lines, history }`, kept by the tab so that switching between machines does not close a terminal. */
export default function NetworkTerminal({ lab, device, session, onSession, onRun }) {
  const [draft, setDraft] = useState("");
  const [back, setBack] = useState(0);
  const inputRef = useRef(null), endRef = useRef(null);
  const prompt = promptOf(device, session.state);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [session.lines]);
  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, [device.id]);

  const print = (lines, more = {}) => onSession({ ...session, ...more, lines: [...session.lines, ...lines].slice(-MAX_LINES) });
  const run = (text) => {
    if (device.config && /^(cls|clear)$/i.test(text.trim())) { onSession({ ...session, lines: [] }); setDraft(""); return; }
    const result = runLine(lab, device.id, session.state, text);
    const history = text.trim() && session.history.at(-1) !== text ? [...session.history, text].slice(-100) : session.history;
    print([{ prompt, text }, ...result.out.map((line) => ({ text: line }))], { state: result.session, history });
    setBack(0);
    onRun(result);
    return result;
  };
  const onKeyDown = (event) => {
    event.stopPropagation();
    if (event.key === "Enter") { event.preventDefault(); run(draft); setDraft(""); }
    else if (event.key === "?" && !event.ctrlKey && session.state.mode !== "host") { event.preventDefault(); const out = runLine(lab, device.id, session.state, `${draft}?`).out; print([{ prompt, text: `${draft}?` }, ...out.map((line) => ({ text: line }))]); }
    else if (event.key === "Tab" && !event.shiftKey && draft.trim()) { event.preventDefault(); const done = completeLine(lab, device.id, session.state, draft); setDraft(done.line); if (done.choices.length > 1) print([{ prompt, text: draft }, { text: `  ${done.choices.join("   ")}` }]); }
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); const next = Math.max(0, Math.min(session.history.length, back + (event.key === "ArrowUp" ? 1 : -1))); setBack(next); setDraft(next ? session.history[session.history.length - next] : ""); }
    else if (event.ctrlKey && event.key.toLowerCase() === "c" && !window.getSelection()?.toString()) { event.preventDefault(); print([{ prompt, text: `${draft}^C` }]); setDraft(""); }
  };
  const onPaste = (event) => {
    const text = event.clipboardData.getData("text/plain");
    if (!/\r?\n/.test(text.trim())) return;
    event.preventDefault();
    // Several lines are run one after the other, as on a real one.
    let next = lab, state = session.state, last = null;
    const lines = [];
    for (const line of (draft + text).split(/\r?\n/)) {
      const before = promptOf(next.devices.find((item) => item.id === device.id), state);
      last = runLine(next, device.id, state, line);
      lines.push({ prompt: before, text: line }, ...last.out.map((item) => ({ text: item })));
      next = last.lab; state = last.session;
    }
    setDraft("");
    print(lines, { state });
    onRun({ ...last, lab: next });
  };
  return (
    <div className="nl-terminal" onClick={() => { if (!window.getSelection()?.toString()) inputRef.current?.focus({ preventScroll: true }); }}>
      <div className="nl-terminal-lines" role="log" aria-label={`Terminal of ${device.name}`}>
        {!session.lines.length && <pre className="is-hint">{session.state.mode === "host" ? "Try: ipconfig, ping 192.168.1.1, or help" : "Try: enable, then ? to see what you can type"}</pre>}
        {session.lines.map((line, index) => <pre key={index} className={line.prompt ? "" : kindOfLine(line.text)}>{line.prompt && <b>{line.prompt} </b>}{line.text || " "}</pre>)}
        <div className="nl-terminal-input" ref={endRef}><b>{prompt}&nbsp;</b><input ref={inputRef} className="nl-line" value={draft} spellCheck={false} autoCapitalize="off" autoComplete="off" autoCorrect="off" aria-label={`Type a command for ${device.name}`} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKeyDown} onPaste={onPaste} /></div>
      </div>
    </div>
  );
}
