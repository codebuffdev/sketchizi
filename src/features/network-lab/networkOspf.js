// OSPF: routers tell their neighbours which networks they have, and each works out the shortest way to all of them.
import { cidr, contains, formatIp, networkOf, parseIp, wildcardOf } from "./ipv4.js";
import { roleOf } from "./networkModel.js";
import { interfacesOf, isUp, reach } from "./networkLinks.js";
import { fitsPlace } from "./networkRules.js";

const settingsOf = (device, item) => (item.name.includes(".") ? device.config.subs[item.name] : device.config.ports[item.name]);
/** The area of a port, from the “network” line that fits it most exactly; null when none does. */
export function areaOf(device, item) {
  const lines = (device.config.ospf?.networks || []).filter((line) => item.ip && fitsPlace(item.ip, { ip: line.net, wild: line.wild }));
  return lines.length ? lines.reduce((best, line) => (parseIp(line.wild) < parseIp(best.wild) ? line : best)).area : null;
}
export const costOf = (device, item) => settingsOf(device, item)?.cost || 1;
export function routerIdOf(device) {
  if (device.config.ospf?.routerId) return device.config.ospf.routerId;
  const ips = interfacesOf(device).filter((item) => item.ip && item.on).map((item) => parseIp(item.ip));
  return ips.length ? formatIp(Math.max(...ips)) : "";
}
const netOf = (item) => formatIp(networkOf(item.ip, item.prefix));

const views = new WeakMap();
/**
 * Who talks to whom: `{ routers: Map(id -> { device, id, ports, links }), trouble }`. `links`: `[{ to, area, cost, port, via }]`; `trouble`: pairs that
 * share a cable but do not become neighbours, `[{ device, text, fix }]`. Worked out once for each state of the network.
 */
export function ospfView(lab) {
  if (views.has(lab)) return views.get(lab);
  const routers = new Map(), trouble = [];
  for (const device of lab.devices) {
    if (roleOf(device) !== "router" || !device.config.ospf) continue;
    const { passive = [] } = device.config.ospf;
    const ports = interfacesOf(device).filter((item) => item.ip && isUp(lab, device, item)).map((item) => ({ item, area: areaOf(device, item), cost: costOf(device, item), passive: passive.includes(item.name) }));
    routers.set(device.id, { device, id: routerIdOf(device), ports, links: [] });
  }
  const told = new Set();
  for (const router of routers.values()) for (const mine of router.ports) {
    for (const entry of reach(lab, router.device, mine.item.port, mine.item.tag)) {
      const other = routers.get(entry.device.id), theirs = other?.ports.find((port) => port.item.name === entry.item.name);
      if (!theirs || (mine.area === null && theirs.area === null)) continue;
      const problem = differences(router, mine, other, theirs);
      if (!problem) { router.links.push({ to: other.device.id, area: mine.area, cost: mine.cost, port: mine.item.name, via: theirs.item.ip }); continue; }
      const key = [`${router.device.id} ${mine.item.name}`, `${other.device.id} ${theirs.item.name}`].sort().join();
      if (problem.quiet || told.has(key)) continue;
      told.add(key);
      trouble.push({ device: router.device.id, text: `${router.device.name} and ${other.device.name} do not exchange routes (OSPF): ${problem.text}`, fix: problem.fix });
    }
  }
  const view = { routers, trouble };
  views.set(lab, view);
  return view;
}
function differences(router, mine, other, theirs) {
  const [a, b] = [router.device.name, other.device.name];
  const missing = mine.area === null ? [router, mine, theirs] : theirs.area === null ? [other, theirs, mine] : null;
  if (missing) { const [who, port, far] = missing; return { text: `${who.device.name} does not include its port ${port.item.name}.`, fix: { type: "ospf-add", device: who.device.id, net: netOf(port.item), wild: wildcardOf(port.item.prefix), area: far.area, label: `Include it on ${who.device.name}` } }; }
  if (mine.passive || theirs.passive) return { quiet: true };
  if (!contains(netOf(mine.item), mine.item.prefix, theirs.item.ip) || mine.item.prefix !== theirs.item.prefix) return { text: `${mine.item.ip}/${mine.item.prefix} and ${theirs.item.ip}/${theirs.item.prefix} are not in the same network.` };
  if (mine.area !== theirs.area) return { text: `the cable is in area ${mine.area} at ${a} and in area ${theirs.area} at ${b}.`, fix: { type: "ospf-add", device: other.device.id, net: netOf(theirs.item), wild: "0.0.0.0", ip: theirs.item.ip, area: mine.area, label: `Use area ${mine.area} on ${b}` } };
  if (router.id === other.id) return { text: `both have the router ID ${router.id}.` };
  return null;
}

/**
 * What a router learned: `[{ type: "O", net, prefix, via, port, distance: 110, metric, kind: "O"|"O IA"|"O E2" }]`.
 * `outside(device)` gives the other routes a router may pass on (its static ones).
 */
export function ospfRoutes(lab, device, outside) {
  const { routers } = ospfView(lab), self = routers.get(device.id);
  if (!self) return [];
  const areasOf = (router) => [...new Set(router.ports.map((port) => port.area).filter((area) => area !== null))];
  // A way goes through the own area, then area 0, then the area it ends in; never from one side area straight to another.
  const best = new Map(), open = [];
  const visit = (id, area, phase, cost, first, crossed) => { const key = `${id} ${area} ${phase}`, known = best.get(key); if (known && known.cost <= cost) return; const state = { id, area, phase, cost, first, crossed }; best.set(key, state); open.push(state); };
  for (const area of areasOf(self)) visit(device.id, area, area === 0 ? 1 : 0, 0, null, false);
  while (open.length) {
    let at = 0;
    for (let index = 1; index < open.length; index += 1) if (open[index].cost < open[at].cost) at = index;
    const [state] = open.splice(at, 1), { id, area, phase, cost, first, crossed } = state;
    if (best.get(`${id} ${area} ${phase}`) !== state) continue;
    const router = routers.get(id), areas = areasOf(router);
    if (phase === 0 && areas.includes(0)) visit(id, 0, 1, cost, first, true);
    if (phase === 1) for (const next of areas) if (next !== 0) visit(id, next, 2, cost, first, true);
    for (const link of router.links) if (link.area === area) visit(link.to, area, phase, cost + link.cost, first || { via: link.via, port: link.port }, crossed);
  }
  const found = new Map();
  const offer = (net, prefix, route) => { const key = cidr(net, prefix), known = found.get(key), rank = { O: 0, "O IA": 1, "O E2": 2 }; if (!known || rank[route.kind] < rank[known.kind] || (route.kind === known.kind && (route.metric < known.metric || (route.metric === known.metric && route.way < known.way)))) found.set(key, { type: "O", net, prefix, distance: 110, ...route }); };
  for (const { id, area, cost, first, crossed } of best.values()) {
    if (!first) continue;
    const router = routers.get(id), { ospf } = router.device.config;
    for (const port of router.ports) if (port.area === area) offer(netOf(port.item), port.item.prefix, { ...first, metric: cost + port.cost, way: cost, kind: crossed ? "O IA" : "O" });
    if (!ospf.defaultRoute && !ospf.redistribute) continue;
    const own = outside(router.device);
    if (ospf.defaultRoute && (ospf.defaultRoute === "always" || own.some((route) => route.prefix === 0))) offer("0.0.0.0", 0, { ...first, metric: 1, way: cost, kind: "O E2" });
    if (ospf.redistribute) for (const route of own) if (route.prefix > 0) offer(route.net, route.prefix, { ...first, metric: 20, way: cost, kind: "O E2" });
  }
  return [...found.values()];
}
/** `[{ id, name, area, port, via }]`. */
export function ospfNeighbours(lab, device) {
  const { routers } = ospfView(lab);
  return (routers.get(device.id)?.links || []).map((link) => ({ id: routers.get(link.to).id, name: routers.get(link.to).device.name, area: link.area, port: link.port, via: link.via }));
}
/** Turns OSPF on for every port with an address, except those that lead to the Internet or that NAT calls “outside”. */
export function ospfFor(lab, device, leadsOut) {
  const networks = interfacesOf(device).filter((item) => item.ip && settingsOf(device, item)?.nat !== "outside" && !leadsOut(item)).map((item) => ({ net: netOf(item), wild: wildcardOf(item.prefix), area: 0 }));
  return { id: 1, routerId: "", networks, passive: [], defaultRoute: device.config.routes.some((route) => route.prefix === 0), redistribute: false };
}
