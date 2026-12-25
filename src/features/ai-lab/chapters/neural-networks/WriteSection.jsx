import { useEffect, useRef, useState } from "react";
import { Section } from "../../../network-lab/NetworkFields.jsx";
import { runCode } from "../../codeRunner.js";
import Columns from "../../parts/Columns.jsx";
import { TASKS, checkTask } from "./tasks.js";
import { show } from "./words.js";

const words = (value, digits = 4) => (Array.isArray(value) ? `[${value.map((item) => words(item, digits)).join(", ")}]` : typeof value === "number" ? show(value, digits) : value === null ? "not a number" : value?.not || "?");

/** Nothing here runs by itself: code from a file is only text until Run is pressed. */
export default function WriteSection({ work, setCode, clearCode, side, lit }) {
  const [id, setId] = useState(TASKS[0].id), [results, setResults] = useState({}), [busy, setBusy] = useState(false), [answer, setAnswer] = useState(false);
  const task = TASKS.find((item) => item.id === id), code = work.code.find((item) => item.id === id)?.text ?? task.starter, result = results[id], here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const forget = () => setResults((all) => ({ ...all, [id]: undefined }));
  const choose = (next) => { setId(next); setAnswer(false); };
  const run = async () => {
    if (busy) return;
    setBusy(true);
    const reply = await runCode({ code, name: task.id, calls: task.calls });
    if (!here.current) return;
    setResults((all) => ({ ...all, [task.id]: reply.error ? { ok: false, error: reply.error } : checkTask(task, reply.values) }));
    setBusy(false);
  };
  return (
    <Columns lit={lit}
      settings={<Section title="Five functions"><ol className="ai-tasks">{TASKS.map((item, index) => <li key={item.id}><button type="button" aria-current={item.id === id ? "true" : undefined} className={item.id === id ? "is-on" : ""} onClick={() => choose(item.id)}>{index + 1}. {item.title}{results[item.id] && <b>{results[item.id].ok ? "✓ right" : "✗ not yet"}</b>}</button></li>)}</ol><p className="nl-hint">This is optional. Everything else in the lab works without it.</p></Section>}
      stage={<>
        <div className="ai-step"><h3>{task.title}</h3><p>{task.say}</p></div>
        <label className="ai-only-read" htmlFor="ai-code">Your code for {task.title}</label>
        <textarea id="ai-code" className="nl-mono ai-editor" rows={11} spellCheck={false} autoCapitalize="off" autoCorrect="off" maxLength={5000} value={code} disabled={busy} onChange={(event) => { setCode(id, event.target.value); forget(); }} onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); run(); } }} />
        <div className="ai-keys"><button type="button" className="nl-btn is-main" disabled={busy} onClick={run}>{busy ? "Running…" : "Run and check"}</button><button type="button" className="nl-btn" onClick={() => { clearCode(id); forget(); }}>Start over</button><button type="button" className="nl-btn" aria-expanded={answer} onClick={() => setAnswer(!answer)}>{answer ? "Hide the answer" : "Show an answer"}</button><small className="ai-steps">Ctrl+Enter runs</small></div>
        <div role="status">{result && <p className={`ai-verdict ${result.ok ? "is-good" : "is-unstable"}`}><b aria-hidden="true">{result.ok ? "✓" : "✗"}</b><span>{result.error || result.text}</span></p>}</div>
        {result?.rows && <div className="ai-scroll"><table className="ai-table"><caption>Your numbers and the lab’s</caption><thead><tr><th scope="col">{task.id}(…)</th><th scope="col">Yours</th><th scope="col">Lab</th><th scope="col">Check</th></tr></thead><tbody>{result.rows.map((row, index) => <tr key={index}><th scope="row" className="nl-mono">{row.args.map((item) => words(item, 2)).join(", ")}</th><td>{words(row.got.length === 1 ? row.got[0] : row.got)}</td><td>{words(row.expected.length === 1 ? row.expected[0] : row.expected)}</td><td className={row.wrong.length ? "is-bad" : "is-ok"}>{row.wrong.length ? `✗ ${row.wrong.join(", ")}` : "✓"}</td></tr>)}</tbody></table></div>}
        {answer && <pre className="ai-code nl-mono" tabIndex={0} aria-label="An answer">{task.solution}</pre>}
      </>}
      side={side({
        plain: <><p>Write the five parts of a network yourself, in JavaScript. The lab calls your function with a few numbers and compares each result with its own.</p><p>Your code runs in a closed box: it can calculate, but it cannot reach the internet, your files or your account. After one second it is stopped.</p></>,
        numbers: <p>A result counts as right when it differs by less than one millionth. If one number is wrong, the check names it, for example dL/dw₂.</p>,
        code: <p>The five functions together are a network: neuron → activation → loss → gradient → update, again and again.</p>,
      })}
    />
  );
}
