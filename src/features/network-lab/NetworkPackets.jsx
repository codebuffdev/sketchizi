// The "Packets" panel: everything that was sent, and one of it step by step.
import { useEffect, useMemo, useRef, useState } from "react";
import { readingTime } from "../diagram-tour/tourWords.js";
import { contentsAt, sameSetup, totalsOf } from "./networkPackets.js";
import { Fold } from "./NetworkFields.jsx";
import NetIcon from "./NetworkIcons.jsx";

const outcome = (record) => (record.ok ? "answered" : `stopped at ${record.stops.findLast((stop) => stop.bad)?.name || record.stops.at(-1).name}`);
const plural = (number, word) => `${number} ${word}${number === 1 ? "" : "s"}`;

/** `watch`: `{ id, at }`, the record that is open and the stop it is at; `onWatch(id, at)` moves it, `onWatch(null)` goes back to the list. */
export default function NetworkPackets({ lab, records, watch, onWatch, onClear, onPing, onFix }) {
  const open = watch && records.find((record) => record.id === watch.id);
  if (open) return <Journey key={open.id} lab={lab} record={open} at={watch.at} onStep={(at) => onWatch(open.id, at)} onBack={() => onWatch(null)} onFix={onFix} />;
  if (!records.length) return <><p className="nl-hint">Every ping, web page, name and address request is kept here. Open one to see what each machine did with it.</p><button type="button" className="nl-btn nl-start" onClick={onPing}>Send a ping</button></>;
  return <History lab={lab} records={records} onWatch={onWatch} onClear={onClear} />;
}

function History({ lab, records, onWatch, onClear }) {
  const totals = useMemo(() => totalsOf(records), [records]);
  const cables = [...totals.links].map(([id, number]) => ({ link: lab.links.find((item) => item.id === id), number })).filter((item) => item.link).sort((a, b) => b.number - a.number);
  const end = ({ device, port }) => `${lab.devices.find((item) => item.id === device)?.name} ${port}`;
  return (<>
    <div className="nl-end"><span>{plural(totals.sent, "packet")}{totals.lost > 0 && <b className="nl-lost">{totals.lost} lost</b>}</span><button type="button" className="nl-link" onClick={onClear}>Clear</button></div>
    <ul className="nl-records">
      {[...records].reverse().map((record) => (
        <li key={record.id}><button type="button" onClick={() => onWatch(record.id, 0)}>
          <i className={`nl-dot ${record.ok ? "is-up" : "is-lost"}`} /><span><strong>{record.from} → {record.to}</strong><small>{record.kind}, {outcome(record)}</small></span><time>{record.time}</time>
        </button></li>
      ))}
    </ul>
    <Fold title="On each cable" note={plural(cables.length, "cable")}>
      <ul className="nl-counts">{cables.map(({ link, number }) => <li key={link.id}><span>{end(link.a)} – {end(link.b)}</span><b>{number}</b></li>)}</ul>
    </Fold>
    {totals.stopped.size > 0 && <Fold title="Lost at" note={plural(totals.stopped.size, "machine")}><ul className="nl-counts">{[...totals.stopped].map(([name, number]) => <li key={name}><span>{name}</span><b>{number}</b></li>)}</ul></Fold>}
  </>);
}

function Journey({ lab, record, at, onStep, onBack, onFix }) {
  const [playing, setPlaying] = useState(false);
  const { stops } = record, stop = stops[at], last = at === stops.length - 1, card = useRef(null);
  const step = useRef(onStep);
  step.current = onStep;
  useEffect(() => {
    if (!playing) return undefined;
    if (last) { setPlaying(false); return undefined; }
    const timer = window.setTimeout(() => step.current(at + 1), readingTime(stop.lines.join(" ")) * 0.7);
    return () => window.clearTimeout(timer);
  }, [at, last, playing, stop]);
  // Jumping from the list below must not leave what it says out of sight.
  useEffect(() => { card.current?.scrollIntoView({ block: "nearest" }); }, [at]);
  const go = (index) => { setPlaying(false); onStep(index); };
  const contents = contentsAt(stops, at);
  return (<>
    <div className="nl-journey-head"><button type="button" className="nl-link" onClick={onBack}>‹ All packets</button><strong>{record.kind}: {record.from} → {record.to}</strong><small className={record.ok ? "" : "nl-lost"}>{outcome(record)}</small></div>
    {!sameSetup(lab, record.lab) && <p className="nl-hint">The network has changed since. This is what happened then.</p>}
    <div ref={card} className={`nl-stop${stop.bad ? " is-bad" : ""}`} aria-live="polite">
      <h3>{stop.name}<small>{stop.message ? `${stop.message}, ` : ""}{stop.way === "back" ? "on the way back" : "on the way there"}</small></h3>
      {stop.lines.map((line) => <p key={line}>{line}</p>)}
      {last && record.fix && <button type="button" className="nl-btn is-main" onClick={() => onFix(record.fix)}>{record.fix.label}</button>}
    </div>
    <div className="nl-journey-keys">
      <small>{at + 1} of {stops.length}</small>
      <button type="button" className="nl-btn" disabled={!at} onClick={() => go(at - 1)}>Back</button>
      <button type="button" className="nl-icon-btn" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"} onClick={() => { if (!playing && last) onStep(0); setPlaying(!playing); }}><NetIcon name={playing ? "pause" : "play"} size={16} /></button>
      <button type="button" className="nl-btn is-main" disabled={last} onClick={() => go(at + 1)}>Next</button>
    </div>
    <section className="nl-section"><h3>Inside the packet</h3>
      <dl className="nl-contents">{contents.map(({ key, label, value, was }) => <div key={key} className={was ? "is-new" : ""}><dt>{label}</dt><dd>{value}{was && <small>was {was}</small>}</dd></div>)}</dl>
    </section>
    <section className="nl-section"><h3>The whole way</h3>
      <ol className="nl-way">{stops.map((item, index) => <li key={index}><button type="button" aria-current={index === at ? "step" : undefined} className={`is-${item.way}${item.bad ? " is-bad" : ""}`} onClick={() => go(index)}><i />{item.name}<small>{item.message || (index && stops[index - 1].way !== item.way ? "answers" : "")}</small></button></li>)}</ol>
    </section>
  </>);
}
