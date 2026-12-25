// Places where only a router helps: machines in different VLANs, and the Internet plugged into a switch that several machines use.
import { H, W } from "./networkGeometry.js";
import { MAX_DEVICES, addDevice, checkConnection, connect, deviceById, linkAt, otherEnd, patchDevice, portsOf, removeLinks, roleOf } from "./networkModel.js";

const list = (items) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : String(items[0]));

/** Switches that are cabled together, with what hangs on them: `[{ switches, vlans, hosts, routed, internet: { device, link, on } }]`. */
function groups(lab) {
  const seen = new Set(), found = [];
  for (const start of lab.devices) {
    if (roleOf(start) !== "switch" || seen.has(start.id)) continue;
    const group = { switches: [], vlans: new Set(), hosts: new Set(), routed: false, internet: null }, queue = [start.id];
    seen.add(start.id);
    while (queue.length) {
      const sw = deviceById(lab, queue.shift());
      group.switches.push(sw.id);
      for (const { name } of portsOf(sw)) {
        const link = linkAt(lab, sw.id, name), other = link && deviceById(lab, otherEnd(link, sw.id).device), port = sw.config.ports[name];
        if (!other) continue;
        const role = roleOf(other);
        if (role === "switch") { if (!seen.has(other.id)) { seen.add(other.id); queue.push(other.id); } }
        else if (role === "router") group.routed = true;
        else if (role === "internet") group.internet ||= { device: other.id, link: link.id, on: sw.id };
        else { group.hosts.add(other.id); group.vlans.add(port.mode === "trunk" ? port.native || 1 : port.vlan); }
      }
    }
    found.push({ ...group, vlans: [...group.vlans].sort((a, b) => a - b), hosts: [...group.hosts] });
  }
  return found;
}

/** The groups that need a router and have none. `shared`: the Internet is among them, with one address for several machines. */
export const missingRouters = (lab) => groups(lab).filter((group) => !group.routed)
  .map((group) => ({ ...group, shared: Boolean(group.internet) && group.hosts.length > 1 }))
  .filter((group) => group.shared || group.vlans.length > 1);

/** Free space near a point, so that the new machine covers nothing. */
function spotNear(lab, x, y) {
  const free = (left, top) => lab.devices.every((device) => Math.abs(device.x - left) >= W + 24 || Math.abs(device.y - top) >= H + 24);
  const stepX = W + 46, stepY = H + 48;
  for (let ring = 0; ring < 12; ring += 1) for (let up = ring; up >= -ring; up -= 1) for (const side of ring ? [0, 1, -1, 2, -2, ring, -ring] : [0]) {
    if (Math.max(Math.abs(side), Math.abs(up)) !== ring) continue;
    if (free(x + side * stepX, y - up * stepY)) return { x: x + side * stepX, y: y - up * stepY };
  }
  return { x, y };
}

/** Puts a router where one is missing: `{ lab, text }`, or null when no switch there has a free port. */
export function addRouterFor(lab, group) {
  if (lab.devices.length >= MAX_DEVICES) return null;
  const { internet, shared } = group;
  let next = shared ? removeLinks(lab, [internet.link]) : lab;
  const made = addDevice(next, "router");
  const router = made.device.id;
  const on = [...(shared ? [internet.on] : []), ...group.switches].find((id) => checkConnection(made.lab, { device: id }, { device: router }).ok);
  if (!on) return null;
  const sw = deviceById(lab, on), net = shared && deviceById(lab, internet.device);
  const spot = net ? spotNear(lab, (net.x + sw.x) / 2, (net.y + sw.y) / 2) : spotNear(lab, sw.x, sw.y - H - 48);
  next = connect(patchDevice(made.lab, router, spot), { device: router }, { device: on }).lab;
  if (net) next = connect(next, { device: internet.device }, { device: router }).lab;
  const why = [net && `shares the one address of ${net.name}`, group.vlans.length > 1 && `joins VLAN ${list(group.vlans)}`].filter(Boolean);
  return { lab: next, text: `Added ${made.device.name} ${net ? `between ${net.name} and ${sw.name}` : `on ${sw.name}`}: it ${why.join(" and ")}` };
}

export function addMissingRouters(start) {
  let lab = start;
  const changes = [];
  for (const { switches } of missingRouters(start)) {
    const group = missingRouters(lab).find((item) => item.switches[0] === switches[0]), done = group && addRouterFor(lab, group);
    if (!done) continue;
    lab = done.lab;
    changes.push(done.text);
  }
  return { lab, changes };
}
export { list as inWords };
