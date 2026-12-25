// "Set it up for me": fills in what is missing so that everyone reaches everyone. What someone set themselves stays as it is.
import { describeNetwork, formatIp, isPrivate, networkOf, overlaps, parseIp, cidr } from "./ipv4.js";
import { applyFix } from "./networkFixes.js";
import { deviceById, linkAt, otherEnd, patchConfig, patchPort, roleOf, routerPorts } from "./networkModel.js";
import { gatewayOf, interfacesOf, reach } from "./networkLinks.js";
import { natOf, portsToInternet, setupNat } from "./networkNat.js";
import { areaOf, ospfFor } from "./networkOspf.js";
import { addMissingRouters } from "./networkRouters.js";
import { findProblems, lookup, requestLease, routesOf } from "./networkSim.js";

const across = (lab, device, port) => { const link = linkAt(lab, device.id, port); return link ? otherEnd(link, device.id) : null; };
const kindAcross = (lab, device, port) => { const far = across(lab, device, port); return far ? roleOf(deviceById(lab, far.device)) : ""; };

/** The VLANs that machines use on the switches behind a port. */
function vlansBehind(lab, id) {
  const seen = new Set([id]), queue = [id], vlans = new Set();
  while (queue.length) {
    const sw = deviceById(lab, queue.pop());
    for (const [name, port] of Object.entries(sw.config.ports)) {
      const far = across(lab, sw, name), other = far && deviceById(lab, far.device);
      if (!other) continue;
      if (roleOf(other) === "switch") { if (!seen.has(other.id)) { seen.add(other.id); queue.push(other.id); } } else if (roleOf(other) === "host" && port.mode !== "trunk") vlans.add(port.vlan);
    }
  }
  return [...vlans].sort((a, b) => a - b);
}

/** `{ lab, changes: [text] }`; no changes when there is nothing to do. */
export function autoSetup(start) {
  // Machines that only a router can join get one first; the rounds below then set it up.
  let { lab, changes } = addMissingRouters(start);
  // An address given at the end of one round can tell a router port of the next which network it is in.
  for (let round = 0; round < 4; round += 1) {
    const next = oneRound(lab);
    if (!next.changes.length) break;
    lab = next.lab;
    changes.push(...next.changes);
  }
  return { lab, changes };
}
function oneRound(start) {
  let lab = start;
  const changes = [];
  const say = (text) => changes.push(text);
  const get = (id) => deviceById(lab, id);
  const routers = lab.devices.filter((device) => roleOf(device) === "router").map((device) => device.id);
  const everyIp = () => lab.devices.flatMap((device) => interfacesOf(device).filter((item) => item.ip));
  const inUse = (net, prefix) => everyIp().some((item) => overlaps(item.ip, item.prefix, net, prefix)) || lab.devices.some((device) => (device.config.dhcp?.pools || []).some((pool) => pool.net && overlaps(pool.net, pool.prefix, net, prefix)) || (device.config.routes || []).some((route) => route.prefix > 0 && overlaps(route.net, route.prefix, net, prefix)));
  const freshLan = (wish) => { for (const third of [wish, ...Array(254).keys()].filter(Boolean)) if (third < 255 && !inUse(`192.168.${third}.0`, 24)) return [`192.168.${third}.0`, 24]; return ["172.16.0.0", 24]; };
  const freshLink = (ends) => { // just big enough for the routers on it
    let size = 30;
    while (size > 24 && 2 ** (32 - size) - 2 < ends) size -= 1;
    const step = 2 ** (32 - size);
    for (let value = parseIp("10.0.0.0"); value < parseIp("10.0.255.0"); value += step) if (!inUse(formatIp(value), size)) return [formatIp(value), size];
    return ["10.255.0.0", size];
  };
  const freeIn = (net, prefix, from = 1) => { const used = new Set([...everyIp().map((item) => item.ip), ...lab.devices.map((device) => device.config.gateway)]), info = describeNetwork(net, prefix); for (let value = networkOf(net, prefix) + from; value <= parseIp(info.last); value += 1) if (!used.has(formatIp(value))) return formatIp(value); return from > 1 ? freeIn(net, prefix) : ""; };

  // 1. Every port with a cable is on.
  for (const id of routers) for (const [name, port] of Object.entries(get(id).config.ports)) {
    if (port.up !== false || !linkAt(lab, id, name)) continue;
    lab = patchPort(lab, id, name, { up: true });
    say(`${get(id).name}: turned on ${name}`);
  }
  // 2. Switches carry all VLANs between them and to a router that divides its port.
  for (const id of routers) for (const [name, port] of Object.entries(get(id).config.ports)) {
    const far = across(lab, get(id), name);
    if (!far || kindAcross(lab, get(id), name) !== "switch" || port.ip) continue;
    const vlans = vlansBehind(lab, far.device), subs = Object.keys(get(id).config.subs).filter((sub) => sub.startsWith(`${name}.`));
    if (subs.length || !vlans.some((vlan) => vlan !== 1)) continue;
    for (const vlan of vlans) lab = patchPort(lab, id, `${name}.${vlan}`, { vlan, up: true, ip: "", prefix: 24, ...(vlan === 1 ? { native: true } : {}) });
    say(`${get(id).name}: ${name} serves VLAN ${vlans.join(", ")}`);
  }
  // Two untouched ports between switches carry VLAN 1 only: a trunk when machines behind either use another VLAN.
  for (const link of lab.links) {
    const ends = [link.a, link.b];
    if (!ends.every((end) => roleOf(get(end.device)) === "switch" && get(end.device).config.ports[end.port].mode === "access" && get(end.device).config.ports[end.port].vlan === 1)) continue;
    if (!vlansBehind(lab, link.a.device).some((vlan) => vlan !== 1)) continue;
    lab = applyFix(lab, { type: "trunk", ends: ends.map((end) => [end.device, end.port]) });
    say(`${get(link.a.device).name} – ${get(link.b.device).name}: the cable now carries all VLANs (trunk)`);
  }
  for (let round = 0; round < 60; round += 1) {
    const problem = findProblems(lab).find((item) => (item.link || item.fix?.type === "vlan") && ["trunk", "vlan", "port"].includes(item.fix?.type) && item.fix.change?.mode !== "access");
    if (!problem) break;
    lab = applyFix(lab, problem.fix);
    say(problem.fix.label.replace(/^Make (.*) a trunk$/, "$1: now carries all VLANs (trunk)"));
  }
  // 3. An address on every router port.
  for (const id of routers) for (const [name, port] of routerPorts(get(id).config)) {
    const socket = name.split(".")[0], device = get(id);
    if (port.ip || !linkAt(lab, id, socket) || (!name.includes(".") && Object.keys(device.config.subs).some((sub) => sub.startsWith(`${name}.`)))) continue;
    if (name.includes(".") && !port.vlan) continue;
    const item = interfacesOf(device).find((entry) => entry.name === name), around = reach(lab, device, socket, item.tag);
    const internet = around.find((entry) => roleOf(entry.device) === "internet"), neighbour = around.find((entry) => roleOf(entry.device) === "router" && entry.item.ip), machine = around.find((entry) => roleOf(entry.device) === "host" && entry.item.ip && entry.device.config.ports[entry.item.port].mode !== "dhcp");
    let ip, prefix;
    if (internet?.item.ip || neighbour) { const like = (internet?.item.ip ? internet : neighbour).item; prefix = like.prefix; ip = freeIn(like.ip, prefix); }
    else if (machine) { const gateway = gatewayOf(machine.device), used = everyIp().some((entry) => entry.ip === gateway); prefix = machine.item.prefix; ip = gateway && !used && overlaps(gateway, 32, machine.item.ip, prefix) ? gateway : freeIn(machine.item.ip, prefix); }
    else { const [net, size] = around.some((entry) => roleOf(entry.device) === "host") || !around.length ? freshLan(port.vlan) : freshLink(1 + around.filter((entry) => roleOf(entry.device) === "router").length); prefix = size; ip = freeIn(net, size); }
    if (!ip || routerPorts(device.config).some(([other, settings]) => other !== name && settings.ip && overlaps(settings.ip, settings.prefix, ip, prefix))) continue;
    lab = patchPort(lab, id, name, { ip, prefix, up: true });
    say(`${device.name} ${name}: ${ip}/${prefix}`);
  }
  // 4. The way to the Internet, shared by everyone inside.
  for (const id of routers) for (const name of portsToInternet(lab, get(id))) {
    const far = across(lab, get(id), name), provider = get(far.device).config.ports[far.port].ip;
    if (provider && !get(id).config.routes.some((route) => route.prefix === 0)) { lab = patchConfig(lab, id, ({ routes }) => ({ routes: [...routes, { net: "0.0.0.0", prefix: 0, via: provider }] })); say(`${get(id).name}: everything else goes to the Internet (${provider})`); }
  }
  // 5. Routers tell each other what they know, when one does not know everything.
  const nets = () => routers.flatMap((id) => routesOf(lab, get(id)).filter((route) => route.type === "C" && isPrivate(route.net)));
  const groups = routers.length > 1 && routers.some((id) => { const own = routesOf(lab, get(id)); return nets().some((net) => { const way = lookup(own, net.net); return !way || (way.prefix === 0 && portsToInternet(lab, get(id)).includes(way.port)); }); });
  const outside = "8.8.8.8", stranded = routers.some((id) => portsToInternet(lab, get(id)).length) && routers.some((id) => !lookup(routesOf(lab, get(id)), outside) && interfacesOf(get(id)).some((item) => item.ip));
  if (groups || stranded) {
    for (const id of routers) {
      const device = get(id), out = portsToInternet(lab, device), wanted = ospfFor(lab, device, (item) => out.includes(item.name)), { ospf } = device.config;
      if (!ospf) { if (wanted.networks.length) { lab = patchConfig(lab, id, { ospf: wanted }); say(`${device.name}: exchanges routes with the other routers (OSPF)`); } continue; }
      const missing = interfacesOf(device).filter((item) => item.ip && areaOf(device, item) === null && !out.includes(item.name));
      const lines = wanted.networks.filter((line) => missing.some((item) => formatIp(networkOf(item.ip, item.prefix)) === line.net));
      if (lines.length) { lab = patchConfig(lab, id, { ospf: { ...ospf, networks: [...ospf.networks, ...lines] } }); say(`${device.name}: tells the others about ${lines.map((line) => line.net).join(", ")} (OSPF)`); }
    }
  }
  for (const id of routers) {
    const [name] = portsToInternet(lab, get(id)), nat = natOf(get(id));
    if (!name || nat.rules.length || nat.statics.length || !routesOf(lab, get(id)).some((route) => route.port !== name && route.prefix > 0 && isPrivate(route.net))) continue;
    lab = setupNat(lab, id, name, routesOf(lab, get(id)));
    say(`${get(id).name}: machines inside share its public address (NAT)`);
  }
  // 6. Every machine gets an address: PCs by themselves, servers a fixed one.
  const hosts = lab.devices.filter((device) => roleOf(device) === "host").map((device) => device.id);
  for (const id of [...hosts].sort((a, b) => (get(a).kind === "server" ? 0 : 1) - (get(b).kind === "server" ? 0 : 1))) {
    for (const [name, port] of Object.entries(get(id).config.ports)) {
      if (!linkAt(lab, id, name)) continue;
      const around = reach(lab, get(id), name), router = around.find((entry) => roleOf(entry.device) === "router" && entry.item.ip), known = router || around.find((entry) => entry.item.ip);
      const item = router?.item, settings = port.mode === "dhcp" ? port.lease : port;
      if (settings?.ip) {
        if (port.mode !== "dhcp" && !get(id).config.gateway && item && overlaps(item.ip, item.prefix, port.ip, port.prefix)) { lab = patchConfig(lab, id, { gateway: item.ip, ...(get(id).config.dns ? {} : { dns: "8.8.8.8" }) }); say(`${get(id).name}: gateway ${item.ip}`); }
        continue;
      }
      if (get(id).kind === "server" || !router) {
        if (port.mode === "dhcp" && !router) continue;
        // One address is enough for a machine that nobody routes through.
        if (Object.entries(get(id).config.ports).some(([other, item2]) => other !== name && item2.ip)) continue;
        // A gateway that someone typed tells the network when no router does; when it contradicts what is there, that is theirs to settle.
        const typed = router ? "" : get(id).config.gateway;
        if (typed && (known ? !overlaps(typed, 32, known.item.ip, known.item.prefix) : inUse(typed, 24))) continue;
        const [net, prefix] = known ? [known.item.ip, known.item.prefix] : typed ? [typed, 24] : freshLan(1), ip = freeIn(net, prefix, prefix <= 27 ? 10 : 1);
        if (!ip) continue;
        lab = patchPort(lab, id, name, { mode: "static", ip, prefix });
        if (router) lab = patchConfig(lab, id, { gateway: item.ip, ...(get(id).config.dns ? {} : { dns: "8.8.8.8" }) });
        say(`${get(id).name}: ${ip}/${prefix}${router ? `, gateway ${item.ip}` : ""}`);
        continue;
      }
      let asked = requestLease(lab, id, name);
      if (!asked.ok) {
        const owner = router.device.id, info = describeNetwork(item.ip, item.prefix), { dhcp } = get(owner).config;
        if (item.prefix > 29 || dhcp.pools.some((pool) => pool.net === info.network && pool.prefix === info.prefix)) continue;
        let number = 1;
        while (dhcp.pools.some((pool) => pool.name === `LAN${number}`)) number += 1;
        const keep = formatIp(Math.min(parseIp(info.network) + (info.hosts > 60 ? 20 : 1), parseIp(info.last)));
        lab = patchConfig(lab, owner, { dhcp: { excluded: [...dhcp.excluded, [info.first, keep]], pools: [...dhcp.pools, { name: `LAN${number}`, net: info.network, prefix: info.prefix, gateway: item.ip, dns: "8.8.8.8", days: 1 }] } });
        say(`${get(owner).name}: hands out addresses in ${cidr(info.network, info.prefix)} (DHCP)`);
        asked = requestLease(lab, id, name);
      }
      if (!asked.ok) continue;
      lab = asked.lab;
      say(`${get(id).name}: gets ${asked.lease.ip} by itself`);
    }
  }
  return changes.length ? { lab, changes } : { lab: start, changes };
}
