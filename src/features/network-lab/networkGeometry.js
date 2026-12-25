// Where machines and cables are on the page: shared by the tab and its picture.

export const W = 124, H = 82;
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
    // How far from the middle of a card its edge is, in this direction.
    const edge = Math.min(W / 2 / Math.max(Math.abs(ux), 1e-6), H / 2 / Math.max(Math.abs(uy), 1e-6));
    const from = { x: a.x + shift.x, y: a.y + shift.y }, to = { x: b.x + shift.x, y: b.y + shift.y };
    // Labels stand beside the cable, further along when it leaves sideways so that they stay clear of the card.
    const label = (spot, way) => ({ x: spot.x + ux * way * (edge + 12 + Math.abs(ux) * 14), y: spot.y + uy * way * (edge + 12 + Math.abs(ux) * 14) });
    return [link.id, { from, to, a: label(from, 1), b: label(to, -1), short: length < edge * 2 + 60 }];
  }));
}
