// What was sent, step by step: every machine a packet came to, what that machine did with it, and what was in it then.
import { deviceById, roleOf } from "./networkModel.js";
import { interfacesOf, reach, tagOut, vlanIn } from "./networkLinks.js";
import { macOf } from "./networkSim.js";

export const MOST_RECORDS = 200;
const KINDS = { icmp: "Ping", tcp: "Web page", udp: "Name" };
const portAt = (lab, step, id) => { const link = lab.links.find((item) => item.id === step.link); return link ? (link.a.device === id ? link.a.port : link.b.port) : ""; };

/** The VLAN tag with which a machine sends to `next` over the cable in `socket`. */
function tagTo(lab, device, socket, next) {
  const items = interfacesOf(device).filter((item) => item.port === socket);
  return (items.length > 1 ? items.find((item) => reach(lab, device, socket, item.tag).some((entry) => entry.device.id === next)) : items[0])?.tag ?? null;
}

/**
 * The stops of one packet: `[{ device, name, steps, lines, fields, bad, way }]`; `steps`: the cable that leads there.
 * `trail`: as `send` gives it. Switches stand between the machines that have addresses.
 */
function stopsOf(lab, { steps, trail }, way) {
  const stops = [];
  trail.forEach((entry, index) => {
    const device = deviceById(lab, entry.device), next = trail[index + 1], leg = next ? steps.slice(entry.at, next.at) : [];
    const { packet } = entry, ports = packet.proto === "icmp" ? "" : `${packet.sport} → ${packet.dport}`;
    // The packet has the addresses of the two ends; the frame around it has those of this stretch.
    const socket = leg.length ? portAt(lab, leg[0], entry.device) : "";
    let tag = leg.length ? (interfacesOf(device).find((item) => item.name === entry.out)?.tag ?? tagTo(lab, device, socket, next.device)) : null;
    const frame = leg.length ? [macOf(device, socket), macOf(deviceById(lab, next.device), portAt(lab, leg.at(-1), next.device))] : null;
    const fields = () => ({ from: packet.src || "not known yet", to: packet.dst, ports, ttl: String(64 - Math.max(0, index - (next ? 0 : 1))), ...(frame ? { macFrom: frame[0], macTo: frame[1] } : stops.length ? { macFrom: stops.at(-1).fields.macFrom, macTo: stops.at(-1).fields.macTo } : {}), vlan: tag === null ? "" : String(tag) });
    if (!frame && stops.length) tag = stops.at(-1).fields.vlan || null;
    stops.push({ device: entry.device, name: device.name, way, steps: index ? [steps[entry.at - 1]].filter(Boolean) : [], lines: entry.lines, bad: Boolean(entry.bad), fields: fields() });
    leg.slice(0, -1).forEach((step, at) => {
      const sw = deviceById(lab, step.to), inPort = portAt(lab, step, sw.id), outPort = portAt(lab, leg[at + 1], sw.id);
      const vlan = vlanIn(sw.config.ports[inPort], tag), leaving = tagOut(sw.config.ports[outPort], vlan) ?? null, several = Object.keys(sw.config.vlans).length > 1;
      const lines = [`It comes in at ${inPort}${several ? `, in VLAN ${vlan}` : ""}. ${sw.name} only looks at the hardware address and sends it out of ${outPort}.`];
      if (tag === null && leaving !== null) lines.push(`The cable there carries several VLANs, so ${sw.name} adds the tag “VLAN ${leaving}”.`);
      if (tag !== null && leaving === null) lines.push(`${sw.name} takes the VLAN tag off again.`);
      tag = leaving;
      stops.push({ device: sw.id, name: sw.name, way, steps: [step], lines, bad: false, fields: fields() });
    });
  });
  return stops;
}

const nameOf = (lab, id) => deviceById(lab, id)?.name || "";
/** The machine here that has this address; the Internet has too many to stand for one. */
const ownerOf = (lab, ip) => lab.devices.find((device) => roleOf(device) !== "internet" && interfacesOf(device).some((item) => item.ip === ip))?.name;
const put = (stop, text, bad = false) => { if (!stop) return; stop.lines = [...stop.lines, text]; if (bad) stop.bad = true; };

/** One question and its answer, as `exchange` or `visit` gives them. `{ kind, title, stops, ok, reason, fix, lab }`, or null when nothing was sent. */
function talk(lab, answer, { kind, to, asked = "", said = "", ok = answer.ok, reason = answer.reason } = {}) {
  if (!answer.there?.trail?.length) return null;
  const { there, back } = answer, what = kind || KINDS[there.packet.proto];
  const out = stopsOf(lab, there, "there"), home = back?.trail?.length ? stopsOf(lab, back, "back") : [], end = out.at(-1), from = nameOf(lab, there.trail[0].device);
  if (asked) out[0].lines = [asked, ...out[0].lines];
  if (home.length) {
    const reply = answer.failed === "service" ? answer.reason : said || (what === "Web page" ? `${end.name} sends its web page.` : `${end.name} answers.`);
    home[0].lines = [reply, ...home[0].lines];
    if (answer.failed === "service") home[0].bad = true;
    if (!answer.ok && back.ok && answer.failed === "back") put(home.at(-1), answer.reason, true);
    else if (back.ok && answer.ok) put(home.at(-1), what === "Name" ? "" : `${from} has its answer.`);
  } else if (there.ok && !answer.ok) put(end, answer.reason, true);
  const stops = [...out, ...home].map((stop) => ({ ...stop, lines: stop.lines.filter(Boolean) }));
  return { kind: what, from, to: to || ownerOf(lab, answer.target) || answer.target, stops, ok, reason: ok ? "" : reason, fix: ok ? undefined : answer.fix, lab };
}

/** The records of what someone sent: first the questions about its name, then the packet itself. */
export function recordsOf(lab, answer, names) {
  const trips = names?.trips || [];
  return [
    ...trips.map((trip, index) => {
      const last = index === trips.length - 1, ok = trip.ok && (!last || names.ok), server = trip.there ? nameOf(lab, trip.there.at) : "";
      return talk(lab, trip, { kind: "Name", to: `${names.name}?`, asked: `${trip.there ? nameOf(lab, trip.there.trail[0]?.device) : ""} asks ${trip.target}: which address has ${names.name}?`, said: last ? (names.ok ? `${server} knows: ${names.name} is ${names.ip}.` : `${server} does not know ${names.name}.`) : `${server} does not know it and asks further before it answers.`, ok, reason: names.reason });
    }),
    answer ? talk(lab, answer, names?.trips?.length ? { to: names.name } : {}) : null,
  ].filter(Boolean);
}

/** The record of a machine that asked for an address (`answer` from `requestLease`), or null when nothing left it. */
export function leaseRecord(lab, answer, id) {
  if (!answer.messages.length) return null;
  const { lease } = answer, host = nameOf(lab, id), server = lease ? nameOf(lab, lease.server) : "";
  const lines = lease ? {
    Discover: [`${host} has no address yet, so it calls out to everyone (255.255.255.255): who hands out addresses?`, `${server} hears it and looks into its pool ${lease.pool}.`],
    Offer: [`${server} offers ${lease.ip}.`, `${host} hears the offer.`],
    Request: [`${host} says to everyone: I take ${lease.ip}.`, `${server} notes down that ${lease.ip} belongs to ${host} now.`],
    Acknowledge: [`${server} confirms it${lease.gateway ? `, and tells the gateway ${lease.gateway}` : ""}${lease.dns ? ` and the DNS server ${lease.dns}` : ""}.`, `${host} has its address: ${lease.ip}/${lease.prefix}.`],
  } : { Discover: [`${host} has no address yet, so it calls out to everyone (255.255.255.255): who hands out addresses?`, answer.reason] };
  const stops = answer.messages.flatMap(({ name, steps }) => {
    const back = name === "Offer" || name === "Acknowledge", first = { device: steps[0].from, at: 0 };
    const ends = steps.flatMap((step, index) => (roleOf(deviceById(lab, step.to)) === "switch" ? [] : [{ device: step.to, at: index + 1 }]));
    // Nobody took the question: it ended at the last switch.
    if (!ends.length || ends.at(-1).at !== steps.length) ends.push({ device: steps.at(-1).to, at: steps.length });
    const all = [first, ...ends], relayed = lease && all.length > 2;
    const packet = (index) => {
      const near = relayed && (back ? index < all.length - 2 : index > 0), helper = relayed ? interfacesOf(deviceById(lab, back ? all.at(-2).device : all[1].device)).find((item) => item.ip === lease.gateway)?.ip || "the relay" : "";
      return back ? { src: lease.from, dst: near ? helper : "255.255.255.255" } : { src: near ? helper : "0.0.0.0", dst: near ? lease.from : "255.255.255.255" };
    };
    const trail = all.map((entry, index) => ({ ...entry, in: "", out: "", packet: { proto: "udp", sport: back ? 67 : 68, dport: back ? 68 : 67, ...packet(Math.min(index, all.length - 2)) },
      lines: index === 0 ? [lines[name][0]] : index === all.length - 1 ? [lines[name][1]] : [`${nameOf(lab, entry.device)} passes it on${roleOf(deviceById(lab, entry.device)) === "router" && index === (back ? all.length - 2 : 1) ? " for the network at its port (helper address)" : ""}.`], bad: !lease && index === all.length - 1 }));
    return stopsOf(lab, { steps, trail }, back ? "back" : "there").map((stop) => ({ ...stop, message: name }));
  });
  return { kind: "Address", from: host, to: server || "everyone", stops, ok: answer.ok, reason: answer.ok ? "" : answer.reason, fix: answer.ok ? undefined : answer.fix, lab };
}

/** `{ sent, lost, links: Map(cable → packets), stopped: Map(machine's name → packets) }` */
export function totalsOf(records) {
  const links = new Map(), stopped = new Map();
  let sent = 0, lost = 0;
  for (const { stops } of records) stops.forEach((stop, index) => {
    if (!index || stop.way !== stops[index - 1].way || stop.message !== stops[index - 1].message) sent += 1;
    for (const { link } of stop.steps) links.set(link, (links.get(link) || 0) + 1);
    // What arrived but got a "no" is not lost.
    if (stop.bad && (index === stops.length - 1 || stops[index + 1].way !== stop.way)) { lost += 1; stopped.set(stop.name, (stopped.get(stop.name) || 0) + 1); }
  });
  return { sent, lost, links, stopped };
}

/** Whether the cables and settings are still those with which a record was made. */
export const sameSetup = (a, b) => a === b || (a.links === b.links && a.devices.length === b.devices.length && a.devices.every((device, index) => device.config === b.devices[index].config));
export const FIELDS = [["from", "From"], ["to", "To"], ["ports", "Ports"], ["vlan", "VLAN tag"], ["macFrom", "Hardware from"], ["macTo", "Hardware to"], ["ttl", "Hops left"]];
/** The contents at a stop, with what changed since the stop before: `[{ key, label, value, was }]`. */
export function contentsAt(stops, index) {
  const { fields, way, message } = stops[index], before = stops[index - 1];
  const old = before && before.way === way && before.message === message ? before.fields : null;
  return FIELDS.flatMap(([key, label]) => { const value = fields[key] || "", was = old ? old[key] || "" : value; return value || was ? [{ key, label, value: value || "none", was: was === value ? "" : was || "none" }] : []; });
}
