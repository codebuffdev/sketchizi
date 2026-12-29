// The document of a Network tab: machines, their settings and the cables between them. Pure; every change returns a new lab.
import { cidr, hostAddressProblem, networkOf, overlaps, parseIp, parsePrefix, formatIp } from "./ipv4.js";

export const LAB_VERSION = 1;
export const MAX_DEVICES = 200;
const copper = (...names) => names.map((name) => ({ name, media: "copper" }));
const fibre = (...names) => names.map((name) => ({ name, media: "fibre" }));

/** `host` machines have one address and a gateway; routers have an address on each port; switches only pass frames on. */
export const KINDS = Object.freeze({
  pc: { label: "PC", prefix: "PC", role: "host", ports: copper("Fa0") },
  server: { label: "Server", prefix: "Server", role: "host", ports: [...copper("Gi0"), ...fibre("Gi1")] },
  switch: { label: "Switch", prefix: "SW", role: "switch", ports: [...copper("Fa0/1", "Fa0/2", "Fa0/3", "Fa0/4", "Fa0/5", "Fa0/6", "Fa0/7", "Fa0/8", "Gi0/1"), ...fibre("Gi0/2")] },
  router: { label: "Router", prefix: "R", role: "router", ports: [...copper("Gi0/0", "Gi0/1", "Gi0/2"), ...fibre("Gi0/3")] },
  internet: { label: "Internet", prefix: "Internet", role: "internet", ports: [...copper("Port1", "Port2"), ...fibre("Port3")] },
});
export const kindOf = (device) => KINDS[device?.kind] || KINDS.pc;
export const roleOf = (device) => kindOf(device).role;
export const portsOf = (device) => kindOf(device).ports;
export const isCiscoLike = (device) => ["router", "switch"].includes(roleOf(device));
export const newId = (prefix) => `${prefix}-${globalThis.crypto?.randomUUID?.().slice(0, 8) || Math.random().toString(36).slice(2, 10)}`;

export { createLab } from "./newLab.js";

/** Makes sense of a stored lab: unknown machines and cables to nowhere are left out instead of breaking the tab. */
export function readLab(value) {
  const lab = value && typeof value === "object" ? value : {};
  const seen = new Set(), used = new Set();
  const devices = (Array.isArray(lab.devices) ? lab.devices : []).filter((device) => device && KINDS[device.kind] && typeof device.id === "string" && !seen.has(device.id) && seen.add(device.id))
    .map((device) => ({ ...device, x: Number(device.x) || 0, y: Number(device.y) || 0, name: String(device.name || KINDS[device.kind].label), config: { ...defaultConfig(device.kind), ...(device.config && typeof device.config === "object" ? device.config : {}) } }));
  const byId = new Map(devices.map((device) => [device.id, device]));
  const free = (end) => { const device = byId.get(end?.device); return device && portsOf(device).some((port) => port.name === end.port) && !used.has(`${end.device} ${end.port}`); };
  const links = (Array.isArray(lab.links) ? lab.links : []).filter((link) => {
    if (!link?.id || !free(link.a) || !free(link.b) || link.a.device === link.b.device) return false;
    used.add(`${link.a.device} ${link.a.port}`); used.add(`${link.b.device} ${link.b.port}`);
    return true;
  });
  return { ...lab, schemaVersion: LAB_VERSION, title: String(lab.title || "Network"), devices, links, ...(Array.isArray(lab.marks) ? { marks: readMarks(lab.marks, seen) } : {}) };
}

function readMarks(marks, seen) {
  const number = (value, least = -Infinity) => Math.max(least, Number(value) || 0);
  return marks.filter((mark) => mark && (mark.kind === "area" || mark.kind === "note") && typeof mark.id === "string" && !seen.has(mark.id) && seen.add(mark.id))
    .map((mark) => ({ ...mark, x: number(mark.x), y: number(mark.y), text: String(mark.text ?? ""), ...(mark.kind === "area" ? { width: number(mark.width, 80), height: number(mark.height, 60) } : {}) }));
}

/** A switch passes frames as soon as it has power; the ports of a router are off until someone turns them on. */
export function defaultConfig(kind) {
  const { role, ports } = KINDS[kind];
  if (role === "host") return { ports: Object.fromEntries(ports.map(({ name }) => [name, { mode: "static", ip: "", prefix: 24 }])), gateway: "", dns: "", ...(kind === "server" ? { services: ["web"], dhcp: { excluded: [], pools: [] } } : {}) };
  if (role === "switch") return { vlans: { 1: "default" }, ports: Object.fromEntries(ports.map(({ name }) => [name, { up: true, mode: "access", vlan: 1, native: 1, allowed: "all" }])) };
  if (role === "internet") return { answerPrivate: false, ports: Object.fromEntries(ports.map(({ name }, index) => [name, { up: true, ip: `203.0.113.${index * 4 + 1}`, prefix: 30 }])) };
  return { ports: Object.fromEntries(ports.map(({ name }) => [name, { up: false, ip: "", prefix: 24 }])), subs: {}, routes: [], dhcp: { excluded: [], pools: [] } };
}

export const deviceById = (lab, id) => lab.devices.find((device) => device.id === id) || null;
/** `{ lab }` with the new name, or `{ error }`. */
export function renameDevice(lab, device, name) {
  if (!name) return { error: "It needs a name." };
  if (KINDS[device.kind].role !== "host" && KINDS[device.kind].role !== "internet" && !/^[a-z][a-z0-9-]{0,62}$/i.test(name)) return { error: "Start with a letter; only letters, digits and hyphens." };
  if (lab.devices.some((other) => other.id !== device.id && other.name.toLowerCase() === name.toLowerCase())) return { error: `Another machine is already called ${name}.` };
  return { lab: name === device.name ? lab : patchDevice(lab, device.id, { name: name.slice(0, 63) }) };
}
export const patchDevice = (lab, id, change) => ({ ...lab, devices: lab.devices.map((device) => (device.id === id ? { ...device, ...(typeof change === "function" ? change(device) : change) } : device)) });
export const patchConfig = (lab, id, change) => patchDevice(lab, id, (device) => ({ config: { ...device.config, ...(typeof change === "function" ? change(device.config) : change) } }));
export const patchPort = (lab, id, port, change) => patchConfig(lab, id, (config) => (port.includes(".")
  ? { subs: { ...config.subs, [port]: { ...config.subs?.[port], ...change } } }
  : { ports: { ...config.ports, [port]: { ...config.ports[port], ...change } } }));

export function addDevice(lab, kind, { x = 0, y = 0, name, config } = {}) {
  const taken = new Set(lab.devices.map((device) => device.name.toLowerCase()));
  let number = 1;
  const { prefix } = KINDS[kind];
  const free = (index) => (kind === "internet" && index === 1 ? prefix : `${prefix}${index}`);
  while (taken.has(free(number).toLowerCase())) number += 1;
  const device = { id: newId(kind), kind, x, y, name: name || free(number), config: { ...defaultConfig(kind), ...config } };
  return { lab: { ...lab, devices: [...lab.devices, device] }, device };
}
export const removeDevices = (lab, ids) => ({ ...lab, devices: lab.devices.filter((device) => !ids.includes(device.id)), links: lab.links.filter((link) => !ids.includes(link.a.device) && !ids.includes(link.b.device)) });
export const removeLinks = (lab, ids) => ({ ...lab, links: lab.links.filter((link) => !ids.includes(link.id)) });

/**
 * Adds copies of machines from `from` (this network, or another) and of the cables between them: `{ lab, ids }`.
 * A copy keeps its settings but not its addresses: two machines with one address cannot both work.
 */
export function pasteDevices(lab, from, ids, shift) {
  const names = new Map();
  let next = lab;
  for (const id of ids) {
    const made = copyDevice(next, deviceById(from, id), shift);
    if (made.device) names.set(id, made.device.id);
    next = made.lab;
  }
  const links = from.links.filter((link) => names.has(link.a.device) && names.has(link.b.device)).map((link) => ({ ...link, id: newId("cable"), a: { ...link.a, device: names.get(link.a.device) }, b: { ...link.b, device: names.get(link.b.device) } }));
  return { lab: links.length ? { ...next, links: [...next.links, ...links] } : next, ids: [...names.values()] };
}
function copyDevice(lab, source, shift) {
  if (!source) return { lab, device: null };
  const config = structuredClone(source.config);
  const clear = (port) => { if ("ip" in port) port.ip = ""; delete port.lease; };
  Object.values(config.ports).forEach(clear);
  Object.values(config.subs || {}).forEach(clear);
  return addDevice(lab, source.kind, { x: source.x + shift.x, y: source.y + shift.y, config });
}

export const linkAt = (lab, device, port) => lab.links.find((link) => (link.a.device === device && link.a.port === port) || (link.b.device === device && link.b.port === port)) || null;
export const otherEnd = (link, device) => (link.a.device === device ? link.b : link.a);
export const mediaOf = (device, port) => portsOf(device).find((item) => item.name === port)?.media || "copper";
const MEDIA = { copper: "copper", fibre: "fibre" };
const freePorts = (lab, device, media) => portsOf(device).filter((port) => (!media || port.media === media) && !linkAt(lab, device.id, port.name)).map((port) => port.name);

/**
 * Whether a cable can go in. `from` and `to`: `{ device, port? }`; `cable`: "auto" | "copper" | "fibre".
 * `{ ok: true, a, b, media }`, or `{ ok: false, reason }` for what is impossible with real machines. What is possible but set up
 * wrong is not refused here: that cable goes in and says what is wrong.
 */
export function checkConnection(lab, from, to, cable = "auto") {
  const no = (reason) => ({ ok: false, reason });
  const one = deviceById(lab, from.device), two = deviceById(lab, to.device);
  if (!one || !two) return no("That machine is gone.");
  if (one.id === two.id) return no(`${one.name} cannot be connected to itself.`);
  if (one.kind === "internet" && two.kind === "internet") return no("The Internet is already one network. Connect it to a router.");
  for (const [device, end] of [[one, from], [two, to]]) {
    if (!end.port) continue;
    const other = linkAt(lab, device.id, end.port);
    if (!portsOf(device).some((port) => port.name === end.port)) return no(`${device.name} has no port ${end.port}.`);
    if (other) return no(`${device.name} ${end.port} already has a cable, to ${deviceById(lab, otherEnd(other, device.id).device).name}.`);
    if (cable !== "auto" && mediaOf(device, end.port) !== cable) return no(`A ${MEDIA[cable]} cable does not fit in ${device.name} ${end.port}: that port is for ${MEDIA[mediaOf(device, end.port)]}.`);
  }
  if (from.port && to.port && mediaOf(one, from.port) !== mediaOf(two, to.port)) return no(`${one.name} ${from.port} is ${mediaOf(one, from.port)} and ${two.name} ${to.port} is ${mediaOf(two, to.port)}. Both ends of a cable must be the same.`);
  const wanted = from.port ? mediaOf(one, from.port) : to.port ? mediaOf(two, to.port) : null;
  const kinds = wanted ? [wanted] : cable === "auto" ? ["copper", "fibre"] : [cable];
  for (const media of kinds) {
    const a = from.port || preferred(lab, one, two, media), b = to.port || preferred(lab, two, one, media);
    if (a && b) return { ok: true, media, a: { device: one.id, port: a }, b: { device: two.id, port: b } };
  }
  for (const device of [one, two]) {
    if (!freePorts(lab, device).length) return no(`${device.name} has no free port left.`);
    if (kinds.length === 1 && !portsOf(device).some((port) => port.media === kinds[0])) return no(`${device.name} has no ${MEDIA[kinds[0]]} port.`);
  }
  if (kinds.length === 1) { const full = [one, two].find((device) => !freePorts(lab, device, kinds[0]).length); return no(`${full.name} has no free ${MEDIA[kinds[0]]} port left.`); }
  return no(`${one.name} and ${two.name} have no free ports of the same kind.`);
}
/** Switches keep their fast port for other switches and routers. */
function preferred(lab, device, other, media) {
  const free = freePorts(lab, device, media);
  if (roleOf(device) === "switch" && roleOf(other) !== "host") return free.find((name) => name.startsWith("Gi")) || free[0];
  return free[0];
}

export function connect(lab, from, to, cable) {
  const check = checkConnection(lab, from, to, cable);
  if (!check.ok) return { lab, error: check.reason };
  const link = { id: newId("cable"), a: check.a, b: check.b, media: check.media };
  return { lab: { ...lab, links: [...lab.links, link] }, link };
}
/** Moves one end of a cable to another port of the same machine. */
export function moveCable(lab, linkId, deviceId, port) {
  const link = lab.links.find((item) => item.id === linkId);
  if (!link) return { lab, error: "That cable is gone." };
  const end = link.a.device === deviceId ? "a" : "b", other = end === "a" ? "b" : "a";
  if (link[end].port === port) return { lab };
  const check = checkConnection(removeLinks(lab, [linkId]), { device: deviceId, port }, link[other]);
  if (!check.ok) return { lab, error: check.reason };
  return { lab: { ...lab, links: lab.links.map((item) => (item.id === linkId ? { ...item, [end]: { device: deviceId, port } } : item)) } };
}

/** Every address a router has: its ports and the VLAN ports on them, `[name, settings]`. */
export const routerPorts = (config) => [...Object.entries(config.ports), ...Object.entries(config.subs || {})];
export const longPort = (name) => name.replace(/^Gi/, "GigabitEthernet").replace(/^Fa/, "FastEthernet");

/** Gives a port an address: `{ lab }` or `{ error }`. One router cannot have the same network on two ports. */
export function setAddress(lab, id, port, ip, mask) {
  const device = deviceById(lab, id);
  const text = String(ip || "").trim();
  if (!text) return { lab: patchPort(lab, id, port, { ip: "" }) };
  const prefix = parsePrefix(mask);
  if (parseIp(text) === null) return { error: `“${text}” is not an IP address. It has four numbers from 0 to 255, such as 192.168.1.10.` };
  if (prefix === null) return { error: `“${mask}” is not a mask. Use one such as 255.255.255.0.` };
  const problem = hostAddressProblem(text, prefix);
  if (problem) return { error: problem };
  if (roleOf(device) === "router" || roleOf(device) === "internet") {
    const clash = routerPorts(device.config).find(([name, other]) => name !== port && other.ip && overlaps(other.ip, other.prefix, text, prefix));
    if (clash) return { error: `${cidr(networkOf(text, prefix), prefix)} overlaps with ${longPort(clash[0])} (${clash[1].ip}/${clash[1].prefix}). Each port of a router needs a network of its own.` };
  }
  return { lab: patchPort(lab, id, port, { ip: text, prefix }) };
}

/** `via` is the next router's address, or the name of a port. */
export function addRoute(lab, id, { net, mask, via, distance = 1 }) {
  const device = deviceById(lab, id);
  const ip = parseIp(net), prefix = parsePrefix(mask);
  if (ip === null) return { error: `“${net}” is not a network address.` };
  if (prefix === null) return { error: `“${mask}” is not a mask.` };
  if (networkOf(ip, prefix) !== ip) return { error: `${net} is a machine’s address with this mask; the network is ${formatIp(networkOf(ip, prefix))}.` };
  const port = routerPorts(device.config).find(([name]) => name === via);
  if (!port) {
    if (parseIp(via) === null) return { error: "Give the address of the next router, such as 10.0.0.2." };
    if (routerPorts(device.config).some(([, item]) => item.ip === via)) return { error: `${via} is this router’s own address. Use the next router’s address.` };
  }
  const route = { net, prefix, via, ...(Number(distance) !== 1 ? { distance: Number(distance) } : {}) };
  const same = (item) => item.net === net && item.prefix === prefix && item.via === via;
  return { lab: patchConfig(lab, id, (config) => ({ routes: [...config.routes.filter((item) => !same(item)), route] })) };
}
