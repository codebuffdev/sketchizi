import { useState } from "react";
import { cidr, maskOf, networkOf, parseIp, parsePrefix } from "./ipv4.js";
import { addRoute, deviceById, linkAt, moveCable, otherEnd, patchConfig, patchDevice, patchPort, portsOf, roleOf, setAddress } from "./networkModel.js";
import { isPortLive, leasesOf, requestLease } from "./networkSim.js";
import { parseVlans, vlanList } from "./networkConfigText.js";
import { NamesSection, NatSection, OspfSection, RulesSection } from "./NetworkServices.jsx";
import { Choice, Field, Fold, Section, Toggle } from "./NetworkFields.jsx";
import NetIcon from "./NetworkIcons.jsx";

const maskText = (prefix) => maskOf(prefix ?? 24);
const neighbour = (lab, device, port) => { const link = linkAt(lab, device.id, port); if (!link) return ""; const far = otherEnd(link, device.id); return `${deviceById(lab, far.device).name} ${far.port}`; };

/** The address and mask of a port; `extra` is set together with the address (a router's port turns on). */
function Address({ lab, device, port, settings, commit, extra }) {
  const save = (ip, mask) => {
    const next = setAddress(lab, device.id, port, ip, mask);
    if (next.error) return next.error;
    commit(ip && extra ? patchPort(next.lab, device.id, port, extra) : next.lab);
    return "";
  };
  return (
    <div className="nl-row">
      <Field label="IP address" value={settings.ip} placeholder="192.168.1.1" onSave={(ip) => { const [address, size] = ip.split("/"); return save(address, size || maskText(settings.prefix)); }} />
      <Field label="Mask" value={maskText(settings.prefix)} onSave={(mask) => { const prefix = parsePrefix(mask); if (prefix === null) return `“${mask}” is not a mask. Use one such as 255.255.255.0 or /24.`; if (settings.ip) return save(settings.ip, mask); commit(patchPort(lab, device.id, port, { prefix })); return ""; }} />
    </div>
  );
}

function HostSettings({ lab, device, commit, onLease }) {
  const { config } = device;
  const sockets = portsOf(device).filter(({ name }, index) => index === 0 ? !linkAt(lab, device.id, "Gi1") || linkAt(lab, device.id, name) : linkAt(lab, device.id, name));
  const automatic = Object.values(config.ports).some((port) => port.mode === "dhcp");
  return (<>
    {sockets.map(({ name }) => {
      const port = config.ports[name];
      return (
        <Section key={name} title={sockets.length > 1 ? `Address of ${name}` : "Address"} action={<small>{neighbour(lab, device, name) ? `to ${neighbour(lab, device, name)}` : "no cable"}</small>}>
          <Choice label="How it gets its address" value={port.mode} options={[["static", "Fixed", "You type the address"], ["dhcp", "Automatic", "It asks a router or server (DHCP)"]]} onChange={(mode) => { const next = patchPort(lab, device.id, name, mode === "dhcp" ? { mode, lease: null } : { mode, ...(port.lease ? { ip: port.lease.ip, prefix: port.lease.prefix } : {}) }); if (mode === "dhcp") onLease(next, device.id, name); else commit(port.lease?.gateway ? patchConfig(next, device.id, { gateway: port.lease.gateway }) : next); }} />
          {port.mode === "dhcp" ? (
            <div className="nl-lease">
              {port.lease ? <dl><dt>Address</dt><dd>{port.lease.ip}/{port.lease.prefix}</dd><dt>Gateway</dt><dd>{port.lease.gateway || "none"}</dd><dt>DNS</dt><dd>{port.lease.dns || "none"}</dd><dt>From</dt><dd>{deviceById(lab, port.lease.server)?.name || "a machine that is gone"}</dd></dl> : <p>No answer yet.</p>}
              <button type="button" className="nl-btn" onClick={() => onLease(lab, device.id, name)}>Ask again</button>
            </div>
          ) : <Address lab={lab} device={device} port={name} settings={port} commit={commit} />}
        </Section>
      );
    })}
    {!automatic && <Section title="Outside its own network">
      <div className="nl-row">
        <Field label="Gateway" value={config.gateway} placeholder="the router’s address" onSave={(gateway) => { if (gateway && parseIp(gateway) === null) return `“${gateway}” is not an IP address.`; commit(patchConfig(lab, device.id, { gateway })); return ""; }} />
        <Field label="DNS" value={config.dns} placeholder="8.8.8.8" onSave={(dns) => { if (dns && parseIp(dns) === null) return `“${dns}” is not an IP address.`; commit(patchConfig(lab, device.id, { dns })); return ""; }} />
      </div>
    </Section>}
    {device.kind === "server" && <>
      <Section title="Web page" action={<Toggle on={config.services.includes("web")} label="Answers on port 80" onChange={(on) => commit(patchConfig(lab, device.id, { services: on ? [...config.services, "web"] : config.services.filter((item) => item !== "web") }))} />}><p className="nl-hint">Try it from a PC: <code>curl http://{config.ports.Gi0.ip || "…"}</code></p></Section>
      <NamesSection lab={lab} device={device} commit={commit} />
      <Pools lab={lab} device={device} commit={commit} />
    </>}
  </>);
}

function Pools({ lab, device, commit, open }) {
  const { dhcp } = device.config;
  const save = (change) => commit(patchConfig(lab, device.id, { dhcp: { ...dhcp, ...change } }));
  const patch = (index, change) => save({ pools: dhcp.pools.map((pool, at) => (at === index ? { ...pool, ...change } : pool)) });
  const ipOr = (value, then) => { if (value && parseIp(value) === null) return `“${value}” is not an IP address.`; then(value); return ""; };
  const suggestion = Object.values({ ...device.config.ports, ...device.config.subs }).find((port) => port.ip && !dhcp.pools.some((pool) => pool.net && networkOf(port.ip, pool.prefix) === parseIp(pool.net)));
  const add = () => {
    let number = dhcp.pools.length + 1;
    while (dhcp.pools.some((pool) => pool.name === `POOL${number}`)) number += 1;
    const net = suggestion ? cidr(networkOf(suggestion.ip, suggestion.prefix), suggestion.prefix).split("/")[0] : "";
    const gateway = roleOf(device) === "router" && suggestion ? suggestion.ip : "";
    save({ pools: [...dhcp.pools, { name: `POOL${number}`, net, prefix: suggestion?.prefix ?? 24, gateway, dns: "8.8.8.8", days: 1 }] });
  };
  return (
    <Fold title="Hand out addresses (DHCP)" open={open} note={dhcp.pools.length ? `${dhcp.pools.length} ${dhcp.pools.length === 1 ? "pool" : "pools"}` : "off"}>
      {!dhcp.pools.length && <p className="nl-hint">Machines set to “Automatic” ask for an address. A pool answers them.</p>}
      {dhcp.pools.map((pool, index) => (
        <div className="nl-box" key={pool.name}>
          <div className="nl-box-head"><strong>{pool.name}</strong><small>{leasesOf(lab, device.id).filter((lease) => lease.pool === pool.name).length} in use</small><button type="button" className="nl-icon-btn" aria-label={`Remove ${pool.name}`} title="Remove" onClick={() => save({ pools: dhcp.pools.filter((_, at) => at !== index) })}><NetIcon name="trash" size={14} /></button></div>
          <div className="nl-row">
            <Field label="Network" value={pool.net ? `${pool.net}/${pool.prefix}` : ""} placeholder="192.168.1.0/24" onSave={(text) => { const [ip, size = ""] = text.split("/"); const prefix = parsePrefix(size); if (parseIp(ip) === null || prefix === null || prefix > 30 || prefix < 8) return "Write a network such as 192.168.1.0/24."; patch(index, { net: cidr(networkOf(ip, prefix), prefix).split("/")[0], prefix }); return ""; }} />
            <Field label="Gateway to tell" value={pool.gateway} placeholder="192.168.1.1" onSave={(value) => ipOr(value, (gateway) => patch(index, { gateway }))} />
          </div>
          <Field label="DNS to tell" value={pool.dns} placeholder="8.8.8.8" onSave={(value) => ipOr(value, (dns) => patch(index, { dns }))} />
        </div>
      ))}
      {dhcp.pools.length > 0 && <Field label="Never hand out" value={dhcp.excluded.map(([from, to]) => (to && to !== from ? `${from}-${to}` : from)).join(", ")} placeholder="192.168.1.1-192.168.1.20" hint="Addresses you gave to machines yourself." onSave={(text) => {
        const ranges = text.split(",").map((part) => part.trim()).filter(Boolean).map((part) => { const [from, to = from] = part.split(/\s*-\s*/); return [from, to]; });
        const wrong = ranges.find(([from, to]) => parseIp(from) === null || parseIp(to) === null || parseIp(from) > parseIp(to));
        if (wrong) return `“${wrong.join("-")}” is not a range. Write 192.168.1.1-192.168.1.20.`;
        save({ excluded: ranges });
        return "";
      }} />}
      <button type="button" className="nl-link" onClick={add}>Add a pool</button>
    </Fold>
  );
}

/** What a router can do besides its ports: `[key, name, in a few words, whether it does]`. */
const EXTRAS = [
  ["routes", "Routes to other networks", "Typed in by hand", ({ routes }) => routes.length > 0],
  ["ospf", "Find routes by itself (OSPF)", "Routers tell each other what they know", ({ ospf }) => Boolean(ospf)],
  ["nat", "Share one Internet address (NAT)", "Private machines reach the Internet", ({ nat }) => Boolean(nat && (nat.rules?.length || nat.statics?.length))],
  ["dhcp", "Hand out addresses (DHCP)", "Machines set to Automatic get one", ({ dhcp }) => dhcp.pools.length > 0],
  ["rules", "Who may go where", "Rules that let packets through or block them", ({ acls = [], nat }) => acls.some((list) => !nat?.rules?.some((rule) => rule.acl === list.name))],
  ["names", "Names (DNS)", "Answers when machines ask for a name", ({ dnsServer, hosts, nameServer }) => Boolean(dnsServer || hosts?.length || nameServer)],
];

function RouterSettings({ lab, device, commit, focus }) {
  const { config } = device;
  const [added, setAdded] = useState(""); // the one opened last with "Add to this router"
  // What is in use, now or since the settings were opened: switching something off does not take it away under the pointer.
  const [kept, setShown] = useState(() => EXTRAS.filter(([, , , used]) => used(config)).map(([key]) => key));
  const shown = EXTRAS.filter(([key, , , used]) => kept.includes(key) || used(config)).map(([key]) => key), more = EXTRAS.filter(([key]) => !shown.includes(key));
  const [adding, setAdding] = useState({ net: "", via: "" });
  const [error, setError] = useState("");
  const [relays, setRelays] = useState([]);
  // Only what still needs something is open at first; one line says what the others are.
  const [opened] = useState(() => new Set(portsOf(device).map((port) => port.name).filter((name) => neighbour(lab, device, name) && !config.ports[name].ip && !Object.keys(config.subs).some((sub) => sub.startsWith(`${name}.`)))));
  const inUse = ({ name }) => Boolean(neighbour(lab, device, name) || config.ports[name].ip || Object.keys(config.subs).some((sub) => sub.startsWith(`${name}.`)));
  const free = portsOf(device).filter((port) => !inUse(port));
  const helperField = (name, port) => (!port.helper && !relays.includes(name)) ? <button type="button" className="nl-link" title="For a DHCP server on another network (ip helper-address)" onClick={() => setRelays([...relays, name])}>Pass DHCP questions on</button> : <Field label="Pass DHCP questions on to" value={port.helper || ""} placeholder="the server’s address" onSave={(helper) => { if (helper && parseIp(helper) === null) return `“${helper}” is not an IP address.`; commit(patchPort(lab, device.id, name, { helper })); return ""; }} />;
  const addVlan = (name) => {
    let vlan = 10;
    while (config.subs[`${name}.${vlan}`]) vlan += 10;
    commit(patchPort(patchPort(lab, device.id, name, { up: true }), device.id, `${name}.${vlan}`, { vlan, up: true, ip: "", prefix: 24 }));
  };
  const portBox = ({ name, media }) => {
    const port = config.ports[name], to = neighbour(lab, device, name), subs = Object.entries(config.subs).filter(([sub]) => sub.startsWith(`${name}.`));
    return (
      <details className="nl-box nl-port" key={name} open={opened.has(name) || undefined}>
        <summary><i className={`nl-dot ${port.up === false ? "is-off" : isPortLive(lab, device, name) ? "is-up" : "is-down"}`} /><strong>{name}</strong><small>{to ? `to ${to}` : media === "fibre" ? "fibre, no cable" : "no cable"}{port.ip && <b>{cidr(port.ip, port.prefix)}</b>}{!port.ip && subs.length > 0 && <b>{subs.length} {subs.length === 1 ? "VLAN" : "VLANs"}</b>}</small><Toggle small on={port.up !== false} label={`${name} on or off`} onChange={(up) => commit(patchPort(lab, device.id, name, { up }))} /></summary>
        <Address lab={lab} device={device} port={name} settings={port} commit={commit} extra={{ up: true }} />
        {(to || port.helper) && helperField(name, port)}
        {subs.map(([sub, item]) => (
          <div className="nl-sub" key={sub}>
            <div className="nl-box-head"><strong>{sub}</strong><small>VLAN {item.vlan ?? "?"}</small><button type="button" className="nl-icon-btn" aria-label={`Remove ${sub}`} title="Remove" onClick={() => commit(patchConfig(lab, device.id, { subs: Object.fromEntries(Object.entries(config.subs).filter(([key]) => key !== sub)) }))}><NetIcon name="trash" size={14} /></button></div>
            <Field label="VLAN number" width={84} value={String(item.vlan ?? "")} onSave={(text) => { const vlan = Number(text); if (!Number.isInteger(vlan) || vlan < 1 || vlan > 4094) return "A VLAN number is 1 to 4094."; if (subs.some(([key, other]) => key !== sub && other.vlan === vlan)) return `VLAN ${vlan} is already on this port.`; commit(patchPort(lab, device.id, sub, { vlan })); return ""; }} />
            <Address lab={lab} device={device} port={sub} settings={item} commit={commit} extra={{ up: true }} />
            {helperField(sub, item)}
          </div>
        ))}
        <button type="button" className="nl-link" title="One port for several VLANs (router on a stick)" onClick={() => addVlan(name)}>Add a VLAN on this port</button>
      </details>
    );
  };
  return (<>
    <Section title="Ports">
      {portsOf(device).filter(inUse).map(portBox)}
      {free.length > 0 && <details className="nl-free"><summary>{free.length} free {free.length === 1 ? "port" : "ports"}</summary>{free.map(portBox)}</details>}
    </Section>
    {shown.includes("routes") && <Fold title="Routes to other networks" open={added === "routes"} note={config.routes.length ? `${config.routes.length} typed in` : "none typed in"}>
      {!config.routes.length && <p className="nl-hint">The router knows the networks on its own ports. Tell it here where the others are.</p>}
      {config.routes.map((route, index) => (
        <div className="nl-route" key={`${route.net}/${route.prefix} ${route.via}`}><span className="nl-mono">{route.prefix === 0 ? "everything else" : `${route.net}/${route.prefix}`} → {route.via}</span><button type="button" className="nl-icon-btn" aria-label={`Remove the route to ${route.net}`} title="Remove" onClick={() => commit(patchConfig(lab, device.id, { routes: config.routes.filter((_, at) => at !== index) }))}><NetIcon name="trash" size={14} /></button></div>
      ))}
      <form className="nl-row nl-add" onSubmit={(event) => {
        event.preventDefault();
        const everything = /^(any|all|everything.*|default|0)$/i.test(adding.net.trim());
        const [net, size = ""] = (everything ? "0.0.0.0/0" : adding.net.trim()).split(/\s*\/\s*|\s+/);
        const next = addRoute(lab, device.id, { net, mask: size, via: adding.via.trim() });
        setError(next.error || "");
        if (!next.error) { commit(next.lab); setAdding({ net: "", via: "" }); }
      }}>
        <input className="nl-mono" aria-label="Network" placeholder="10.0.2.0/24 or all" value={adding.net} onChange={(event) => setAdding({ ...adding, net: event.target.value })} />
        <input className="nl-mono" aria-label="Next router" placeholder="next router" value={adding.via} onChange={(event) => setAdding({ ...adding, via: event.target.value })} />
        <button type="submit" className="nl-btn" disabled={!adding.net.trim() || !adding.via.trim()}>Add</button>
      </form>
      {error && <p className="nl-error" role="alert">{error}</p>}
    </Fold>}
    {shown.includes("ospf") && <OspfSection lab={lab} device={device} commit={commit} open={added === "ospf"} />}
    {shown.includes("nat") && <NatSection lab={lab} device={device} commit={commit} open={added === "nat"} />}
    {shown.includes("dhcp") && <Pools lab={lab} device={device} commit={commit} open={added === "dhcp"} />}
    {(shown.includes("rules") || focus === "rules") && <RulesSection key={focus} lab={lab} device={device} commit={commit} open={focus === "rules" || added === "rules"} />}
    {shown.includes("names") && <NamesSection lab={lab} device={device} commit={commit} open={added === "names"} />}
    {more.length > 0 && <details className="nl-more" key={shown.length}>
      <summary><NetIcon name="plus" size={14} />Add to this router</summary>
      {more.map(([key, name, about]) => <button key={key} type="button" onClick={() => { setShown([...shown, key]); setAdded(key); }}><strong>{name}</strong><small>{about}</small></button>)}
    </details>}
  </>);
}

function SwitchSettings({ lab, device, commit }) {
  const { config } = device;
  const vlans = Object.keys(config.vlans).map(Number);
  const [draft, setDraft] = useState("");
  return (<>
    <Section title="VLANs">
      <p className="nl-hint">Machines in different VLANs cannot see each other, although they share this switch.</p>
      {vlans.map((vlan) => (
        <div className="nl-vlan" key={vlan}><b>{vlan}</b>{vlan === 1 ? <span>default</span> : <Field value={config.vlans[vlan]} placeholder={`Name of VLAN ${vlan}`} mono={false} onSave={(name) => { commit(patchConfig(lab, device.id, { vlans: { ...config.vlans, [vlan]: name.slice(0, 32) } })); return ""; }} />}
          {vlan !== 1 && <button type="button" className="nl-icon-btn" aria-label={`Remove VLAN ${vlan}`} title="Remove" onClick={() => commit(patchConfig(lab, device.id, { vlans: Object.fromEntries(Object.entries(config.vlans).filter(([key]) => Number(key) !== vlan)) }))}><NetIcon name="trash" size={14} /></button>}</div>
      ))}
      <form className="nl-row nl-add" onSubmit={(event) => { event.preventDefault(); const list = parseVlans(draft); if (!list || list.length > 100) return; commit(patchConfig(lab, device.id, { vlans: { ...Object.fromEntries(list.map((vlan) => [vlan, `VLAN${String(vlan).padStart(4, "0")}`])), ...config.vlans } })); setDraft(""); }}>
        <input className="nl-mono" aria-label="New VLAN number" placeholder="10" inputMode="numeric" value={draft} onChange={(event) => setDraft(event.target.value)} />
        <button type="submit" className="nl-btn" disabled={!parseVlans(draft)}>Add VLAN</button>
      </form>
    </Section>
    <Section title="Ports">
      <div className="nl-ports">
        {portsOf(device).map(({ name }) => {
          const port = config.ports[name], to = neighbour(lab, device, name), set = (change) => commit(patchPort(lab, device.id, name, change));
          return (
            <div className="nl-swport" key={name}>
              <i className={`nl-dot ${port.up === false ? "is-off" : isPortLive(lab, device, name) ? "is-up" : "is-down"}`} />
              <span><strong>{name}</strong><small>{to || "free"}</small></span>
              <select aria-label={`What ${name} carries`} value={port.mode === "trunk" ? "trunk" : String(port.vlan)} onChange={(event) => set(event.target.value === "trunk" ? { mode: "trunk" } : { mode: "access", vlan: Number(event.target.value) })}>
                {[...new Set([...vlans, ...(port.mode === "trunk" ? [] : [port.vlan])])].map((vlan) => <option key={vlan} value={vlan}>VLAN {vlan}{vlan in config.vlans ? "" : " (missing)"}</option>)}
                <option value="trunk">Trunk (all VLANs)</option>
              </select>
              <Toggle small on={port.up !== false} label={`${name} on or off`} onChange={(up) => set({ up })} />
              {port.mode === "trunk" && Array.isArray(port.allowed) && <small className="nl-only">only VLAN {vlanList(port.allowed) || "none"} <button type="button" className="nl-link" onClick={() => set({ allowed: "all" })}>allow all</button></small>}
            </div>
          );
        })}
      </div>
    </Section>
  </>);
}

function InternetSettings({ lab, device, commit }) {
  return (<>
    <Section title="Addresses of the provider">
      {portsOf(device).map(({ name }) => <div className="nl-box" key={name}><div className="nl-box-head"><strong>{name}</strong><small>{neighbour(lab, device, name) ? `to ${neighbour(lab, device, name)}` : "no cable"}</small></div><Address lab={lab} device={device} port={name} settings={device.config.ports[name]} commit={commit} /></div>)}
    </Section>
    <Section title="Answer private addresses" action={<Toggle on={device.config.answerPrivate} label="Answer private addresses" onChange={(answerPrivate) => commit(patchConfig(lab, device.id, { answerPrivate }))} />}>
      <p className="nl-hint">The real Internet does not carry addresses such as 192.168.x.x: a router swaps them for a public one (NAT). Turn this on only to practise without NAT.</p>
    </Section>
  </>);
}

export default function NetworkSettings({ lab, device, commit, onLease, onText, focus }) {
  const role = roleOf(device);
  const Form = { host: HostSettings, router: RouterSettings, switch: SwitchSettings, internet: InternetSettings }[role];
  return (<>
    <Section title="Name"><Field value={device.name} mono={false} placeholder="Name" onSave={(name) => { if (!name) return "It needs a name."; if (role !== "host" && role !== "internet" && !/^[a-z][a-z0-9-]{0,62}$/i.test(name)) return "Start with a letter; only letters, digits and hyphens."; if (lab.devices.some((other) => other.id !== device.id && other.name.toLowerCase() === name.toLowerCase())) return `Another machine is already called ${name}.`; commit(patchDevice(lab, device.id, { name: name.slice(0, 63) })); return ""; }} /></Section>
    <Form lab={lab} device={device} commit={commit} onLease={onLease} focus={focus} />
    {onText && <button type="button" className="nl-link nl-as-text" onClick={onText}>Show or paste it as commands</button>}
  </>);
}

export function CableSettings({ lab, link, problems, commit, onFix }) {
  const [error, setError] = useState("");
  return (<>
    <Section title="Ends">
      {[link.a, link.b].map((end) => {
        const device = deviceById(lab, end.device);
        return <label className="nl-end" key={end.device}><strong>{device.name}</strong><select value={end.port} onChange={(event) => { const next = moveCable(lab, link.id, end.device, event.target.value); setError(next.error || ""); if (!next.error) commit(next.lab); }}>{portsOf(device).map(({ name, media }) => { const used = linkAt(lab, device.id, name); return <option key={name} value={name} disabled={Boolean(used && used.id !== link.id)}>{name}{media === "fibre" ? " (fibre)" : ""}{used && used.id !== link.id ? " – in use" : ""}</option>; })}</select></label>;
      })}
      {error && <p className="nl-error" role="alert">{error}</p>}
      <p className="nl-hint">A {link.media === "fibre" ? "fibre" : "copper"} cable.</p>
    </Section>
    <Section title="State">{problems.length ? <ProblemList problems={problems} onFix={onFix} /> : <p className="nl-good">Both ends work.</p>}</Section>
  </>);
}

export function ProblemList({ problems, onFix, onShow }) {
  return <ul className="nl-problems">{problems.map((problem) => <li key={problem.id} className={`is-${problem.level}`}>{onShow ? <button type="button" className="nl-problem-text" onClick={() => onShow(problem)}>{problem.text}</button> : <span>{problem.text}</span>}{problem.fix && <button type="button" className="nl-btn" onClick={() => onFix(problem.fix)}>{problem.fix.label}</button>}</li>)}</ul>;
}
