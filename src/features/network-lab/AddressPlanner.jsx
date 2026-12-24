import { useMemo, useState } from "react";
import { planVlsm, splitEqually, summarize } from "./addressPlanner.js";
import { applyPlan, planTargets, shorterRoutes } from "./applyPlan.js";
import { sizeOf } from "./ipv4.js";
import { Choice } from "./NetworkFields.jsx";
import NetIcon from "./NetworkIcons.jsx";

const SHOWN = 64;
const Working = ({ lines }) => <details className="nl-working"><summary>Show the working</summary>{lines.map((line) => <p key={line} className="nl-mono">{line}</p>)}</details>;

/** Planned networks, each with a place it can go to. */
function Result({ subnets, lab, onApply, named }) {
  const targets = useMemo(() => planTargets(lab), [lab]);
  const [chosen, setChosen] = useState({});
  const [preview, setPreview] = useState(null);
  const choices = subnets.slice(0, SHOWN).flatMap((net, index) => { const target = targets.find((item) => `${item.device} ${item.port}` === chosen[index]); return target ? [{ network: net.network, prefix: net.prefix, device: target.device, port: target.port }] : []; });
  return (<>
    <div className="nl-subnets">
      {subnets.slice(0, SHOWN).map((net, index) => (
        <div className="nl-subnet" key={net.cidr}>
          <div><strong className="nl-mono">{net.cidr}</strong>{named && <em>{net.name}</em>}<small>{net.hosts.toLocaleString("en")} usable{named ? `, ${net.need} needed` : ""}</small></div>
          <dl><dt>Machines</dt><dd>{net.first} – {net.last}</dd><dt>Broadcast</dt><dd>{net.broadcast}</dd><dt>Mask</dt><dd>{net.mask}</dd><dt>Wildcard</dt><dd>{net.wildcard}</dd></dl>
          {targets.length > 0 && <select aria-label={`Where ${net.cidr} goes`} value={chosen[index] || ""} onChange={(event) => { setChosen({ ...chosen, [index]: event.target.value }); setPreview(null); }}><option value="">Use it for…</option>{targets.map((target) => <option key={target.label} value={`${target.device} ${target.port}`}>{target.label}{target.now ? ` (now ${target.now})` : ""}</option>)}</select>}
        </div>
      ))}
      {subnets.length > SHOWN && <p className="nl-hint">The first {SHOWN} of {subnets.length.toLocaleString("en")} are shown.</p>}
    </div>
    {choices.length > 0 && !preview && <button type="button" className="nl-btn is-main" onClick={() => setPreview(applyPlan(lab, choices))}>Apply to network…</button>}
    {preview?.error && <p className="nl-error" role="alert">{preview.error}</p>}
    {preview?.changes && <div className="nl-box"><strong>These change:</strong><ul className="nl-changes">{preview.changes.map((change) => <li key={change} className="nl-mono">{change}</li>)}</ul><div className="nl-row"><button type="button" className="nl-btn is-main" onClick={() => { onApply(preview.lab, preview.changes.length); setPreview(null); setChosen({}); }}>Apply</button><button type="button" className="nl-btn" onClick={() => setPreview(null)}>Cancel</button></div></div>}
  </>);
}

function Equal({ lab, onApply }) {
  const [base, setBase] = useState("192.168.1.0/24"), [by, setBy] = useState("networks"), [amount, setAmount] = useState("4");
  const plan = useMemo(() => splitEqually(base, by, amount), [base, by, amount]);
  return (<>
    <p className="nl-hint">Cut one network into equal parts.</p>
    <label className="nl-field">Network<input className="nl-mono" value={base} spellCheck={false} onChange={(event) => setBase(event.target.value)} /></label>
    <div className="nl-row"><Choice label="What you know" value={by} options={[["networks", "Networks"], ["hosts", "Machines in each"]]} onChange={setBy} /><input className="nl-number" type="number" min="1" aria-label={by === "hosts" ? "Machines in each network" : "Number of networks"} value={amount} onChange={(event) => setAmount(event.target.value)} /></div>
    {plan.error ? <p className="nl-error">{plan.error}</p> : <><p className="nl-answer"><b>{plan.total.toLocaleString("en")} × /{plan.prefix}</b>, each with {plan.subnets[0].hosts.toLocaleString("en")} usable addresses</p><Working lines={plan.working} /><Result key={plan.subnets[0].cidr} subnets={plan.subnets} lab={lab} onApply={onApply} /></>}
  </>);
}

function ByNeed({ lab, onApply }) {
  const [base, setBase] = useState("192.168.1.0/24");
  const [needs, setNeeds] = useState([{ name: "Sales", hosts: "100" }, { name: "Office", hosts: "50" }, { name: "Lab", hosts: "25" }, { name: "Router link", hosts: "2" }]);
  const plan = useMemo(() => planVlsm(base, needs.map((need) => ({ ...need, hosts: need.hosts === "" ? NaN : Number(need.hosts) }))), [base, needs]);
  const change = (index, patch) => setNeeds(needs.map((need, at) => (at === index ? { ...need, ...patch } : need)));
  return (<>
    <p className="nl-hint">Give each network only the room it needs (VLSM). Count the router’s address too.</p>
    <label className="nl-field">Network<input className="nl-mono" value={base} spellCheck={false} onChange={(event) => setBase(event.target.value)} /></label>
    <div className="nl-needs">
      {needs.map((need, index) => <div className="nl-row" key={index}><input aria-label={`Name of network ${index + 1}`} value={need.name} placeholder={`Network ${index + 1}`} onChange={(event) => change(index, { name: event.target.value })} /><input className="nl-number" type="number" min="1" aria-label={`Machines in ${need.name || `network ${index + 1}`}`} value={need.hosts} onChange={(event) => change(index, { hosts: event.target.value })} /><button type="button" className="nl-icon-btn" aria-label={`Remove ${need.name || `network ${index + 1}`}`} title="Remove" onClick={() => setNeeds(needs.filter((_, at) => at !== index))}><NetIcon name="close" size={14} /></button></div>)}
      <button type="button" className="nl-link" onClick={() => setNeeds([...needs, { name: "", hosts: "10" }])}>Add a network</button>
    </div>
    {plan.error ? <p className="nl-error">{plan.error}</p> : <>
      <div className="nl-space" role="img" aria-label={`${plan.used} of ${plan.size} addresses used`}>{plan.subnets.map((net, index) => <i key={net.cidr} title={`${net.name} ${net.cidr}`} style={{ flexGrow: sizeOf(net.prefix), opacity: 1 - (index % 4) * 0.18 }}>{sizeOf(net.prefix) / plan.size > 0.14 ? net.name : ""}</i>)}<i className="is-free" style={{ flexGrow: plan.size - plan.used }} /></div>
      <p className="nl-hint">{plan.used.toLocaleString("en")} of {plan.size.toLocaleString("en")} addresses used.{plan.free.length ? ` Free: ${plan.free.slice(0, 6).join(", ")}${plan.free.length > 6 ? "…" : ""}` : ""}</p>
      <Result key={plan.subnets.map((net) => net.cidr).join()} subnets={plan.subnets} lab={lab} onApply={onApply} named />
    </>}
  </>);
}

function Join({ lab, onApply }) {
  const [text, setText] = useState("10.0.0.0/24\n10.0.1.0/24\n10.0.2.0/24\n10.0.3.0/24");
  const result = useMemo(() => summarize(text), [text]);
  const shorter = useMemo(() => shorterRoutes(lab), [lab]);
  return (<>
    <p className="nl-hint">One route instead of many (supernetting).</p>
    {shorter.map((item) => <div className="nl-box" key={`${item.device} ${item.via} ${item.to[0]}`}><p><b>{item.name}</b> has {item.count} routes to {item.via} that fit in {item.to.length === 1 ? "one" : item.to.length}: <span className="nl-mono">{item.to.join(", ")}</span></p><button type="button" className="nl-btn" onClick={() => onApply(item.lab)}>Replace them</button></div>)}
    <label className="nl-field">Networks, one on each line<textarea className="nl-mono" rows={5} value={text} spellCheck={false} onChange={(event) => setText(event.target.value)} /></label>
    {result.error ? <p className="nl-error">{result.error}</p> : <>
      <p className="nl-answer"><b className="nl-mono">{result.summary.cidr}</b> covers all {result.count}</p>
      <p className="nl-hint nl-mono">ip route {result.summary.network} {result.summary.mask} &lt;next router&gt;</p>
      {result.extra > 0 ? <div className="nl-warning"><p>It also covers {result.extra.toLocaleString("en")} addresses that are not in your list. Traffic for them would go the same way.</p><p>To cover only yours: <span className="nl-mono">{result.exact.join(", ")}</span></p></div> : <p className="nl-good">It covers exactly these networks, nothing more.</p>}
      <Working lines={result.working} />
    </>}
  </>);
}

export default function AddressPlanner({ lab, onApply }) {
  const [part, setPart] = useState("need");
  return (<div className="nl-planner">
    <Choice label="What to work out" value={part} options={[["need", "By need", "VLSM"], ["equal", "Equal parts", "Subnetting"], ["join", "Join", "Supernetting"]]} onChange={setPart} />
    <div hidden={part !== "need"}><ByNeed lab={lab} onApply={onApply} /></div>
    <div hidden={part !== "equal"}><Equal lab={lab} onApply={onApply} /></div>
    <div hidden={part !== "join"}><Join lab={lab} onApply={onApply} /></div>
  </div>);
}
