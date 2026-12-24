// Puts planned networks on router ports: the port gets the first address, everyone on that cable or switch moves along,
// and routes, gateways and address pools that named the old addresses follow.
import { joinExactly } from "./addressPlanner.js";
import { cidr, describeNetwork, formatIp, networkOf, overlaps, parseIp, parsePrefix } from "./ipv4.js";
import { deviceById, longPort, patchConfig, patchPort, roleOf, routerPorts } from "./networkModel.js";
import { interfacesOf } from "./networkLinks.js";
import { areaOf } from "./networkOspf.js";
import { reach, requestLease } from "./networkSim.js";

/** The places a network can go: every router port that is in use. */
export function planTargets(lab) {
  return lab.devices.filter((device) => roleOf(device) === "router").flatMap((device) => routerPorts(device.config).filter(([name, port]) => port.ip || name.includes(".") || lab.links.some((link) => [link.a, link.b].some((end) => end.device === device.id && end.port === name)))
    .filter(([name, port]) => port.ip || !Object.keys(device.config.subs).some((sub) => sub.startsWith(`${name}.`)))
    .map(([name, port]) => ({ device: device.id, port: name, label: `${device.name} ${name}`, now: port.ip ? cidr(networkOf(port.ip, port.prefix), port.prefix) : "" })));
}

/** `choices`: `[{ network: "10.0.0.0", prefix, device, port }]`. `{ lab, changes: [text] }` or `{ error }`; nothing is changed until the caller uses `lab`. */
export function applyPlan(start, choices) {
  if (!choices.length) return { error: "Choose where at least one of the networks goes." };
  let lab = start;
  const changes = [], moved = new Map(), networks = new Map(), taken = new Set();
  const put = (device, port, ip, prefix) => {
    const settings = port.includes(".") ? device.config.subs[port] : device.config.ports[port];
    if (settings.ip) moved.set(settings.ip, ip);
    lab = patchPort(lab, device.id, port, { ip, prefix, ...(roleOf(device) === "router" ? { up: true } : {}) });
    changes.push(`${device.name} ${port}: ${settings.ip ? `${settings.ip}/${settings.prefix} → ` : ""}${ip}/${prefix}`);
  };
  for (const { network, prefix, device: id, port } of choices) {
    const router = deviceById(lab, id), info = describeNetwork(network, prefix);
    const key = `${id} ${port}`;
    if (taken.has(key)) return { error: `${router.name} ${port} was chosen for two networks, or both ends of one cable were.` };
    const old = port.includes(".") ? router.config.subs[port] : router.config.ports[port];
    if (old.ip) networks.set(cidr(networkOf(old.ip, old.prefix), old.prefix), info);
    // Turned on first, so that the machines behind it can be found.
    lab = patchPort(lab, id, port, { up: true });
    if (port.includes(".")) lab = patchPort(lab, id, port.split(".")[0], { up: true });
    const around = reach(lab, deviceById(lab, id), port.split(".")[0], port.includes(".") && !old.native ? old.vlan : null).filter((entry) => roleOf(entry.device) !== "internet");
    const fixed = around.filter((entry) => roleOf(entry.device) === "router" ? entry.item.ip : entry.device.config.ports[entry.item.port].mode !== "dhcp");
    if (fixed.length + 1 > info.hosts) return { error: `${info.cidr} has room for ${info.hosts} addresses, but ${fixed.length + 1} machines are at ${router.name} ${port}.` };
    taken.add(key);
    let next = parseIp(info.first);
    put(router, port, formatIp(next), prefix);
    for (const entry of [...fixed].sort((a, b) => (roleOf(a.device) === "router" ? 0 : 1) - (roleOf(b.device) === "router" ? 0 : 1) || (parseIp(a.item.ip) ?? Infinity) - (parseIp(b.item.ip) ?? Infinity))) {
      next += 1;
      if (taken.has(`${entry.device.id} ${entry.item.name}`)) return { error: `${router.name} ${port} and ${entry.device.name} ${entry.item.name} are on the same network. Choose only one of them.` };
      taken.add(`${entry.device.id} ${entry.item.name}`);
      put(entry.device, entry.item.name, formatIp(next), prefix);
      if (roleOf(entry.device) === "host") lab = patchConfig(lab, entry.device.id, { gateway: info.first });
    }
  }
  // Only now are all new addresses known.
  const follow = (ip) => moved.get(ip) || ip;
  /** An address, or a whole network, with its wildcard: in access lists and OSPF. */
  const followPlace = (ip, wild) => { const now = networks.get(`${ip}/${parsePrefix(formatIp(2 ** 32 - 1 - parseIp(wild)))}`); return now ? { ip: now.network, wild: now.wildcard } : wild === "0.0.0.0" ? { ip: follow(ip), wild } : { ip, wild }; };
  for (const device of lab.devices) {
    const { config } = device, role = roleOf(device);
    if (role === "host" && !taken.has(`${device.id} ${Object.keys(config.ports)[0]}`) && moved.has(config.gateway)) lab = patchConfig(lab, device.id, { gateway: follow(config.gateway) });
    if (role === "host") { const names = config.names?.map((entry) => ({ ...entry, ip: follow(entry.ip) })); if (moved.has(config.dns) || (names && JSON.stringify(names) !== JSON.stringify(config.names))) lab = patchConfig(lab, device.id, { dns: follow(config.dns), ...(names ? { names } : {}) }); }
    if (role === "router") {
      for (const [name, port] of routerPorts(config)) if (port.helper) lab = patchPort(lab, device.id, name, { helper: follow(port.helper) });
      const routes = config.routes.map((route) => { const now = networks.get(`${route.net}/${route.prefix}`); return { ...route, via: follow(route.via), ...(now ? { net: now.network, prefix: now.prefix } : {}) }; });
      if (JSON.stringify(routes) !== JSON.stringify(config.routes)) { lab = patchConfig(lab, device.id, { routes }); changes.push(`${device.name}: routes follow the new addresses`); }
      const services = {
        ...(config.acls ? { acls: config.acls.map((list) => ({ ...list, rules: list.rules.map((rule) => ({ ...rule, ...(rule.from ? { from: followPlace(rule.from.ip, rule.from.wild) } : {}), ...(rule.to ? { to: followPlace(rule.to.ip, rule.to.wild) } : {}) })) })) } : {}),
        ...(config.ospf ? { ospf: { ...config.ospf, networks: config.ospf.networks.map((line) => { const { ip: net, wild } = followPlace(line.net, line.wild); return { ...line, net, wild }; }) } } : {}),
        ...(config.nat ? { nat: { ...config.nat, statics: (config.nat.statics || []).map((entry) => ({ ...entry, inside: follow(entry.inside) })) } } : {}),
        ...(config.hosts ? { hosts: config.hosts.map((entry) => ({ ...entry, ip: follow(entry.ip) })) } : {}), ...(config.nameServer ? { nameServer: follow(config.nameServer) } : {}),
      };
      if (Object.keys(services).some((key) => JSON.stringify(services[key]) !== JSON.stringify(config[key]))) { lab = patchConfig(lab, device.id, services); changes.push(`${device.name}: rules, OSPF and NAT follow too`); }
      if (config.ospf) {
        // A wide line may have covered the old network, but not the new one.
        const before = deviceById(start, device.id), now = deviceById(lab, device.id);
        const lines = interfacesOf(now).flatMap((item) => { const was = interfacesOf(before).find((other) => other.name === item.name), area = was?.ip ? areaOf(before, was) : null; return item.ip && area !== null && areaOf(now, item) === null ? [{ net: formatIp(networkOf(item.ip, item.prefix)), wild: describeNetwork(item.ip, item.prefix).wildcard, area }] : []; });
        if (lines.length) lab = patchConfig(lab, device.id, { ospf: { ...now.config.ospf, networks: [...now.config.ospf.networks, ...lines] } });
      }
    }
    if (config.dhcp?.pools.length) {
      let { excluded } = config.dhcp;
      const pools = config.dhcp.pools.map((pool) => {
        const now = networks.get(`${pool.net}/${pool.prefix}`);
        if (!now) return pool;
        const from = parseIp(pool.net), to = parseIp(now.network), last = parseIp(now.last);
        excluded = excluded.flatMap(([a, b]) => { if (!overlaps(a, 32, pool.net, pool.prefix)) return [[a, b]]; const first = parseIp(a) - from + to; return first > last ? [] : [[formatIp(first), formatIp(Math.min(parseIp(b || a) - from + to, last))]]; });
        // The set-aside part must leave some addresses to hand out.
        const kept = excluded.reduce((sum, [a, b]) => sum + (overlaps(a, 32, now.network, now.prefix) ? parseIp(b) - parseIp(a) + 1 : 0), 0);
        if (kept >= now.hosts) excluded = [...excluded.filter(([a]) => !overlaps(a, 32, now.network, now.prefix)), [now.first, now.first]];
        changes.push(`${device.name}: pool ${pool.name} hands out ${now.cidr}`);
        return { ...pool, net: now.network, prefix: now.prefix, gateway: follow(pool.gateway), dns: follow(pool.dns) };
      });
      lab = patchConfig(lab, device.id, { dhcp: { excluded, pools } });
    }
  }
  const clash = lab.devices.filter((device) => roleOf(device) === "router").flatMap((device) => { const list = routerPorts(device.config).filter(([, port]) => port.ip); return list.flatMap(([name, port], index) => list.slice(index + 1).filter(([, other]) => overlaps(port.ip, port.prefix, other.ip, other.prefix)).map(([other]) => `${longPort(name)} and ${longPort(other)} of ${device.name} would overlap. Give both a new network.`)); })[0];
  if (clash) return { error: clash };
  for (const device of lab.devices) {
    const waiting = roleOf(device) === "host" && Object.values(device.config.ports).find((port) => port.mode === "dhcp" && port.lease);
    if (!waiting) continue;
    const { lab: asked, lease } = requestLease(lab, device.id);
    if (lease && lease.ip !== waiting.lease.ip) changes.push(`${device.name}: gets ${lease.ip}/${lease.prefix} by itself`);
    lab = asked;
  }
  return { lab, changes };
}

/**
 * Static routes to the same next router that cover the same addresses with fewer lines: `[{ device, name, via, count, to: [cidr], lab }]`.
 * Left alone when another route or one of the router's own networks lies among them, because joining could then send packets another way.
 */
export function shorterRoutes(lab) {
  return lab.devices.filter((device) => roleOf(device) === "router").flatMap((device) => {
    const all = device.config.routes.filter((route) => route.prefix > 0);
    const own = routerPorts(device.config).filter(([, port]) => port.ip).map(([, port]) => ({ net: port.ip, prefix: port.prefix }));
    const wayOf = (route) => `${route.via} ${route.distance || 1}`;
    return [...new Set(all.map(wayOf))].flatMap((way) => {
      const routes = all.filter((route) => wayOf(route) === way), others = [...own, ...all.filter((route) => wayOf(route) !== way)];
      const to = joinExactly(routes.map((route) => ({ ip: route.net, prefix: route.prefix })));
      if (to.length >= routes.length || routes.some((route) => others.some((other) => overlaps(route.net, route.prefix, other.net, other.prefix)))) return [];
      const added = to.map((text) => { const [net, prefix] = text.split("/"); return { ...routes[0], net, prefix: Number(prefix) }; });
      return [{ device: device.id, name: device.name, via: routes[0].via, count: routes.length, to, lab: patchConfig(lab, device.id, { routes: [...device.config.routes.filter((route) => !routes.includes(route)), ...added] }) }];
    });
  });
}
