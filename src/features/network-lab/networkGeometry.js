// Where machines and cables are on the page: shared by the tab and its picture.

import { cidr } from "./ipv4.js";

export const W = 150, H = 60;
export const centre = (device) => ({ x: device.x + W / 2, y: device.y + H / 2 });

/** The line of each cable, cut off at the edge of the machines. Several cables between two machines lie side by side. */
export function cableLines(lab, moved) {
  const spots = new Map(lab.devices.map((device) => [device.id, centre({ ...device, ...moved?.[device.id] })]));
  const pairs = new Map();
  for (const link of lab.links) { const key = [link.a.device, link.b.device].sort().join(); pairs.set(key, [...(pairs.get(key) || []), link.id]); }
  return new Map(lab.links.map((link) => {
    const a = spots.get(link.a.device), b = spots.get(link.b.device), ids = [link.a.device, link.b.device].sort(), group = pairs.get(ids.join());
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1, side = (group.indexOf(link.id) - (group.length - 1) / 2) * 20 * (ids[0] === link.a.device ? 1 : -1);
    const ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
    const shift = { x: -uy * side, y: ux * side };
    const from = { x: a.x + shift.x, y: a.y + shift.y }, to = { x: b.x + shift.x, y: b.y + shift.y };
    return [link.id, { from, to }];
  }));
}

/** The addresses at one end of a cable: only routers and the Internet, because the card of a PC or server shows its own. */
export function addressesAt(device, port) {
  if (device.kind !== "router" && device.kind !== "internet") return [];
  const { ports, subs = {} } = device.config, own = (item) => (item?.mode === "dhcp" ? item.lease : item);
  const text = (item) => cidr(item.ip, item.prefix).replace(/\/24$/, "");
  const inside = Object.entries(subs).filter(([name, item]) => name.startsWith(`${port}.`) && own(item)?.ip).map(([, item]) => `VLAN ${item.vlan}: ${text(own(item))}`);
  const list = [...(own(ports[port])?.ip ? [text(own(ports[port]))] : []), ...inside];
  return list.length > 2 ? [list[0], `and ${list.length - 1} more`] : list;
}

const LINE = 14, LETTER = 6.4, overlaps = (a, b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.y - b.y) < (a.height + b.height) / 2;
/**
 * What is written on the cables: `[{ link, device, x, y, width, height, rows }]`, x and y in the middle.
 * Each stands right beside its machine; it moves along the cable, or stays away, rather than cover a card or another one.
 */
export function cableLabels(lab, lines, { ports = () => false, addresses = false, moved = null } = {}) {
  const machines = new Map(lab.devices.map((device) => [device.id, device]));
  const taken = lab.devices.map((device) => ({ ...centre({ ...device, ...moved?.[device.id] }), width: W + 6, height: H + 6 })), labels = [];
  const place = (link, end, from, to, rows) => {
    const width = Math.max(...rows.map((row) => row.length)) * LETTER + 10, height = rows.length * LINE + 3, length = Math.hypot(to.x - from.x, to.y - from.y) || 1, ux = (to.x - from.x) / length, uy = (to.y - from.y) / length;
    const clear = Math.min((W + width + 8) / 2 / Math.max(Math.abs(ux), 1e-6), (H + height + 8) / 2 / Math.max(Math.abs(uy), 1e-6));
    // On a level cable they stand above the line: side by side on it they would hide it.
    const lift = Math.abs(uy) < 0.25 ? height / 2 + 3 : 0;
    for (let far = clear; far < length * 0.62; far += 8) {
      const spot = { x: from.x + ux * far, y: from.y + uy * far - lift, width, height };
      if (taken.some((other) => overlaps(spot, other))) continue;
      taken.push(spot);
      labels.push({ link: link.id, device: end.device, ...spot, rows });
      return true;
    }
    return false;
  };
  const wanted = lab.links.flatMap((link) => {
    const { from, to } = lines.get(link.id), named = ports(link);
    return [[link.a, from, to], [link.b, to, from]].map(([end, near, far]) => ({ link, end, near, far, named, rows: [...(named ? [end.port] : []), ...(addresses ? addressesAt(machines.get(end.device), end.port) : [])] })).filter((item) => item.rows.length);
  });
  // The ports that were asked for come first; one that does not fit with its address stands alone.
  for (const { link, end, near, far, named, rows } of [...wanted.filter((item) => item.named), ...wanted.filter((item) => !item.named)]) if (!place(link, end, near, far, rows) && named && rows.length > 1) place(link, end, near, far, [end.port]);
  return labels;
}
