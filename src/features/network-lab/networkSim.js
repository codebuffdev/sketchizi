// What a network does with a packet, worked out from the settings alone. Pure: nothing here changes the lab, except that
// `requestLease` returns a new one with the address a machine was given.
import { cidr, contains, describeNetwork, formatIp, isPrivate, networkOf, overlaps, parseIp, sameNetwork } from "./ipv4.js";
import { gatewayOf, interfacesOf, isPortLive, isPortOn, isUp, mainAddress, reach, vlansDropped } from "./networkLinks.js";
import { deviceById, linkAt, longPort, otherEnd, patchPort, portsOf, roleOf } from "./networkModel.js";
import { natOf, outsideIp, ownsForNat, portsToInternet, sideOf, swapIn, swapOut, whyNotSwapped } from "./networkNat.js";
import { ospfRoutes, ospfView } from "./networkOspf.js";
import { inWords, missingRouters } from "./networkRouters.js";
import { checkList, hiddenLines, linesOf, listOf, ruleText } from "./networkRules.js";

export { gatewayOf, interfacesOf, isPortLive, isPortOn, isUp, mainAddress, reach };

const MAX_HOPS = 32;
const portName = (device, name) => (roleOf(device) === "router" ? longPort(name).replace("GigabitEthernet", "Gi") : name);
const at = (device, name) => `${device.name} ${portName(device, name)}`;

/* ------------------------------------------------------------------ routing */
/** The routes in use: `{ type: "C"|"S"|"O"|"G", net, prefix, port, via, distance }`. */
export function routesOf(lab, device) {
  const items = interfacesOf(device).filter((item) => item.ip && isUp(lab, device, item));
  const connected = items.map((item) => ({ type: "C", net: formatIp(networkOf(item.ip, item.prefix)), prefix: item.prefix, port: item.name, via: "", distance: 0 }));
  const gateway = roleOf(device) === "host" ? gatewayOf(device) : "";
  if (gateway) return [...connected, ...connected.filter((route) => contains(route.net, route.prefix, gateway)).slice(0, 1).map((route) => ({ type: "G", net: "0.0.0.0", prefix: 0, port: route.port, via: gateway, distance: 1 }))];
  const learned = device.config.ospf ? ospfRoutes(lab, device, (other) => withStatic(other, interfacesOf(other).filter((item) => item.ip && isUp(lab, other, item))).filter((route) => route.type === "S")) : [];
  return bestOnly(withStatic(device, items, learned));
}
/** Adds the typed-in routes to those that are known already. */
function withStatic(device, items, learned = []) {
  const routes = [...items.map((item) => ({ type: "C", net: formatIp(networkOf(item.ip, item.prefix)), prefix: item.prefix, port: item.name, via: "", distance: 0 })), ...learned];
  let left = (device.config.routes || []).map((route) => ({ type: "S", ...route, distance: route.distance || 1 }));
  // A route counts only when its next router can be reached through a route that counts already; the one for everything else is no such proof.
  for (let changed = true; changed && left.length;) {
    changed = false;
    left = left.filter((route) => {
      const direct = items.find((item) => item.name === route.via);
      const over = direct ? { port: direct.name } : parseIp(route.via) !== null ? lookup(routes.filter((known) => known.prefix > 0), route.via) : null;
      if (!over) return true;
      routes.push({ ...route, via: direct ? "" : route.via, port: over.port, through: direct || over.type === "C" ? "" : over.through || over.via });
      changed = true;
      return false;
    });
  }
  return routes;
}
/** Of several routes to the same network only the one with the smallest distance is used. */
const bestOnly = (routes) => routes.filter((route) => !routes.some((other) => other.net === route.net && other.prefix === route.prefix && other.distance < route.distance));
/** The most exact route to an address, or null. */
export function lookup(routes, ip) {
  return routes.reduce((best, route) => (contains(route.net, route.prefix, ip) && (!best || route.prefix > best.prefix || (route.prefix === best.prefix && route.distance < best.distance)) ? route : best), null);
}

const owners = (lab, ip) => lab.devices.flatMap((device) => interfacesOf(device).filter((item) => item.ip === ip).map((item) => ({ device, item })));

/** Why nothing on this network answers for an address, in plain words, with a repair when there is one. */
function whyNoAnswer(lab, device, item, ip) {
  const link = linkAt(lab, device.id, item.port);
  if (!link) return { reason: `${at(device, item.port)} has no cable.` };
  if (!isPortOn(device, item.port)) return off(device, item.port);
  const far = otherEnd(link, device.id), next = deviceById(lab, far.device);
  if (!isPortOn(next, far.port)) return off(next, far.port);
  const owner = owners(lab, ip).find((entry) => entry.device.id !== device.id);
  if (!owner) return { reason: `No machine has the address ${ip}.` };
  if (!isPortOn(owner.device, owner.item.port)) return off(owner.device, owner.item.port, `${owner.device.name} has the address ${ip}, but `);
  if (!linkAt(lab, owner.device.id, owner.item.port)) return { reason: `${owner.device.name} has the address ${ip}, but no cable in ${owner.item.port}.` };
  const without = { ...lab, devices: lab.devices.map((entry) => (roleOf(entry) === "switch" ? { ...entry, config: { vlans: { 1: "" }, ports: Object.fromEntries(portsOf(entry).map(({ name }) => [name, { up: entry.config.ports[name].up, mode: "access", vlan: 1 }])) } } : entry)) };
  const wired = reach(without, device, item.port).some((entry) => entry.device.id === owner.device.id);
  if (wired) return { reason: `${owner.device.name} (${ip}) is in another VLAN. Frames do not cross from one VLAN to another; a router has to pass them on.`, fix: ip === gatewayOf(device) ? moveToVlan(lab, next, far.port) : undefined };
  return { reason: `${owner.device.name} (${ip}) is not on the same network as ${device.name}: there is no path between them without a router. Check the masks.` };
}
/** The VLAN in which the machine at this switch port finds its gateway, as a repair; undefined when no VLAN of the switch does that. */
function moveToVlan(lab, device, port) {
  const link = linkAt(lab, device.id, port), host = link && deviceById(lab, otherEnd(link, device.id).device);
  if (!host || roleOf(device) !== "switch" || roleOf(host) !== "host" || device.config.ports[port].mode === "trunk") return undefined;
  const item = interfacesOf(host).find((entry) => entry.ip), gateway = gatewayOf(host);
  if (!item || !gateway) return undefined;
  const vlan = Object.keys(device.config.vlans).map(Number).find((id) => reach(patchPort(lab, device.id, port, { vlan: id }), host, item.port).some((entry) => entry.item.ip === gateway));
  return vlan && { type: "port", device: device.id, port, change: { vlan }, label: `Put ${at(device, port)} in VLAN ${vlan}` };
}
const off = (device, port, before = "") => ({
  reason: `${before}${at(device, port)} is off.${roleOf(device) === "router" ? " A router’s ports are off until you type “no shutdown”." : ""}`,
  fix: { type: "on", device: device.id, port, label: `Turn on ${at(device, port)}` },
});

/** A route (or port) meant for this address that does not count at the moment, and why; null when there is none better than the one in use. */
function deadRoute(lab, device, target) {
  const used = lookup(routesOf(lab, device), target)?.prefix ?? -1;
  const items = interfacesOf(device).filter((item) => item.ip);
  const port = items.find((item) => item.prefix > used && contains(formatIp(networkOf(item.ip, item.prefix)), item.prefix, target) && !isUp(lab, device, item));
  if (port) { const why = whyNoAnswer(lab, device, port, target); return { reason: `${device.name} cannot use ${port.name}: ${why.reason}`, fix: why.fix }; }
  const route = (device.config.routes || []).find((item) => item.prefix > used && contains(item.net, item.prefix, target));
  if (!route) return null;
  const over = items.find((item) => parseIp(route.via) !== null && contains(formatIp(networkOf(item.ip, item.prefix)), item.prefix, route.via));
  const why = over ? whyNoAnswer(lab, device, over, route.via) : { reason: `the next router ${route.via} is on none of its networks.` };
  return { reason: `${device.name} has a route to ${route.net}/${route.prefix}, but cannot use it: ${why.reason.replace(/ A router’s ports are off until.*$/, "")}`, fix: why.fix };
}

/** What an access list on a port says about a packet: null when it may pass, else `{ reason, fix }`. */
function stoppedAt(device, name, way, packet) {
  const settings = name.includes(".") ? device.config.subs[name] : device.config.ports[name], listName = settings?.[way === "in" ? "aclIn" : "aclOut"];
  const { ok, rule } = checkList(device, listName, packet);
  if (ok) return null;
  const where = `list ${listName} at ${portName(device, name)}, ${way === "in" ? "coming in" : "going out"}`;
  return { reason: rule ? `${device.name} blocks this: “${ruleText(rule)}” (${where}).` : `${device.name} blocks this: no line of the ${where}, allows it, and the rest is always blocked.`, fix: { type: "show", part: "rules", device: device.id, label: "Show the rules" } };
}

/** The line that lets a packet pass a port with a list, in words; "" when nothing is checked there. */
function passedBy(device, name, way, packet) {
  const settings = name.includes(".") ? device.config.subs[name] : device.config.ports[name], listName = settings?.[way === "in" ? "aclIn" : "aclOut"];
  const { rule } = checkList(device, listName, packet);
  return rule ? `List ${listName} at ${portName(device, name)} lets it through: “${ruleText(rule)}”.` : "";
}
/** Why a packet leaves through this port. */
function whyThisWay(device, route, dst, nextHop, item) {
  if (!route.type) return `The answer goes back the way the question came, to ${nextHop}.`;
  if (route.type === "G") return `${dst} is not in ${device.name}’s own network, so it goes to the gateway ${nextHop}.`;
  const net = cidr(route.net, route.prefix), port = portName(device, item.name);
  if (route.type === "C") return roleOf(device) === "host" ? `${dst} is in ${device.name}’s own network ${net}, so it goes straight there.` : `${dst} is in ${net}, which is at ${port}.`;
  return `${device.name}’s table says: ${route.prefix ? net : "everything else"} is behind ${nextHop}, out of ${port} (${route.type === "O" ? "learned with OSPF" : "a typed-in route"}).`;
}

/**
 * Sends one packet from a machine. `{ ok, steps, hops, at, reason, fix, notes, source, entered, packet, passed }`: `hops` are the routers it
 * passed, `at` the machine where it ended, `entered` how it got in there (for the Internet's way back), `source` the address it carries in the
 * end, `trail` every machine with an address on the way and what it decided: `{ device, at, in, out, packet, lines, bad }` (`at`: cables passed before). `table` collects what NAT swapped, so that the answer finds its way back.
 */
export function send(lab, fromId, target, { source = "", back = null, proto = "icmp", port = 0, sport = proto === "icmp" ? 0 : 50000, table = [] } = {}) {
  const steps = [], hops = [], notes = [], passed = [], trail = [];
  let packet = { proto, src: source, dst: target, sport, dport: port, reply: Boolean(back), ...(proto === "icmp" ? { icmp: back ? "echo-reply" : "echo" } : {}) };
  let device = deviceById(lab, fromId), entered = null;
  let here;
  const arrive = () => { here = { device: device.id, at: steps.length, in: entered?.port || "", out: "", packet, lines: [] }; trail.push(here); };
  const say = (text) => here.lines.push(text);
  const end = (more) => { here.packet = packet; return { steps, hops, notes, passed, trail, at: device.id, source: packet.src, packet, entered, ...more }; };
  const stop = (reason, fix) => { say(reason); here.bad = true; return end({ ok: false, reason, fix }); };
  for (let count = 0; count < MAX_HOPS; count += 1) {
    const role = roleOf(device);
    const items = interfacesOf(device);
    arrive();
    if (count && role === "router") {
      const blocked = stoppedAt(device, entered.port, "in", packet);
      if (blocked) return stop(blocked.reason, blocked.fix);
      const allowed = passedBy(device, entered.port, "in", packet);
      if (allowed) say(allowed);
      if (sideOf(device, entered.port) === "outside") {
        const swapped = swapIn(device, packet, table);
        if (swapped !== packet) notes.push(`${device.name} swapped ${packet.dst} back for ${swapped.dst}${swapped.dport !== packet.dport ? `, port ${swapped.dport}` : ""} (NAT).`);
        if (swapped !== packet) say(notes.at(-1));
        packet = swapped;
      }
    }
    const { dst } = packet;
    const own = items.find((item) => item.ip === dst);
    if (own) {
      if (!own.on) return stop(off(device, own.port, `${dst} is on ${device.name}, but `).reason, off(device, own.port).fix);
      packet = { ...packet, src: packet.src || dst };
      say(`${dst} is ${device.name}’s own address, so the packet has arrived.`);
      return end({ ok: true });
    }
    const routes = routesOf(lab, device);
    let route = lookup(routes, dst);
    let nextHop = route ? route.through || route.via || dst : "";
    if (role === "internet" && !route) {
      if (back?.port && !hops.length) { route = { port: back.port }; nextHop = back.ip; } // an answer goes back the way the question came
      else if (isPrivate(dst)) {
        // It usually ends up here because a router on the way lost its own route and used the one for everything else.
        const cause = hops.map((hop) => deviceById(lab, hop.device)).filter((hop) => roleOf(hop) === "router").map((hop) => deadRoute(lab, hop, dst)).find(Boolean);
        return cause ? stop(`${cause.reason} The packet went to the Internet instead.`, cause.fix) : stop(`${dst} is a private address. The Internet does not carry those, so it cannot find it.`);
      }
      else { say(`${dst} is a public address, and the Internet knows the way to it.`); return end({ ok: true }); }
    }
    if (!route) {
      const items2 = items.filter((item) => item.ip);
      if (!items2.length) return stop(`${device.name} has no IP address yet.`);
      const live = items2.find((item) => isUp(lab, device, item));
      if (!live) { const why = whyNoAnswer(lab, device, items2[0], dst); return stop(why.reason, why.fix); }
      if (role === "host") {
        const gateway = gatewayOf(device);
        return stop(gateway ? `${device.name}’s gateway ${gateway} is not in its own network ${cidr(networkOf(live.ip, live.prefix), live.prefix)}, so it cannot be reached.` : `${dst} is outside ${device.name}’s network, and ${device.name} has no gateway to send it to.`);
      }
      const dead = deadRoute(lab, device, dst);
      if (dead) return stop(dead.reason, dead.fix);
      return stop(`${device.name} has no route to ${dst}.`);
    }
    const item = items.find((entry) => entry.name === route.port);
    if (route.type === "C" && route.prefix < 31) {
      const network = describeNetwork(route.net, route.prefix);
      if (dst === network.network) return stop(`${dst} is the name of the network ${network.cidr}, not a machine.`);
      if (dst === network.broadcast) return stop(`${dst} is the broadcast address of ${network.cidr}, not one machine.`);
    }
    packet = { ...packet, src: packet.src || item.ip };
    here.out = item.name;
    say(whyThisWay(device, route, dst, nextHop, item));
    if (count && role === "router") {
      passed.push({ device: device.id, in: entered.port, out: item.name });
      if (sideOf(device, entered.port) === "inside" && sideOf(device, item.name) === "outside") {
        const swapped = swapOut(device, packet, item.name, table);
        if (swapped.error) return stop(swapped.error);
        if (swapped.packet !== packet) notes.push(`${device.name} swapped ${packet.src} for ${swapped.packet.src} (NAT).`);
        if (swapped.packet !== packet) say(notes.at(-1));
        packet = swapped.packet;
      }
      const blocked = stoppedAt(device, item.name, "out", packet);
      if (blocked) return stop(blocked.reason, blocked.fix);
      const allowed = passedBy(device, item.name, "out", packet);
      if (allowed) say(allowed);
    }
    const domain = reach(lab, device, item.port, item.tag);
    let next = domain.find((entry) => entry.item.ip === nextHop);
    // A router also answers for the public addresses its NAT hands out.
    if (!next) next = domain.find((entry) => roleOf(entry.device) === "router" && sideOf(entry.device, entry.item.name) === "outside" && ownsForNat(entry.device, nextHop));
    if (!next) {
      // Proxy ARP: a router answers for an address it has a route to, somewhere else than here.
      next = domain.find((entry) => roleOf(entry.device) === "router" && entry.item.ip && (() => { const known = lookup(routesOf(lab, entry.device), nextHop); return known && known.port !== entry.item.name; })());
      if (next) notes.push(`${next.device.name} answered in place of ${nextHop} (proxy ARP), because it knows the way there.`);
    }
    if (!next) {
      const why = whyNoAnswer(lab, device, item, nextHop);
      const lead = route.type === "G" ? `${device.name}’s gateway ${nextHop} does not answer. ` : route.type === "S" || route.type === "O" ? `${device.name} sends this to the next router ${nextHop}, which does not answer. ` : "";
      return stop(lead + why.reason, why.fix);
    }
    here.packet = packet;
    steps.push(...next.steps);
    entered = { port: next.item.name, ip: item.ip };
    device = next.device;
    if (device.config.ports && roleOf(device) === "host" && !interfacesOf(device).some((entry) => entry.ip === dst)) { arrive(); return stop(`${device.name} got this packet, but it is not a router and does not pass packets on.`); }
    if (roleOf(device) !== "host") hops.push({ device: device.id, ip: next.item.ip });
  }
  arrive();
  const names = [...new Set(hops.slice(-6).map((hop) => deviceById(lab, hop.device).name))];
  return stop(`The packet goes round in circles between ${names.join(" and ")}: their routes point at each other.`);
}

/**
 * A question and its answer: `{ ok, there, back, reason, fix, target }`; the answer can fail although the question arrived.
 * `proto` "icmp" is a ping; "tcp" and "udp" go to `port`.
 */
export function exchange(lab, fromId, target, { proto = "icmp", port = 0, table = [] } = {}) {
  const start = deviceById(lab, fromId);
  if (parseIp(target) === null) return { ok: false, reason: `“${target}” is not an IP address.`, target };
  if (roleOf(start) === "switch") return { ok: false, reason: `${start.name} only passes frames on; it has no address of its own to ping from.`, target };
  if (Math.floor(parseIp(target) / 2 ** 24) === 127) return { ok: true, there: { steps: [], hops: [], notes: [], trail: [], at: fromId, packet: { dport: port } }, back: { steps: [], hops: [], notes: [], trail: [] }, target };
  const there = send(lab, fromId, target, { proto, port, table });
  if (!there.ok) return { ok: false, there, failed: "there", at: there.at, reason: there.reason, fix: there.fix, target };
  const answering = deviceById(lab, there.at);
  if (answering.kind === "internet" && there.at !== fromId && isPrivate(there.source) && !answering.config.answerPrivate) {
    const why = whyNotSwapped(lab, there.passed.at(-1), there.source);
    return { ok: false, there, failed: "back", at: there.at, target, reason: `The question reached the Internet, but the answer cannot come back: ${there.source} is a private address, which the Internet does not carry. ${why.reason}`, fix: why.fix };
  }
  const back = send(lab, there.at, there.source, { source: there.packet.dst, back: there.entered || {}, proto, port: there.packet.sport, sport: there.packet.dport, table });
  if (!back.ok) return { ok: false, there, back, failed: "back", at: back.at, reason: `The question arrived, but the answer did not come back. ${back.reason}`, fix: back.fix, target };
  if (back.source !== target) return { ok: false, there, back, failed: "back", at: fromId, target, reason: `${start.name} asked ${target}, but the answer comes from ${back.source}, so ${start.name} throws it away. The answer has to pass the same NAT router as the question.` };
  return { ok: true, there, back, target };
}
export const ping = (lab, fromId, target) => exchange(lab, fromId, target);
/** Opens a web page: like `exchange`, but the machine there must also have one. */
export function visit(lab, fromId, target, port = 80) {
  const result = exchange(lab, fromId, target, { proto: "tcp", port });
  if (!result.ok) return result;
  const server = deviceById(lab, result.there.at), arrived = result.there.packet.dport;
  if ([80, 443].includes(arrived) && (server.kind === "internet" || server.config.services?.includes("web"))) return { ...result, server: server.name };
  return { ...result, ok: false, failed: "service", at: server.id, reason: server.config.services?.includes("web") ? `${server.name} answers, but has nothing on port ${arrived}; its web page is on port 80.` : `${server.name} answers, but has no web page.`, ...(server.kind === "server" && [80, 443].includes(arrived) ? { fix: { type: "web-on", device: server.id, label: `Turn on the web page of ${server.name}` } } : {}) };
}

/** The routers on the way, for `tracert`. */
export const trace = (lab, fromId, target) => { const result = ping(lab, fromId, target); return { ...result, hops: result.there?.hops || [] }; };

/* ------------------------------------------------------------------ DHCP */
const poolFor = (device, ip) => (device.config.dhcp?.pools || []).find((pool) => pool.net && contains(pool.net, pool.prefix, ip));
const inRange = (value, [from, to]) => value >= parseIp(from) && value <= parseIp(to || from);

function pickAddress(lab, server, pool, hostId, previous) {
  const used = new Set(lab.devices.flatMap((device) => (device.id === hostId ? [] : interfacesOf(device).map((item) => item.ip).filter(Boolean))));
  const free = (value) => !used.has(formatIp(value)) && !(server.config.dhcp.excluded || []).some((range) => inRange(value, range));
  const network = describeNetwork(pool.net, pool.prefix);
  const first = parseIp(network.first), last = parseIp(network.last);
  if (previous && contains(pool.net, pool.prefix, previous) && free(parseIp(previous))) return previous;
  for (let value = first; value <= last; value += 1) if (free(value)) return formatIp(value);
  return "";
}

/**
 * A machine asks for an address. `{ lab, ok, lease, messages: [{ name, steps }], reason, fix }`. Without an answer the old address is given up.
 */
export function requestLease(lab, hostId, portName_) {
  const host = deviceById(lab, hostId);
  const [port, settings] = Object.entries(host.config.ports).find(([name, item]) => (portName_ ? name === portName_ : item.mode === "dhcp")) || [];
  if (!port) return { lab, ok: false, messages: [], reason: `${host.name} has a fixed address. Set it to “automatic” first.` };
  const fail = (reason, steps = [], fix) => ({ lab: patchPort(lab, hostId, port, { mode: "dhcp", lease: null }), ok: false, messages: steps.length ? [{ name: "Discover", steps }] : [], reason, fix });
  if (!isPortLive(lab, host, port)) { const why = whyNoAnswer(lab, host, { port }, "0.0.0.0"); return fail(why.reason, [], why.fix); }
  const domain = reach(lab, host, port);
  let offer = null, trouble = null, repair = null;
  const asked = (entry) => (roleOf(entry.device) === "router" ? stoppedAt(entry.device, entry.item.name, "in", { proto: "udp", src: "0.0.0.0", dst: "255.255.255.255", sport: 68, dport: 67 }) : null);
  for (const entry of domain) {
    if (!entry.item.ip || !(entry.device.config.dhcp?.pools || []).length) continue;
    const blocked = asked(entry);
    if (blocked) { trouble ||= blocked.reason; repair ||= blocked.fix; continue; }
    const pool = poolFor(entry.device, entry.item.ip);
    if (pool) { offer = { server: entry.device, pool, steps: entry.steps, address: entry.item.ip }; break; }
    trouble ||= `${entry.device.name} hands out addresses, but none of its pools is for ${cidr(networkOf(entry.item.ip, entry.item.prefix), entry.item.prefix)}.`;
  }
  for (const entry of offer ? [] : domain) {
    if (!entry.item.helper || !entry.item.ip) continue;
    const blocked = asked(entry);
    if (blocked) { trouble ||= blocked.reason; repair ||= blocked.fix; continue; }
    const way = send(lab, entry.device.id, entry.item.helper, { proto: "udp", port: 67 });
    if (!way.ok) { trouble = `${entry.device.name} passes the question on to ${entry.item.helper}, which it cannot reach. ${way.reason}`; continue; }
    const server = deviceById(lab, way.at), pool = poolFor(server, entry.item.ip);
    if (!pool) { trouble = `${server.name} got the question, but has no pool for ${cidr(networkOf(entry.item.ip, entry.item.prefix), entry.item.prefix)}.`; continue; }
    const answer = send(lab, server.id, entry.item.ip, { proto: "udp", port: 67 });
    if (!answer.ok) { trouble = `${server.name} got the question, but its answer does not come back. ${answer.reason}`; continue; }
    offer = { server, pool, steps: [...entry.steps, ...way.steps], address: entry.item.helper, relay: entry.device.name };
    break;
  }
  if (!offer) {
    const router = domain.find((entry) => roleOf(entry.device) === "router" && entry.item.ip);
    const elsewhere = lab.devices.find((device) => (device.config.dhcp?.pools || []).length && !domain.some((entry) => entry.device.id === device.id));
    const longest = domain.reduce((best, entry) => (entry.steps.length > best.length ? entry.steps : best), []);
    return fail(trouble || (router && elsewhere ? `${elsewhere.name} hands out addresses, but it is behind ${router.device.name}, and routers stop these questions. Give ${at(router.device, router.item.name)} a helper address (ip helper-address ${mainAddress(elsewhere) || "…"}).`
      : `Nothing on this network hands out addresses. Make an address pool (DHCP) on a router or a server.`), longest, trouble ? repair : undefined);
  }
  const ip = pickAddress(lab, offer.server, offer.pool, hostId, settings.lease?.ip);
  if (!ip) return fail(`${offer.server.name} has no address left in ${cidr(offer.pool.net, offer.pool.prefix)}.`, offer.steps);
  const lease = { ip, prefix: offer.pool.prefix, gateway: offer.pool.gateway || "", dns: offer.pool.dns || "", days: offer.pool.days || 1, server: offer.server.id, pool: offer.pool.name, from: offer.address };
  const answer = [...offer.steps].reverse().map((step) => ({ link: step.link, from: step.to, to: step.from }));
  return {
    lab: patchPort(lab, hostId, port, { mode: "dhcp", lease }), ok: true, lease, relay: offer.relay,
    messages: [{ name: "Discover", steps: offer.steps }, { name: "Offer", steps: answer }, { name: "Request", steps: offer.steps }, { name: "Acknowledge", steps: answer }],
  };
}
/** The addresses a machine has handed out. */
export const leasesOf = (lab, serverId) => lab.devices.flatMap((device) => (roleOf(device) === "host" ? Object.values(device.config.ports) : []).filter((port) => port.mode === "dhcp" && port.lease?.server === serverId).map((port) => ({ ...port.lease, device })));

/** A steady, made-up hardware address for a port (the 02 marks it as made up). */
export function macOf(device, port = "") {
  let hash = 2166136261;
  for (const char of `${device.id}${port}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  const hex = `02${(hash % 256).toString(16).padStart(2, "0")}${hash.toString(16).padStart(8, "0")}`;
  return hex.match(/.{4}/g).join(".");
}

/* ------------------------------------------------------------------ problems */
/**
 * Everything that is not right yet: `{ id, level, text, link?, device?, fix? }`. "bad" cannot work, "warn" works only partly,
 * "setup" is simply not filled in.
 */
export function findProblems(lab) {
  const list = [];
  const add = (level, text, where, fix) => list.push({ id: `${where.link || where.device}:${list.length}`, level, text, ...where, ...(fix ? { fix } : {}) });
  for (const link of lab.links) linkProblems(lab, link, add);

  const seen = new Map();
  const everything = lab.devices.flatMap((device) => interfacesOf(device).filter((item) => item.ip).map((item) => ({ device, item })));
  for (const entry of everything) {
    const first = seen.get(entry.item.ip);
    if (first) add("bad", `${first.device.name} and ${entry.device.name} both have the address ${entry.item.ip}.`, { device: entry.device.id });
    else seen.set(entry.item.ip, entry);
  }
  // The same network in two places: a router would only ever find one of them.
  const reported = new Set();
  const segments = [];
  for (const entry of everything) {
    if (!isUp(lab, entry.device, entry.item)) continue;
    const key = `${entry.device.id} ${entry.item.name}`;
    if (segments.some((segment) => segment.members.has(key))) continue;
    const others = reach(lab, entry.device, entry.item.port, entry.item.tag);
    segments.push({ entry, members: new Set([key, ...others.map((other) => `${other.device.id} ${other.item.name}`)]) });
  }
  segments.forEach((one, index) => segments.slice(index + 1).forEach((two) => {
    const a = one.entry.item, b = two.entry.item;
    if (!overlaps(a.ip, a.prefix, b.ip, b.prefix)) return;
    const text = `${cidr(networkOf(a.ip, a.prefix), a.prefix)} is used in two places that are not one network: at ${one.entry.device.name} and at ${two.entry.device.name}.`;
    if (!reported.has(text)) { reported.add(text); add("bad", text, { device: two.entry.device.id }); }
  }));
  for (const device of lab.devices) deviceProblems(lab, device, add);
  for (const { switches: [device], vlans } of missingRouters(lab)) if (vlans.length > 1) add("setup", `Machines in VLAN ${inWords(vlans)} do not reach each other: no router joins them.`, { device }, { type: "router", device, label: "Add a router" });
  for (const { device, text, fix } of ospfView(lab).trouble) add("warn", text, { device }, fix);
  return list;
}

const nextFree = (lab, item) => {
  const used = new Set(lab.devices.flatMap((device) => interfacesOf(device).map((entry) => entry.ip)));
  const network = describeNetwork(item.ip, item.prefix);
  for (let value = parseIp(network.first), left = 1024; value <= parseIp(network.last) && left; value += 1, left -= 1) if (!used.has(formatIp(value))) return formatIp(value);
  return "";
};

function linkProblems(lab, link, add) {
  const ends = [link.a, link.b].map((end) => { const device = deviceById(lab, end.device); return { ...end, name: at(device, end.port), device, role: roleOf(device), items: interfacesOf(device).filter((item) => item.port === end.port), config: device.config.ports[end.port] }; });
  const where = { link: link.id };
  const dead = ends.filter((end) => !isPortOn(end.device, end.port));
  if (dead.length) {
    dead.forEach((end) => { const why = off(end.device, end.port); add(end.items.some((item) => item.ip) || end.role === "switch" ? "bad" : "setup", why.reason, where, why.fix); });
    return;
  }
  const [a, b] = ends;
  const switches = ends.filter((end) => end.role === "switch");
  if (switches.length === 2) {
    const [one, two] = [a.config, b.config];
    if (one.mode !== two.mode) { const end = one.mode === "trunk" ? b : a; add("bad", `One end is a trunk and ${end.name} is an access port, so only one VLAN gets through.`, where, { type: "port", device: end.device.id, port: end.port, change: { mode: "trunk" }, label: `Make ${end.name} a trunk` }); }
    else if (one.mode === "access" && one.vlan !== two.vlan) add("bad", `${a.name} is in VLAN ${one.vlan} and ${b.name} is in VLAN ${two.vlan}. Make both a trunk to carry several VLANs.`, where, { type: "trunk", ends: [[a.device.id, a.port], [b.device.id, b.port]], label: "Make both ends a trunk" });
    else if (one.mode === "trunk" && (one.native || 1) !== (two.native || 1)) add("bad", `The native VLANs differ: ${one.native || 1} and ${two.native || 1}.`, where);
    return;
  }
  if (switches.length === 1) {
    const [port] = switches, other = port === a ? b : a;
    if (other.role === "internet") {
      const around = reach(lab, other.device, other.port).map((entry) => roleOf(entry.device));
      if (!around.includes("router") && around.filter((role) => role === "host").length > 1) add("warn", `${other.device.name} has one address to give here, and several machines want it. Put a router between ${other.device.name} and ${port.device.name}.`, where, missingRouters(lab).some((group) => group.internet?.link === link.id) ? { type: "router", device: port.device.id, label: "Add a router" } : null);
    }
    const tagged = other.items.filter((item) => item.tag !== null && item.name !== other.port);
    if (tagged.length && port.config.mode !== "trunk") add("bad", `${other.device.name} uses VLAN ports here, so ${port.name} must be a trunk.`, where, { type: "port", device: port.device.id, port: port.port, change: { mode: "trunk" }, label: `Make ${port.name} a trunk` });
    else if (other.role === "host" && port.config.mode === "trunk") add("warn", `${port.name} is a trunk, but ${other.device.name} does not understand VLAN tags. It only gets VLAN ${port.config.native || 1}.`, where, { type: "port", device: port.device.id, port: port.port, change: { mode: "access" }, label: `Make ${port.name} an access port` });
    for (const item of tagged) if (port.config.mode === "trunk" && item.vlan && !(item.vlan in port.device.config.vlans)) add("bad", `${port.device.name} does not have VLAN ${item.vlan}, which ${other.device.name} uses.`, where, { type: "vlan", device: port.device.id, vlan: item.vlan, label: `Add VLAN ${item.vlan} to ${port.device.name}` });
    if (other.role !== "host" && !other.items.some((item) => item.ip)) add("setup", `${other.name} has no address yet.`, where);
    return;
  }
  const one = a.items.find((item) => item.ip), two = b.items.find((item) => item.ip);
  const empty = [[a, one], [b, two]].filter(([, item]) => !item);
  if (empty.length) { add("setup", empty.length === 2 ? "Neither end has an address yet." : `${empty[0][0].name} has no address yet.`, where); return; }
  if (!sameNetwork(one.ip, two.ip, one.prefix) || !sameNetwork(one.ip, two.ip, two.prefix)) {
    const host = [[a, one, two], [b, two, one]].find(([end]) => end.role === "host" && end.config.mode !== "dhcp");
    const ip = host && nextFree(lab, host[2]);
    add("bad", `${one.ip}/${one.prefix} and ${two.ip}/${two.prefix} are not in the same network.`, where, ip ? { type: "address", device: host[0].device.id, port: host[0].port, ip, prefix: host[2].prefix, label: `Give ${host[0].device.name} ${ip}` } : null);
  } else if (one.prefix !== two.prefix) add("bad", `The masks differ: /${one.prefix} at ${a.name}, /${two.prefix} at ${b.name}.`, where);
}

/** Access lists and NAT that are half set up. */
function routerServices(lab, device, routes, add, where) {
  const { config } = device, named = Object.entries({ ...config.ports, ...config.subs });
  for (const [name, port] of named) for (const list of new Set([port.aclIn, port.aclOut].filter(Boolean))) if (!listOf(device, list)) add("warn", `${at(device, name)} uses the list ${list}, which does not exist, so it lets everything through.`, where);
  for (const list of config.acls || []) {
    const lines = linesOf(list);
    if (!named.some(([, port]) => port.aclIn === list.name || port.aclOut === list.name)) continue;
    if (lines.length && lines.every((line) => line.action === "deny")) add("warn", `List ${list.name} on ${device.name} only blocks. What no line allows is blocked too, so nothing gets through.`, where, { type: "permit-rest", device: device.id, list: list.name, label: "Allow everything else" });
    for (const { line, by } of hiddenLines(list)) add("warn", `List ${list.name} on ${device.name}: “${ruleText(line)}” never counts, because “${ruleText(by)}” stands above it.`, where, { type: "show", part: "rules", device: device.id, label: "Show the rules" });
  }
  const nat = natOf(device), sides = new Set(named.map(([, port]) => port.nat)), [toInternet] = portsToInternet(lab, device);
  const repair = toInternet ? { type: "nat", device: device.id, port: toInternet, label: `Set up NAT on ${device.name}` } : null;
  if (nat.rules.length || nat.statics.length) {
    const missing = ["inside", "outside"].filter((side) => !sides.has(side));
    if (missing.length) add("warn", `${device.name} uses NAT, but no port is marked as ${missing.join(" or ")}.`, where, repair);
    for (const rule of nat.rules) if (!listOf(device, rule.acl)) add("warn", `NAT on ${device.name} looks at list ${rule.acl}, which does not exist, so it swaps nothing.`, where, repair);
    for (const rule of nat.rules) if (!rule.port && !nat.pools.some((pool) => pool.name === rule.pool)) add("warn", `NAT on ${device.name} uses the pool ${rule.pool}, which does not exist.`, where);
    for (const entry of nat.statics) if (!outsideIp(device, entry)) add("warn", `NAT on ${device.name} uses the address of ${entry.outside}, which has none.`, where);
  } else if (toInternet) {
    const internet = deviceById(lab, otherEnd(linkAt(lab, device.id, toInternet), device.id).device);
    if (!internet.config.answerPrivate && isPortLive(lab, device, toInternet) && routes.some((route) => route.port !== toInternet && route.prefix > 0 && isPrivate(route.net) && route.prefix < 30)) add("warn", `Machines behind ${device.name} cannot use the Internet yet: their addresses are private, and ${device.name} does not swap them (NAT).`, where, repair);
  }
}

function deviceProblems(lab, device, add) {
  const role = roleOf(device), where = { device: device.id };
  if (role === "router") {
    const used = routesOf(lab, device);
    for (const route of device.config.routes) {
      if (used.some((item) => item.type === "S" && item.net === route.net && item.prefix === route.prefix)) continue;
      if (used.some((item) => item.net === route.net && item.prefix === route.prefix)) continue;
      add("warn", `${device.name} does not use its route to ${route.net}/${route.prefix}: ${route.via} cannot be reached from here.`, where);
    }
    routerServices(lab, device, used, add, where);
    for (const [name, sub] of Object.entries(device.config.subs || {})) if (!sub.vlan) add("warn", `${at(device, name)} has no VLAN yet. Type “encapsulation dot1q” with its number.`, where);
    return;
  }
  if (role === "switch") {
    for (const [name, port] of Object.entries(device.config.ports)) {
      if (port.mode !== "trunk" && !(port.vlan in device.config.vlans) && linkAt(lab, device.id, name)) add("bad", `${at(device, name)} is in VLAN ${port.vlan}, which ${device.name} does not have.`, where, moveToVlan(lab, device, name) || { type: "vlan", device: device.id, vlan: port.vlan, label: `Add VLAN ${port.vlan} to ${device.name}` });
    }
    for (const vlan of vlansDropped(lab, device)) add("bad", `${device.name} does not have VLAN ${vlan}, so it does not pass it on to the switches on either side.`, where, { type: "vlan", device: device.id, vlan, label: `Add VLAN ${vlan} to ${device.name}` });
    return;
  }
  if (role !== "host") return;
  const wired = Object.entries(device.config.ports).filter(([name]) => linkAt(lab, device.id, name));
  if (!wired.length) return;
  const waiting = wired.find(([, port]) => port.mode === "dhcp" && !port.lease);
  if (waiting) add("warn", `${device.name} did not get an address.`, where, { type: "lease", device: device.id, label: "Ask again" });
  const item = interfacesOf(device).find((entry) => entry.ip && isUp(lab, device, entry));
  if (!item) { if (!waiting && !interfacesOf(device).some((entry) => entry.ip)) add("setup", `${device.name} has no address yet.`, where); return; }
  const around = reach(lab, device, item.port).filter((entry) => entry.item.ip);
  const near = around.filter((entry) => sameNetwork(entry.item.ip, item.ip, item.prefix));
  const direct = roleOf(deviceById(lab, otherEnd(linkAt(lab, device.id, item.port), device.id).device)) !== "switch";
  if (around.length && !near.length && !direct) {
    const router = around.find((entry) => roleOf(entry.device) === "router") || around[0];
    const ip = device.config.ports[item.port].mode === "dhcp" ? "" : nextFree(lab, router.item);
    add("bad", `${device.name} (${item.ip}/${item.prefix}) is not in the network around it, ${cidr(networkOf(router.item.ip, router.item.prefix), router.item.prefix)}.`, where, ip ? { type: "address", device: device.id, port: item.port, ip, prefix: router.item.prefix, label: `Give ${device.name} ${ip}` } : null);
    return;
  }
  const gateway = gatewayOf(device), router = near.find((entry) => roleOf(entry.device) === "router");
  const fix = router && device.config.ports[item.port].mode !== "dhcp" ? { type: "gateway", device: device.id, ip: router.item.ip, label: `Use ${router.item.ip} (${router.device.name})` } : null;
  if (!gateway) { if (router) add("warn", `${device.name} has no gateway, so it only reaches its own network.`, where, fix); return; }
  if (!sameNetwork(gateway, item.ip, item.prefix)) add("bad", `${device.name}’s gateway ${gateway} is not in its own network ${cidr(networkOf(item.ip, item.prefix), item.prefix)}.`, where, fix);
  else if (gateway === item.ip) add("bad", `${device.name} has its own address as the gateway.`, where, fix);
  else if (!near.some((entry) => entry.item.ip === gateway)) { const why = whyNoAnswer(lab, device, item, gateway); add("bad", `${device.name}’s gateway ${gateway} does not answer. ${why.reason}`, where, why.fix || fix); }
}
