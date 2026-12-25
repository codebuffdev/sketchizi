// What is wired to what: the ports of a machine that carry addresses, and how far a frame gets through the switches.
import { deviceById, linkAt, otherEnd, portsOf, roleOf } from "./networkModel.js";

/** The address in use on a port: typed in, or the one DHCP gave. */
const addressOn = (port) => (port.mode === "dhcp" ? port.lease || {} : port);

/** Every port that can have an address: `{ name, port (the socket), tag (VLAN of its frames or null), ip, prefix, on, helper }`. */
export function interfacesOf(device) {
  const role = roleOf(device), { config } = device;
  if (role === "switch") return [];
  const own = Object.entries(config.ports).map(([name, port]) => {
    const { ip = "", prefix = 24 } = addressOn(port);
    return { name, port: name, tag: null, ip, prefix, on: role === "host" || port.up !== false, helper: port.helper || "" };
  });
  const subs = Object.entries(config.subs || {}).map(([name, sub]) => ({
    name, port: name.split(".")[0], tag: sub.native ? null : sub.vlan ?? undefined, vlan: sub.vlan, ip: sub.ip || "", prefix: sub.prefix || 24,
    on: sub.up !== false && config.ports[name.split(".")[0]]?.up !== false, helper: sub.helper || "", native: Boolean(sub.native),
  }));
  return [...own, ...subs];
}
export const isPortOn = (device, port) => roleOf(device) === "host" || device.config.ports[port]?.up !== false;
/** A port works when it is on, has a cable, and the port at the other end is on too. */
export function isPortLive(lab, device, port) {
  const link = linkAt(lab, device.id, port);
  if (!link || !isPortOn(device, port)) return false;
  const far = otherEnd(link, device.id);
  return isPortOn(deviceById(lab, far.device), far.port);
}
export const isUp = (lab, device, item) => item.on && isPortLive(lab, device, item.port);
/** The address people mean by "this machine". */
export const mainAddress = (device) => interfacesOf(device).find((item) => item.ip)?.ip || "";
export const gatewayOf = (device) => { const leased = Object.values(device.config.ports).find((port) => port.mode === "dhcp"); return (leased ? leased.lease?.gateway : device.config.gateway) || ""; };

/* ------------------------------------------------------------------ switches */
const allows = (port, vlan) => port.allowed === "all" || port.allowed === undefined || port.allowed.includes(vlan) || vlan === (port.native || 1);
/** The VLAN a frame belongs to once it is inside the switch, or null when the port drops it. */
export const vlanIn = (port, tag) => (port.mode === "trunk" ? (tag === null ? port.native || 1 : allows(port, tag) ? tag : null) : tag === null || tag === port.vlan ? port.vlan : null);
/** The tag it leaves with; undefined when it does not go out there. */
export const tagOut = (port, vlan) => (port.mode === "trunk" ? (vlan === (port.native || 1) ? null : allows(port, vlan) ? vlan : undefined) : port.vlan === vlan ? null : undefined);

/**
 * Where a broadcast from a port gets to: `[{ device, item, steps }]`, nearest first. Switches pass it on inside one VLAN; a
 * router or a machine keeps it. Rings are safe: each switch passes a frame on once, as spanning tree makes sure of.
 */
/** The VLANs that machines on two sides of a switch use, but that the switch itself does not have: it drops their packets. */
export function vlansDropped(lab, sw) {
  const seen = new Set([sw.id]), times = new Map();
  for (const [name, port] of Object.entries(sw.config.ports)) {
    const first = port.mode === "trunk" && linkAt(lab, sw.id, name), near = first && otherEnd(first, sw.id);
    if (!near || seen.has(near.device) || roleOf(deviceById(lab, near.device)) !== "switch") continue;
    const used = new Set(), queue = [near.device];
    seen.add(near.device);
    while (queue.length) {
      const other = deviceById(lab, queue.pop());
      for (const [side, settings] of Object.entries(other.config.ports)) {
        const link = linkAt(lab, other.id, side), end = link && deviceById(lab, otherEnd(link, other.id).device);
        if (!end) continue;
        if (roleOf(end) === "switch") { if (!seen.has(end.id)) { seen.add(end.id); queue.push(end.id); } } else if (settings.mode !== "trunk") used.add(settings.vlan);
        else for (const sub of Object.values(end.config.subs || {})) if (sub.vlan) used.add(sub.vlan);
      }
    }
    for (const vlan of used) if (allows(port, vlan)) times.set(vlan, (times.get(vlan) || 0) + 1);
  }
  return [...times].filter(([vlan, sides]) => sides > 1 && !(vlan in sw.config.vlans)).map(([vlan]) => vlan);
}

export function reach(lab, device, port, tag = null) {
  const found = [], seen = new Set();
  if (!isPortLive(lab, device, port)) return found;
  let queue = [{ device, port, tag, steps: [] }];
  while (queue.length) {
    const next = [];
    for (const { device: from, port: out, tag: outTag, steps } of queue) {
      const link = linkAt(lab, from.id, out);
      const far = otherEnd(link, from.id), to = deviceById(lab, far.device);
      const path = [...steps, { link: link.id, from: from.id, to: to.id }];
      if (roleOf(to) !== "switch") {
        const item = interfacesOf(to).filter((entry) => entry.port === far.port && entry.on && entry.tag === outTag);
        // A VLAN port marked native takes the untagged frames instead of the socket itself.
        const taker = item.find((entry) => entry.native) || item[0];
        if (taker && !(to.id === device.id)) found.push({ device: to, item: taker, steps: path });
        continue;
      }
      const vlan = vlanIn(to.config.ports[far.port], outTag);
      if (vlan === null || !(vlan in to.config.vlans) || seen.has(`${to.id} ${vlan}`)) continue;
      seen.add(`${to.id} ${vlan}`);
      for (const { name } of portsOf(to)) {
        if (name === far.port || !isPortLive(lab, to, name)) continue;
        const leaving = tagOut(to.config.ports[name], vlan);
        if (leaving !== undefined) next.push({ device: to, port: name, tag: leaving, steps: path });
      }
    }
    queue = next;
  }
  return found;
}
