// The forms for what a router does besides routing: NAT, access rules, OSPF and names.
import { useState } from "react";
import { cidr, networkOf, parseCidr, parseIp, wildcardOf, formatIp } from "./ipv4.js";
import { patchConfig, patchPort, routerPorts } from "./networkModel.js";
import { interfacesOf, mainAddress } from "./networkLinks.js";
import { natOf, outsideIp, portsToInternet, setupNat, sideOf } from "./networkNat.js";
import { cleanName, isName } from "./networkNames.js";
import { areaOf, ospfFor, ospfNeighbours } from "./networkOspf.js";
import { ANY, addRuleSmart, linesOf, ruleWords } from "./networkRules.js";
import { routesOf } from "./networkSim.js";
import { Field, Fold, Toggle } from "./NetworkFields.jsx";
import NetIcon from "./NetworkIcons.jsx";

const Remove = ({ label, onClick }) => <button type="button" className="nl-icon-btn" aria-label={label} title="Remove" onClick={onClick}><NetIcon name="trash" size={14} /></button>;
const byText = (lab, text) => lab.devices.find((device) => device.name.toLowerCase() === text.trim().toLowerCase());
/** "any", an address, a network or the name of a machine. */
function placeFrom(lab, text) {
  const word = text.trim();
  if (!word || /^(any|anywhere|all|everything|everyone)$/i.test(word)) return { place: { ...ANY } };
  if (parseIp(word) !== null) return { place: { ip: word, wild: "0.0.0.0" } };
  const named = byText(lab, word), ip = named && mainAddress(named);
  if (named) return ip ? { place: { ip, wild: "0.0.0.0" } } : { error: `${named.name} has no address yet.` };
  const read = parseCidr(word);
  return read.error ? { error: `“${word}” is neither a machine nor a network such as 192.168.1.0/24.` } : { place: { ip: formatIp(networkOf(read.ip, read.prefix)), wild: wildcardOf(read.prefix) } };
}
const placesOf = (lab) => [...new Map(lab.devices.flatMap((device) => interfacesOf(device).filter((item) => item.ip && device.kind === "router").map((item) => [cidr(networkOf(item.ip, item.prefix), item.prefix), `${device.name} ${item.name}`]))), ...lab.devices.filter((device) => ["pc", "server"].includes(device.kind) && mainAddress(device)).map((device) => [device.name, mainAddress(device)])];

/* ------------------------------------------------------------------ access rules */
const WHAT = { all: ["Everything", { proto: "ip" }], web: ["Web pages", { proto: "tcp", port: { op: "eq", a: 80 } }], https: ["Secure web", { proto: "tcp", port: { op: "eq", a: 443 } }], ping: ["Pings", { proto: "icmp" }], pong: ["Ping answers", { proto: "icmp", icmp: "echo-reply" }], dns: ["Names (DNS)", { proto: "udp", port: { op: "eq", a: 53 } }], open: ["Answers", { proto: "tcp", established: true }] };
export function RulesSection({ lab, device, commit, open }) {
  const acls = device.config.acls || [], ports = routerPorts(device.config).filter(([, port]) => port.ip);
  const save = (next) => commit(patchConfig(lab, device.id, { acls: next }));
  const add = () => {
    let number = 101;
    while (acls.some((list) => list.name === String(number))) number += 1;
    save([...acls, { name: String(number), kind: "extended", rules: [{ seq: 10, action: "permit", proto: "ip", from: { ...ANY }, to: { ...ANY } }] }]);
  };
  const usedByNat = new Set(natOf(device).rules.map((rule) => rule.acl));
  const shown = acls.filter((list) => !usedByNat.has(list.name));
  return (
    <Fold title="Who may go where" note={shown.length ? `${shown.length} ${shown.length === 1 ? "list" : "lists"}` : "everyone everywhere"} open={open}>
      {!shown.length && <p className="nl-hint">A list of rules at a port lets packets through or blocks them (a firewall, or access list).</p>}
      {shown.map((list) => <RuleList key={list.name} lab={lab} device={device} list={list} ports={ports} commit={commit} onSave={(rules) => save(acls.map((item) => (item === list ? { ...list, rules } : item)))} />)}
      <button type="button" className="nl-link" onClick={add}>Add a list of rules</button>
    </Fold>
  );
}
function RuleList({ lab, device, list, ports, commit, onSave }) {
  const [draft, setDraft] = useState({ action: "deny", what: "all", from: "", to: "" });
  const [error, setError] = useState("");
  const places = ports.flatMap(([name, port]) => [["in", port.aclIn], ["out", port.aclOut]].filter(([, used]) => used === list.name).map(([way]) => `${name} ${way}`));
  const lines = linesOf(list), last = lines.at(-1), isAll = (place) => !place || place.wild === ANY.wild, endsOpen = last?.action === "permit" && isAll(last.from) && isAll(last.to) && (!last.proto || last.proto === "ip");
  const clear = () => ports.reduce((next, [name, port]) => (port.aclIn === list.name || port.aclOut === list.name ? patchPort(next, device.id, name, { ...(port.aclIn === list.name ? { aclIn: "" } : {}), ...(port.aclOut === list.name ? { aclOut: "" } : {}) }) : next), lab);
  const move = (value) => { const [name, way] = value.split(" "); commit(name ? patchPort(clear(), device.id, name, { [way === "in" ? "aclIn" : "aclOut"]: list.name }) : clear()); };
  const set = (change) => { setDraft({ ...draft, ...change }); setError(""); };
  const datalist = `nl-places-${device.id}-${list.name}`;
  return (
    <div className="nl-box">
      <div className="nl-box-head"><strong>{list.name}</strong><small /><Remove label={`Remove list ${list.name}`} onClick={() => commit(patchConfig(clear(), device.id, (config) => ({ acls: config.acls.filter((item) => item.name !== list.name) })))} /></div>
      <label className="nl-end"><span>Checks packets</span><select value={places[0] || ""} onChange={(event) => move(event.target.value)}><option value="">nowhere yet</option>{ports.flatMap(([name]) => [["in", "coming in at"], ["out", "going out at"]].map(([way, words]) => <option key={`${name} ${way}`} value={`${name} ${way}`}>{words} {name}</option>))}</select></label>
      {places.length > 1 && <p className="nl-hint">Also at {places.slice(1).join(", ")}.</p>}
      <ol className="nl-rules">
        {list.rules.map((rule) => <li key={rule.seq} className={rule.action ? `is-${rule.action}` : "is-note"}><span>{rule.action ? ruleWords(rule) : rule.remark}</span><Remove label="Remove this rule" onClick={() => onSave(list.rules.filter((item) => item !== rule))} /></li>)}
        {!endsOpen && lines.length > 0 && <li className="is-deny"><span>Block everything else <small>(always, at the end)</small></span><button type="button" className="nl-link" onClick={() => onSave([...list.rules, { action: "permit", seq: (list.rules.at(-1)?.seq || 0) + 10, from: { ...ANY }, ...(list.kind === "extended" ? { proto: "ip", to: { ...ANY } } : {}) }])}>Allow instead</button></li>}
      </ol>
      <form className="nl-rule-add" onSubmit={(event) => {
        event.preventDefault();
        const from = placeFrom(lab, draft.from), to = placeFrom(lab, draft.to);
        if (from.error || to.error) { setError(from.error || to.error); return; }
        const rule = { action: draft.action, from: from.place, ...(list.kind === "extended" ? { ...WHAT[draft.what][1], to: to.place } : {}) };
        onSave(addRuleSmart(device.config.acls, list.name, rule).find((item) => item.name === list.name).rules);
        setDraft({ ...draft, from: "", to: "" });
      }}>
        <select aria-label="Allow or block" value={draft.action} onChange={(event) => set({ action: event.target.value })}><option value="deny">Block</option><option value="permit">Allow</option></select>
        {list.kind === "extended" && <select aria-label="What" value={draft.what} onChange={(event) => set({ what: event.target.value })}>{Object.entries(WHAT).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</select>}
        <input list={datalist} aria-label="From" placeholder="from anywhere" value={draft.from} onChange={(event) => set({ from: event.target.value })} />
        {list.kind === "extended" && <input list={datalist} aria-label="To" placeholder="to anywhere" value={draft.to} onChange={(event) => set({ to: event.target.value })} />}
        <button type="submit" className="nl-btn">Add rule</button>
        <datalist id={datalist}>{placesOf(lab).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</datalist>
      </form>
      {error && <p className="nl-error" role="alert">{error}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ NAT */
export function NatSection({ lab, device, commit, open }) {
  const nat = natOf(device), ports = routerPorts(device.config).filter(([, port]) => port.ip), [toInternet] = portsToInternet(lab, device);
  const outside = routerPorts(device.config).find(([name]) => sideOf(device, name) === "outside")?.[0] || "", on = nat.rules.length > 0 || nat.statics.length > 0;
  const [draft, setDraft] = useState({ port: "80", to: "" });
  const [error, setError] = useState("");
  const turnOff = () => {
    let next = lab;
    for (const [name, port] of routerPorts(device.config)) if (port.nat) next = patchPort(next, device.id, name, { nat: "" });
    const lists = new Set(nat.rules.map((rule) => rule.acl));
    commit(patchConfig(next, device.id, (config) => ({ nat: null, acls: (config.acls || []).filter((list) => !lists.has(list.name) || routerPorts(config).some(([, port]) => port.aclIn === list.name || port.aclOut === list.name)) })));
  };
  const turnOn = (port) => commit(setupNat(lab, device.id, port, routesOf(lab, device)));
  const saveStatics = (statics) => commit(patchConfig(lab, device.id, { nat: { ...nat, statics } }));
  const shared = nat.rules[0];
  return (
    <Fold title="Share one Internet address (NAT)" open={open} note={on ? "on" : "off"}>
      {!on ? <>
        <p className="nl-hint">Private addresses do not exist on the Internet. The router swaps them for its own public one.</p>
        {ports.length ? <button type="button" className="nl-btn" onClick={() => turnOn(toInternet || ports.at(-1)[0])}>Turn on at {toInternet || ports.at(-1)[0]}</button> : <p className="nl-hint">First give a port an address.</p>}
      </> : <>
        <label className="nl-end"><span>Leads to the Internet</span><select value={outside} onChange={(event) => { const port = event.target.value; let next = patchPort(lab, device.id, outside || port, { nat: "inside" }); next = patchPort(next, device.id, port, { nat: "outside" }); commit(patchConfig(next, device.id, { nat: { ...nat, rules: nat.rules.map((rule) => (rule.port ? { ...rule, port } : rule)) } })); }}>{!outside && <option value="">choose a port</option>}{ports.map(([name, port]) => <option key={name} value={name}>{name} ({port.ip})</option>)}</select></label>
        {shared && <p className="nl-hint">{shared.port ? `Everyone inside is seen as ${outsideIp(device, { outside: shared.port }) || "…"}.` : `Machines inside get an address from the pool ${shared.pool}.`}</p>}
        {nat.statics.map((entry) => <div className="nl-route" key={`${entry.outside} ${entry.proto || ""} ${entry.outsidePort || ""}`}><span className="nl-mono">{entry.proto ? `port ${entry.outsidePort} → ${entry.inside}:${entry.insidePort}` : `${entry.outside} ↔ ${entry.inside}`}</span><Remove label="Remove" onClick={() => saveStatics(nat.statics.filter((item) => item !== entry))} /></div>)}
        <form className="nl-row nl-add" onSubmit={(event) => {
          event.preventDefault();
          const named = byText(lab, draft.to), inside = named ? mainAddress(named) : draft.to.trim(), port = Number(draft.port);
          if (parseIp(inside) === null) { setError(named ? `${named.name} has no address yet.` : `“${draft.to}” is neither a machine nor an address.`); return; }
          if (!Number.isInteger(port) || port < 1 || port > 65535) { setError("A port is 1 to 65535."); return; }
          if (!outside) { setError("Choose the port that leads to the Internet first."); return; }
          setError(""); setDraft({ port: "80", to: "" });
          saveStatics([...nat.statics.filter((item) => item.outsidePort !== port || item.proto !== "tcp"), { inside, outside, proto: "tcp", insidePort: port, outsidePort: port }]);
        }}>
          <input className="nl-number" aria-label="Port" value={draft.port} inputMode="numeric" onChange={(event) => setDraft({ ...draft, port: event.target.value })} />
          <input aria-label="Machine inside" placeholder="to machine" list={`nl-inside-${device.id}`} value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
          <button type="submit" className="nl-btn" disabled={!draft.to.trim()}>Open port</button>
          <datalist id={`nl-inside-${device.id}`}>{lab.devices.filter((item) => ["pc", "server"].includes(item.kind) && mainAddress(item)).map((item) => <option key={item.id} value={item.name}>{mainAddress(item)}</option>)}</datalist>
        </form>
        {error && <p className="nl-error" role="alert">{error}</p>}
        <button type="button" className="nl-link" onClick={turnOff}>Turn NAT off</button>
      </>}
    </Fold>
  );
}

/* ------------------------------------------------------------------ OSPF */
export function OspfSection({ lab, device, commit, open }) {
  const { ospf } = device.config, ports = interfacesOf(device).filter((item) => item.ip), others = ospf ? ospfNeighbours(lab, device) : [];
  const set = (change) => commit(patchConfig(lab, device.id, { ospf: { ...ospf, ...change } }));
  const out = portsToInternet(lab, device);
  /** One line for each port, so that each can be switched by itself. */
  const setPort = (name, area) => set({ networks: ports.flatMap((item) => { const now = item.name === name ? area : areaOf(device, item); return now === null ? [] : [{ net: formatIp(networkOf(item.ip, item.prefix)), wild: wildcardOf(item.prefix), area: now }]; }) });
  return (
    <Fold title="Find routes by itself (OSPF)" open={open} note={ospf ? `${others.length} ${others.length === 1 ? "neighbour" : "neighbours"}` : "off"}>
      <div className="nl-end"><span>{ospf ? "Exchanges routes with other routers" : "Routers tell each other what they know"}</span><Toggle on={Boolean(ospf)} label="OSPF" onChange={(on) => commit(patchConfig(lab, device.id, { ospf: on ? ospfFor(lab, device, (item) => out.includes(item.name)) : null }))} /></div>
      {ospf && <>
        <p className="nl-hint">{others.length ? `Talks to ${[...new Set(others.map((item) => item.name))].join(", ")}.` : "No other router answers yet. Turn OSPF on there too."}</p>
        {ports.map((item) => { const area = areaOf(device, item); return <div className="nl-swport" key={item.name}><span><strong>{item.name}</strong><small>{cidr(networkOf(item.ip, item.prefix), item.prefix)}</small></span>{area !== null && <label className="nl-area">Area<input className="nl-mono" inputMode="numeric" value={area} onChange={(event) => { const next = Number(event.target.value); if (Number.isInteger(next) && next >= 0 && next < 2 ** 32) setPort(item.name, next); }} /></label>}<Toggle small on={area !== null} label={`Include ${item.name}`} onChange={(on) => setPort(item.name, on ? 0 : null)} /></div>; })}
        <div className="nl-end"><span>Tell the others the way to the Internet</span><Toggle on={Boolean(ospf.defaultRoute)} label="Tell the others the way to the Internet" onChange={(on) => set({ defaultRoute: on })} /></div>
      </>}
    </Fold>
  );
}

/* ------------------------------------------------------------------ names */
export function NamesSection({ lab, device, commit, open }) {
  const server = device.kind === "server", key = server ? "names" : "hosts", names = device.config[key] || [], on = server ? device.config.services.includes("dns") : Boolean(device.config.dnsServer);
  const [draft, setDraft] = useState({ name: "", ip: "" });
  const [error, setError] = useState("");
  const save = (next) => commit(patchConfig(lab, device.id, { [key]: next }));
  const list = `nl-names-${device.id}`;
  return (
    <Fold title="Names (DNS)" open={open} note={on ? `${names.length} ${names.length === 1 ? "name" : "names"}` : "off"}>
      <div className="nl-end"><span>Answers when machines ask for a name</span><Toggle on={on} label="Answers questions about names" onChange={(next) => commit(patchConfig(lab, device.id, server ? { services: next ? [...device.config.services, "dns"] : device.config.services.filter((item) => item !== "dns") } : { dnsServer: next }))} /></div>
      {(on || names.length > 0) && <>
        {names.map((entry) => <div className="nl-route" key={entry.name}><span className="nl-mono">{entry.name} → {entry.ip}</span><Remove label={`Remove ${entry.name}`} onClick={() => save(names.filter((item) => item !== entry))} /></div>)}
        <form className="nl-row nl-add" onSubmit={(event) => {
          event.preventDefault();
          const named = byText(lab, draft.ip), ip = named ? mainAddress(named) : draft.ip.trim();
          if (!isName(draft.name)) { setError(`“${draft.name}” is not a name such as www.office.local.`); return; }
          if (parseIp(ip) === null) { setError(named ? `${named.name} has no address yet.` : `“${draft.ip}” is neither a machine nor an address.`); return; }
          setError(""); setDraft({ name: "", ip: "" });
          save([...names.filter((item) => cleanName(item.name) !== cleanName(draft.name)), { name: cleanName(draft.name), ip }]);
        }}>
          <input className="nl-mono" aria-label="Name" placeholder="www.office.local" spellCheck={false} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
          <input aria-label="Machine or address" placeholder="machine" list={list} value={draft.ip} onChange={(event) => setDraft({ ...draft, ip: event.target.value })} />
          <button type="submit" className="nl-btn" disabled={!draft.name.trim() || !draft.ip.trim()}>Add</button>
          <datalist id={list}>{lab.devices.filter((item) => mainAddress(item)).map((item) => <option key={item.id} value={item.name}>{mainAddress(item)}</option>)}</datalist>
        </form>
        {error && <p className="nl-error" role="alert">{error}</p>}
      </>}
      {(on || !server) && <Field label="Asks for names it does not know" value={(server ? device.config.dns : device.config.nameServer) || ""} placeholder="8.8.8.8" onSave={(value) => { if (value && parseIp(value) === null) return `“${value}” is not an IP address.`; commit(patchConfig(lab, device.id, server ? { dns: value } : { nameServer: value })); return ""; }} />}
      {on && <p className="nl-hint">Machines ask it when its address is their DNS server.</p>}
    </Fold>
  );
}
