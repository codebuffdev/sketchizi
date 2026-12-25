// NAT: a router swaps the private addresses inside for public ones outside, and back again on the answers.
import { cidr, formatIp, isPrivate, networkOf, overlaps, parseIp } from "./ipv4.js";
import { deviceById, linkAt, otherEnd, patchConfig, patchPort, roleOf, routerPorts } from "./networkModel.js";
import { interfacesOf } from "./networkLinks.js";
import { addRule, fitsPlace, isListNumber, listOf, listPermits } from "./networkRules.js";

export const NO_NAT = Object.freeze({ statics: [], pools: [], rules: [] });
export const natOf = (device) => ({ ...NO_NAT, ...device.config.nat });
export const sideOf = (device, name) => (name.includes(".") ? device.config.subs?.[name]?.nat : device.config.ports[name]?.nat) || "";
const portIp = (device, name) => interfacesOf(device).find((item) => item.name === name)?.ip || "";
/** `outside` is an address, or the name of the port whose address is used. */
export const outsideIp = (device, entry) => (parseIp(entry.outside) !== null ? entry.outside : portIp(device, entry.outside));

/** The addresses a router answers for although no port has them. */
export function ownsForNat(device, ip) {
  const nat = natOf(device), value = parseIp(ip);
  return nat.statics.some((entry) => entry.outside === ip) || nat.pools.some((pool) => value >= parseIp(pool.from) && value <= parseIp(pool.to));
}
/** A packet that comes in from outside gets the inside address back. `table`: the swaps made so far. */
export function swapIn(device, packet, table) {
  const fixed = natOf(device).statics.find((entry) => outsideIp(device, entry) === packet.dst && (!entry.proto || (entry.proto === packet.proto && entry.outsidePort === packet.dport)));
  if (fixed) return { ...packet, dst: fixed.inside, ...(fixed.proto ? { dport: fixed.insidePort } : {}) };
  const known = table.find((entry) => entry.device === device.id && entry.global === packet.dst && entry.proto === packet.proto && entry.peer === packet.src);
  return known ? { ...packet, dst: known.local } : packet;
}
/** A packet that leaves gets a public address: `{ packet }`, or `{ error }` when a pool is used up. */
export function swapOut(device, packet, port, table) {
  const nat = natOf(device);
  const fixed = nat.statics.find((entry) => entry.inside === packet.src && (!entry.proto || (entry.proto === packet.proto && entry.insidePort === packet.sport)));
  if (fixed) return { packet: { ...packet, src: outsideIp(device, fixed) || packet.src, ...(fixed.proto ? { sport: fixed.outsidePort } : {}) } };
  const rule = nat.rules.find((item) => (!item.port || item.port === port) && listPermits(device, item.acl, packet));
  if (!rule) return { packet };
  let global = rule.port ? portIp(device, rule.port) : "";
  if (!rule.port) {
    const pool = nat.pools.find((item) => item.name === rule.pool);
    if (!pool) return { error: `${device.name} should take a public address from the pool ${rule.pool}, which does not exist.` };
    const mine = table.find((entry) => entry.device === device.id && entry.pool === pool.name && entry.local === packet.src);
    if (mine) global = mine.global;
    else for (let value = parseIp(pool.from); value <= parseIp(pool.to) && !global; value += 1) if (rule.overload || !table.some((entry) => entry.device === device.id && entry.global === formatIp(value))) global = formatIp(value);
    if (!global) return { error: `${device.name} has no public address left in the pool ${pool.name}.` };
  }
  if (!global) return { packet };
  table.push({ device: device.id, local: packet.src, global, proto: packet.proto, sport: packet.sport, peer: packet.dst, dport: packet.dport, ...(rule.port ? {} : { pool: rule.pool }) });
  return { packet: { ...packet, src: global } };
}

/** The ports of a router with a cable to the Internet. */
export const portsToInternet = (lab, device) => routerPorts(device.config).filter(([name, port]) => port.ip && !name.includes(".")).map(([name]) => name).filter((name) => { const link = linkAt(lab, device.id, name); return link && roleOf(deviceById(lab, otherEnd(link, device.id).device)) === "internet"; });
const BLOCKS = [["10.0.0.0", 8, "0.255.255.255"], ["172.16.0.0", 12, "0.15.255.255"], ["192.168.0.0", 16, "0.0.255.255"]];

/** Everyone inside shares the address of `outside`: the usual home and office setup. Keeps what is there already; `routes`: what the router knows. */
export function setupNat(lab, id, outside, routes = []) {
  let next = lab;
  const router = deviceById(lab, id);
  for (const [name, port] of routerPorts(router.config)) if (port.ip || name === outside) next = patchPort(next, id, name, { nat: name === outside ? "outside" : "inside" });
  const nat = natOf(router);
  const inside = [...routerPorts(router.config).filter(([name, port]) => port.ip && name !== outside).map(([, port]) => [formatIp(networkOf(port.ip, port.prefix)), port.prefix]), ...routes.filter((route) => route.prefix > 0 && route.port !== outside).map((route) => [route.net, route.prefix])];
  const rule = nat.rules.find((item) => item.port === outside);
  let acls = router.config.acls || [], name = rule?.acl;
  if (!name) { let number = 1; while (listOf(router, String(number))) number += 1; name = String(number); }
  if (!listOf(router, name)) acls = [...acls, { name, kind: isListNumber(name) && Number(name) > 99 ? "extended" : "standard", rules: [] }];
  const { kind } = acls.find((list) => list.name === name);
  const kept = nat.rules.filter((item) => acls.some((list) => list.name === item.acl)); // a rule without its list swaps nothing
  for (const [ip, prefix, wild] of BLOCKS) {
    if (!inside.some(([net, size]) => isPrivate(net) && overlaps(net, size, ip, prefix))) continue;
    if (acls.find((list) => list.name === name).rules.some((item) => item.from?.ip === ip && item.from.wild === wild)) continue;
    acls = addRule(acls, name, kind, { action: "permit", from: { ip, wild }, ...(kind === "extended" ? { proto: "ip", to: { ip: "0.0.0.0", wild: "255.255.255.255" } } : {}) });
  }
  return patchConfig(next, id, { acls, nat: { ...nat, rules: rule ? kept : [...kept, { acl: name, port: outside, overload: true }] } });
}

/** Why a private address reached the Internet as it was: `{ reason, fix }`. `last`: `{ device, in, out }`, the router before the Internet. */
export function whyNotSwapped(lab, last, ip) {
  const router = last && deviceById(lab, last.device);
  if (!router || roleOf(router) !== "router") return { reason: "A router in between has to swap it for a public one (NAT)." };
  const fix = { type: "nat", device: router.id, port: last.out, label: `Set up NAT on ${router.name}` }, nat = natOf(router);
  if (!nat.rules.length && !nat.statics.length) return { reason: `${router.name} has to swap it for its public one (NAT).`, fix };
  if (sideOf(router, last.out) !== "outside") return { reason: `${router.name} uses NAT, but ${last.out} is not marked as the outside.`, fix };
  if (last.in && sideOf(router, last.in) !== "inside") return { reason: `${router.name} uses NAT, but ${last.in} is not marked as inside.`, fix };
  const list = nat.rules[0] && listOf(router, nat.rules[0].acl);
  const denied = list?.rules.some((rule) => rule.action === "deny" && fitsPlace(ip, rule.from));
  return { reason: `${router.name} uses NAT, but list ${nat.rules[0]?.acl || "of NAT"} does not name ${ip}.`, ...(denied ? {} : { fix }) };
}
export const poolWords = (pool) => `${pool.from} – ${pool.to} (${cidr(networkOf(pool.from, pool.prefix), pool.prefix)})`;
