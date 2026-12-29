// The settings of a router or switch as the text its terminal shows.
import { cidr, maskOf } from "./ipv4.js";
import { portServiceText, serviceText } from "./networkCliServices.js";
import { longPort, portsOf, roleOf } from "./networkModel.js";

/** 10,20,30-32 */
export function vlanList(vlans) {
  const sorted = [...vlans].sort((a, b) => a - b), parts = [];
  for (const vlan of sorted) { const last = parts.at(-1); if (last && last[1] === vlan - 1) last[1] = vlan; else parts.push([vlan, vlan]); }
  return parts.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)).join(",");
}
/** "10,20,30-32" -> numbers, or null. */
export function parseVlans(text) {
  const list = [];
  for (const part of String(text).split(",")) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
    const from = Number(match?.[1]), to = Number(match?.[2] || match?.[1]);
    if (!match || from < 1 || to > 4094 || from > to) return null;
    for (let vlan = from; vlan <= to; vlan += 1) list.push(vlan);
  }
  return [...new Set(list)];
}

function routerPort(name, port, paste) {
  const lines = [`interface ${longPort(name)}`];
  if (port.note) lines.push(` description ${port.note}`);
  if (name.includes(".") && port.vlan) lines.push(` encapsulation dot1Q ${port.vlan}${port.native ? " native" : ""}`);
  lines.push(port.ip ? ` ip address ${port.ip} ${maskOf(port.prefix)}` : " no ip address");
  if (port.helper) lines.push(` ip helper-address ${port.helper}`);
  lines.push(...portServiceText(port));
  if (port.up === false) lines.push(" shutdown"); else if (paste) lines.push(" no shutdown");
  return lines;
}
function switchPort(name, port) {
  const lines = [`interface ${longPort(name)}`];
  if (port.note) lines.push(` description ${port.note}`);
  if (port.mode === "trunk") {
    lines.push(" switchport mode trunk");
    if ((port.native || 1) !== 1) lines.push(` switchport trunk native vlan ${port.native}`);
    if (Array.isArray(port.allowed)) lines.push(` switchport trunk allowed vlan ${vlanList(port.allowed) || "none"}`);
  } else {
    lines.push(" switchport mode access");
    if (port.vlan !== 1) lines.push(` switchport access vlan ${port.vlan}`);
  }
  if (port.up === false) lines.push(" shutdown");
  return lines;
}

/**
 * `paste: true` writes "no shutdown" out, so the text also works in a new router; a real router's own listing leaves it out.
 */
export function configText(device, { paste = false } = {}) {
  const role = roleOf(device), { config } = device;
  const blocks = [[`hostname ${device.name.replace(/\s+/g, "-")}`]];
  if (role === "switch") {
    for (const [vlan, name] of Object.entries(config.vlans)) if (vlan !== "1") blocks.push([`vlan ${vlan}`, ...(name ? [` name ${name.replace(/\s+/g, "_")}`] : [])]);
    for (const { name } of portsOf(device)) blocks.push(switchPort(name, config.ports[name]));
  } else if (role === "router") {
    const [before, after] = serviceText(config);
    blocks.push(...before);
    if (config.dhcp.excluded.length) blocks.push(config.dhcp.excluded.map(([from, to]) => `ip dhcp excluded-address ${from}${to && to !== from ? ` ${to}` : ""}`));
    for (const pool of config.dhcp.pools) blocks.push([`ip dhcp pool ${pool.name}`, ...(pool.net ? [` network ${pool.net} ${maskOf(pool.prefix)}`] : []), ...(pool.gateway ? [` default-router ${pool.gateway}`] : []), ...(pool.dns ? [` dns-server ${pool.dns}`] : []), ...((pool.days || 1) !== 1 ? [` lease ${pool.days}`] : [])]);
    for (const { name } of portsOf(device)) {
      blocks.push(routerPort(name, config.ports[name], paste));
      for (const [sub, port] of Object.entries(config.subs)) if (sub.startsWith(`${name}.`)) blocks.push(routerPort(sub, port, false));
    }
    if (config.routes.length) blocks.push(config.routes.map((route) => `ip route ${route.net} ${maskOf(route.prefix)} ${/^\d+\./.test(route.via) ? route.via : longPort(route.via)}${route.distance ? ` ${route.distance}` : ""}`));
    blocks.push(...after);
  }
  return [...blocks.map((block) => block.join("\n")), "end"].join("\n!\n");
}

/** What is switched on in a router besides its ports. */
export const ROUTER_USES = {
  nat: ({ nat }) => Boolean(nat && (nat.rules?.length || nat.statics?.length)),
  dhcp: ({ dhcp }) => dhcp.pools.length > 0,
  ospf: ({ ospf }) => Boolean(ospf),
  rules: ({ acls = [], nat }) => acls.some((list) => !nat?.rules?.some((rule) => rule.acl === list.name)),
};
/** The same in a word each, for its card: ["NAT", "DHCP"]. */
export const routerJobs = (config) => [["NAT", ROUTER_USES.nat], ["DHCP", ROUTER_USES.dhcp], ["OSPF", ROUTER_USES.ospf], ["DNS", ({ dnsServer }) => Boolean(dnsServer)], ["Rules", ROUTER_USES.rules]].filter(([, used]) => used(config)).map(([name]) => name);

/** What a machine is, in one line under its name. */
export function shortAddress(device) {
  const role = roleOf(device), { config } = device;
  if (role === "switch") { const count = Object.keys(config.vlans).length - 1; return count ? `VLAN ${vlanList(Object.keys(config.vlans).map(Number).filter((vlan) => vlan !== 1))}` : "One network"; }
  if (role === "internet") return "Outside world";
  const list = [...Object.values(config.ports), ...Object.values(config.subs || {})].map((port) => (port.mode === "dhcp" ? port.lease || { waiting: true } : port)).filter((port) => port.ip || port.waiting);
  if (!list.length) return "No address yet";
  if (list[0].waiting) return "Asking for an address";
  if (role === "host") return cidr(list[0].ip, list[0].prefix);
  const jobs = routerJobs(config);
  if (jobs.length) return jobs.length > 3 ? `${jobs.slice(0, 2).join(", ")} +${jobs.length - 2}` : jobs.join(", ");
  return `${list.length} ${list.length === 1 ? "network" : "networks"}`;
}
