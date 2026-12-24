// The terminal of a machine: Cisco-style on routers and switches, Windows-style on PCs and servers. Pure: a line in, a new lab
// and the lines to print out. Lines that start with "» " are Sketchizi's own explanations.
import { cidr, describeNetwork, formatIp, maskOf, networkOf, parseIp, parsePrefix } from "./ipv4.js";
import { addRoute, deviceById, linkAt, longPort, otherEnd, patchConfig, patchDevice, patchPort, portsOf, roleOf, setAddress } from "./networkModel.js";
import { configText, parseVlans, vlanList } from "./networkConfigText.js";
import { gatewayOf, interfacesOf, isPortLive, isPortOn, isUp, leasesOf, macOf, ping, reach, requestLease, routesOf, visit } from "./networkSim.js";
import { targetFor } from "./networkNames.js";
import { serviceCommands } from "./networkCliServices.js";

export const newSession = (device) => ({ mode: roleOf(device) === "host" ? "host" : "user" });
export function promptOf(device, session) {
  const name = device.name.replace(/\s+/g, "-");
  return { host: "C:\\>", user: `${name}>`, priv: `${name}#`, config: `${name}(config)#`, if: `${name}(config-${session.ports?.length > 1 ? "if-range" : session.ports?.[0]?.includes(".") ? "subif" : "if"})#`, vlan: `${name}(config-vlan)#`, dhcp: `${name}(dhcp-config)#`, acl: `${name}(config-${session.kind === "standard" ? "std" : "ext"}-nacl)#`, ospf: `${name}(config-router)#` }[session.mode];
}

const pad = (text, width) => `${text}`.padEnd(width);
const table = (head, rows, widths) => [head, ...rows].map((row) => row.map((cell, index) => (index === row.length - 1 ? `${cell}` : pad(cell, widths[index]))).join(" ").trimEnd());
const fail = (...out) => ({ out });
/** The parts of the settings that “exit” leaves for the general ones. */
const PARTS = ["if", "vlan", "dhcp", "acl", "ospf"];
const EXEC = ["user", "priv"], CONFIG = ["config"], IF = ["if"];

/** "g0/0", "GigabitEthernet0/0.10" -> the port's short name, or null. */
export function readPort(device, text) {
  const match = /^(g[a-z]*|f[a-z]*)(\d+\/\d+)(\.\d+)?$/i.exec(text);
  if (!match || !["gigabitethernet", "fastethernet"].some((word) => word.startsWith(match[1].toLowerCase()))) return null;
  const name = `${match[1][0].toLowerCase() === "g" ? "Gi" : "Fa"}${match[2]}`;
  return portsOf(device).some((port) => port.name === name) ? `${name}${match[3] || ""}` : null;
}

const TYPES = {
  ip: { name: "A.B.C.D", test: (text) => parseIp(text) !== null },
  mask: { name: "A.B.C.D", test: (text) => /\./.test(text) && parsePrefix(text) !== null },
  size: { name: "/nn", test: (text) => /^\/\d{1,2}$/.test(text) && parsePrefix(text) !== null },
  port: { name: "PORT", test: (text, device) => Boolean(readPort(device, text)) },
  n: { name: "NUMBER", test: (text) => /^\d+$/.test(text) },
  word: { name: "WORD", test: () => true },
  rest: { name: "LINE", test: () => true },
};

/* ------------------------------------------------------------------ what the commands do */
const setPorts = (ctx, change) => ({ lab: ctx.session.ports.reduce((lab, port) => patchPort(lab, ctx.device.id, port, typeof change === "function" ? change(port) : change), ctx.lab) });
const setDhcp = (ctx, change) => ({ lab: patchConfig(ctx.lab, ctx.device.id, (config) => ({ dhcp: { ...config.dhcp, ...change(config.dhcp) } })) });
const setPool = (ctx, change) => setDhcp(ctx, (dhcp) => ({ pools: dhcp.pools.map((pool) => (pool.name === ctx.session.pool ? { ...pool, ...change } : pool)) }));
const goto = (session) => ({ session });
const isSub = (port) => port.includes(".");

function enterPorts(ctx, ports) {
  let { lab } = ctx;
  for (const port of ports) {
    if (!isSub(port)) continue;
    if (roleOf(ctx.device) !== "router") return fail("% Invalid interface: only a router divides a port into parts.");
    if (!ctx.device.config.subs[port]) lab = patchPort(lab, ctx.device.id, port, { up: true, ip: "", prefix: 24 });
  }
  return { lab, session: { mode: "if", ports } };
}
function portRange(ctx, text) {
  const list = [];
  for (const part of text.replace(/\s*-\s*/g, "-").split(/\s*,\s*/)) {
    const match = /^([a-z]+)\s*(\d+)\/(\d+)(?:-(\d+))?$/i.exec(part.trim());
    if (!match) return fail("% Write a range such as fa0/1 - 4.");
    for (let number = Number(match[3]); number <= Number(match[4] || match[3]); number += 1) {
      const port = readPort(ctx.device, `${match[1]}${match[2]}/${number}`);
      if (!port) return fail(`% ${ctx.device.name} has no port ${match[1]}${match[2]}/${number}.`);
      list.push(port);
    }
  }
  return enterPorts(ctx, list);
}
function ipAddress(ctx, ip, mask) {
  if (ctx.session.ports.length > 1) return fail("% One address cannot go on several ports.");
  const [port] = ctx.session.ports;
  if (isSub(port) && !ctx.device.config.subs[port].vlan) return fail("% Give this part of the port a VLAN first: encapsulation dot1Q <number>");
  const next = setAddress(ctx.lab, ctx.device.id, port, ip, mask);
  if (next.error) return fail(`% Bad address`, `» ${next.error}`);
  const live = isSub(port) ? ctx.device.config.ports[port.split(".")[0]] : ctx.device.config.ports[port];
  return { ...next, out: live.up === false ? [`» ${longPort(port.split(".")[0])} is still off. Type “no shutdown”${isSub(port) ? " on it" : ""}.`] : [] };
}
function encapsulation(ctx, vlan, native) {
  const [port] = ctx.session.ports;
  if (!isSub(port)) return fail("% Use this on a part of a port, such as interface g0/0.10.");
  if (vlan < 1 || vlan > 4094) return fail("% A VLAN number is 1 to 4094.");
  const socket = port.split(".")[0];
  const clash = Object.entries(ctx.device.config.subs).find(([name, sub]) => name !== port && name.startsWith(`${socket}.`) && sub.vlan === vlan);
  if (clash) return fail(`% ${longPort(clash[0])} already uses VLAN ${vlan}.`);
  return setPorts(ctx, { vlan, native });
}
function power(ctx, up) {
  const before = ctx.device;
  const changed = ctx.session.ports.filter((port) => (isSub(port) ? before.config.subs[port].up !== false : isPortOn(before, port)) !== up);
  const next = setPorts(ctx, { up });
  const device = deviceById(next.lab, ctx.device.id);
  return { ...next, out: changed.flatMap((port) => {
    const name = longPort(port), live = isPortLive(next.lab, device, port.split(".")[0]);
    if (!up) return [`%LINK-5-CHANGED: Interface ${name}, changed state to administratively down`];
    return live ? [`%LINK-3-UPDOWN: Interface ${name}, changed state to up`] : [`» ${name} is on, but nothing answers at the other end${linkAt(next.lab, device.id, port.split(".")[0]) ? " (that port is off)" : " (no cable)"}.`];
  }) };
}
function vlanMode(ctx, vlans) {
  if (!vlans) return fail("% A VLAN number is 1 to 4094, such as 10 or 10,20.");
  const lab = patchConfig(ctx.lab, ctx.device.id, (config) => ({ vlans: { ...Object.fromEntries(vlans.map((vlan) => [vlan, defaultVlan(vlan)])), ...config.vlans } }));
  return { lab, session: { mode: "vlan", vlans } };
}
const defaultVlan = (vlan) => `VLAN${String(vlan).padStart(4, "0")}`;
function accessVlan(ctx, vlan) {
  if (vlan < 1 || vlan > 4094) return fail("% A VLAN number is 1 to 4094.");
  const next = setPorts(ctx, { vlan });
  if (vlan in ctx.device.config.vlans) return next;
  return { lab: patchConfig(next.lab, ctx.device.id, (config) => ({ vlans: { ...config.vlans, [vlan]: defaultVlan(vlan) } })), out: [`% Access VLAN does not exist. Creating vlan ${vlan}`] };
}
function allowed(ctx, text, how) {
  if (/^all$/i.test(text)) return setPorts(ctx, { allowed: "all" });
  if (/^none$/i.test(text)) return setPorts(ctx, { allowed: [] });
  const vlans = parseVlans(text);
  if (!vlans) return fail("% Write VLAN numbers such as 10,20 or 10-14.");
  return setPorts(ctx, (port) => {
    const now = ctx.device.config.ports[port].allowed, everything = now === "all" || !now;
    if (how === "set") return { allowed: vlans };
    if (how === "add") return { allowed: everything ? "all" : [...new Set([...now, ...vlans])].sort((a, b) => a - b) };
    const from = everything ? Object.keys(ctx.device.config.vlans).map(Number) : now;
    return { allowed: from.filter((vlan) => !vlans.includes(vlan)) };
  });
}
function staticRoute(ctx, net, mask, via, distance) {
  const next = addRoute(ctx.lab, ctx.device.id, { net, mask, via: readPort(ctx.device, via) || via, distance });
  if (next.error) return fail("%Inconsistent address and mask", `» ${next.error}`);
  const device = deviceById(next.lab, ctx.device.id);
  const used = routesOf(next.lab, device).some((route) => route.type === "S" && route.net === net && route.prefix === parsePrefix(mask));
  return { ...next, out: used ? [] : [`» Saved, but not used yet: ${via} cannot be reached from ${ctx.device.name}.`] };
}
function noRoute(ctx, net, mask, via) {
  const prefix = parsePrefix(mask), port = via && (readPort(ctx.device, via) || via);
  const keep = ctx.device.config.routes.filter((route) => !(route.net === net && route.prefix === prefix && (!port || route.via === port)));
  if (keep.length === ctx.device.config.routes.length) return fail("%No matching route to delete");
  return { lab: patchConfig(ctx.lab, ctx.device.id, { routes: keep }) };
}
function exclude(ctx, from, to = from) {
  if (parseIp(from) > parseIp(to)) return fail("% The first address is higher than the last.");
  return setDhcp(ctx, (dhcp) => ({ excluded: [...dhcp.excluded.filter(([a, b]) => a !== from || b !== to), [from, to]] }));
}
function poolMode(ctx, name) {
  const exists = ctx.device.config.dhcp.pools.some((pool) => pool.name === name);
  return { ...(exists ? {} : setDhcp(ctx, (dhcp) => ({ pools: [...dhcp.pools, { name, net: "", prefix: 24, gateway: "", dns: "", days: 1 }] }))), session: { mode: "dhcp", pool: name } };
}
function poolNetwork(ctx, ip, mask) {
  const prefix = parsePrefix(mask), net = formatIp(networkOf(ip, prefix));
  if (prefix > 30 || prefix < 8) return fail("% A pool needs a mask from /8 to /30.");
  return { ...setPool(ctx, { net, prefix }), out: net === ip ? [] : [`» ${ip} is inside ${cidr(net, prefix)}, so that network is used.`] };
}
function poolGateway(ctx, ip) {
  const pool = ctx.device.config.dhcp.pools.find((item) => item.name === ctx.session.pool);
  return { ...setPool(ctx, { gateway: ip }), out: pool?.net && networkOf(ip, pool.prefix) !== parseIp(pool.net) ? [`» ${ip} is not in ${cidr(pool.net, pool.prefix)}: machines will not reach that gateway.`] : [] };
}

/* ------------------------------------------------------------------ show */
const stateOf = (ctx, port) => (!isPortOn(ctx.device, port) ? "administratively down" : isPortLive(ctx.lab, ctx.device, port) ? "up" : "down");
const show = {
  brief(ctx) {
    const rows = interfacesOf(ctx.device).map((item) => { const on = item.on ? (isUp(ctx.lab, ctx.device, item) ? "up" : "down") : "administratively down"; return [longPort(item.name), item.ip || "unassigned", "YES", item.ip ? "manual" : "unset", on, on === "up" ? "up" : "down"]; });
    if (roleOf(ctx.device) === "switch") for (const { name } of portsOf(ctx.device)) { const on = stateOf(ctx, name); rows.push([longPort(name), "unassigned", "YES", "unset", on, on === "up" ? "up" : "down"]); }
    return table(["Interface", "IP-Address", "OK?", "Method", "Status", "Protocol"], rows, [24, 15, 3, 6, 21]);
  },
  route(ctx) {
    const routes = routesOf(ctx.lab, ctx.device).sort((a, b) => parseIp(a.net) - parseIp(b.net) || a.prefix - b.prefix);
    const last = routes.find((route) => route.prefix === 0);
    const lines = routes.flatMap((route) => {
      const own = interfacesOf(ctx.device).find((item) => item.name === route.port);
      const port = longPort(route.port);
      if (route.type === "C") return [`C        ${cidr(route.net, route.prefix)} is directly connected, ${port}`, ...(own?.ip ? [`L        ${own.ip}/32 is directly connected, ${port}`] : [])];
      if (route.type === "O") return [`${`${route.kind.replace("O ", route.prefix === 0 && route.kind === "O E2" ? "O*" : "O ")}`.padEnd(9)}${cidr(route.net, route.prefix)} [110/${route.metric}] via ${route.via}, ${port}`];
      return [`S${route.prefix === 0 ? "*" : " "}       ${cidr(route.net, route.prefix)} ${route.via ? `[${route.distance}/0] via ${route.via}` : `is directly connected, ${port}`}`];
    });
    return ["Codes: L - local, C - connected, S - static, O - OSPF, IA - OSPF from another area,", "       E2 - passed on by OSPF, * - candidate default", "", last ? `Gateway of last resort is ${last.via || "0.0.0.0"} to network 0.0.0.0` : "Gateway of last resort is not set", "", ...lines];
  },
  vlan(ctx) {
    const rows = Object.entries(ctx.device.config.vlans).map(([vlan, name]) => [vlan, name || defaultVlan(vlan), "active", Object.entries(ctx.device.config.ports).filter(([, port]) => port.mode !== "trunk" && port.vlan === Number(vlan)).map(([port]) => port).join(", ")]);
    const [head, ...lines] = table(["VLAN", "Name", "Status", "Ports"], rows, [4, 32, 9]);
    return [head, `---- ${"-".repeat(32)} --------- ${"-".repeat(31)}`, ...lines];
  },
  trunk(ctx) {
    const rows = Object.entries(ctx.device.config.ports).filter(([name, port]) => port.mode === "trunk" && isPortLive(ctx.lab, ctx.device, name)).map(([name, port]) => [name, "on", "802.1q", "trunking", port.native || 1, Array.isArray(port.allowed) ? vlanList(port.allowed) || "none" : "1-4094"]);
    return rows.length ? table(["Port", "Mode", "Encapsulation", "Status", "Native", "Vlans allowed"], rows, [11, 6, 14, 12, 7]) : ["» No trunk port is up."];
  },
  mac(ctx) {
    // What the switch would have learned once everyone has spoken: each machine, on the port its frames come in.
    const rows = [], seen = new Set();
    for (const { name } of portsOf(ctx.device)) {
      if (!isPortLive(ctx.lab, ctx.device, name)) continue;
      const port = ctx.device.config.ports[name];
      const vlans = port.mode === "trunk" ? Object.keys(ctx.device.config.vlans).map(Number) : [port.vlan];
      for (const vlan of vlans) {
        if (port.mode === "trunk" && port.allowed !== "all" && !port.allowed?.includes(vlan)) continue;
        for (const entry of reach(ctx.lab, ctx.device, name, port.mode === "trunk" && vlan !== (port.native || 1) ? vlan : null)) {
          const mac = macOf(entry.device, entry.item.port), key = `${vlan} ${mac}`;
          if (!seen.has(key)) { seen.add(key); rows.push([` ${vlan}`, mac, "DYNAMIC", `${name}`]); }
        }
      }
    }
    return ["          Mac Address Table", "-------------------------------------------", "", ...table(["Vlan", "Mac Address", "Type", "Ports"], rows, [6, 16, 9])];
  },
  bindings(ctx) {
    const rows = leasesOf(ctx.lab, ctx.device.id).map((lease) => [lease.ip, macOf(lease.device, Object.keys(lease.device.config.ports)[0]), `${lease.days} day${lease.days === 1 ? "" : "s"}`, `Automatic   (${lease.device.name})`]);
    return ["Bindings from all pools not associated with VRF:", ...table(["IP address", "Hardware address", "Lease", "Type"], rows, [16, 18, 10])];
  },
  pools(ctx) {
    const leases = leasesOf(ctx.lab, ctx.device.id);
    return ctx.device.config.dhcp.pools.flatMap((pool) => [`Pool ${pool.name} :`, ` Network          : ${pool.net ? cidr(pool.net, pool.prefix) : "not set"}`, ` Total addresses  : ${pool.net ? describeNetwork(pool.net, pool.prefix).hosts : 0}`, ` Leased addresses : ${leases.filter((lease) => lease.pool === pool.name).length}`]);
  },
  neighbors(ctx) {
    const rows = portsOf(ctx.device).filter(({ name }) => isPortLive(ctx.lab, ctx.device, name)).flatMap(({ name }) => { const far = otherEnd(linkAt(ctx.lab, ctx.device.id, name), ctx.device.id), other = deviceById(ctx.lab, far.device); return ["router", "switch"].includes(roleOf(other)) ? [[other.name, name, "150", roleOf(other) === "router" ? "R" : "S", far.port]] : []; });
    return ["Capability Codes: R - Router, S - Switch", "", ...table(["Device ID", "Local Intrfce", "Holdtme", "Capability", "Port ID"], rows, [17, 17, 10, 11])];
  },
};
const showing = (name) => (ctx) => ({ out: show[name](ctx) });

function routerPing(ctx, target) {
  const result = ping(ctx.lab, ctx.device.id, target);
  return { ping: result, out: ["Type escape sequence to abort.", `Sending 5, 100-byte ICMP Echos to ${target}, timeout is 2 seconds:`, result.ok ? "!!!!!" : ".....", `Success rate is ${result.ok ? "100 percent (5/5), round-trip min/avg/max = 1/1/2 ms" : "0 percent (0/5)"}`, ...why(result)] };
}
const why = (result) => [...(result.ok ? [] : [`» ${result.reason}`]), ...(result.there?.notes || []).map((note) => `» ${note}`)];
function traceLines(ctx, target, start) {
  const result = ping(ctx.lab, ctx.device.id, target), hops = result.there?.hops || [];
  const arrived = result.there?.ok ? [...hops.filter((hop) => hop.device !== result.there.at), { ip: target }] : hops;
  return { ping: result, out: [...start, "", ...arrived.map((hop, index) => `  ${index + 1}   1 ms   1 ms   1 ms   ${hop.ip}`), ...(result.ok ? [] : [`  ${arrived.length + 1}    *      *      *     Request timed out.`]), "", ...why(result)] };
}

/** Runs a command with the address of a name; the questions to the name server come first. */
function byName(run, failed) {
  return (ctx, name) => {
    if (/^[\d.]+$/.test(name)) return fail(`${roleOf(ctx.device) === "host" ? "" : "% "}“${name}” is not an IP address.`);
    const found = targetFor(ctx.lab, ctx.device.id, name);
    return found.ok ? { ...run(ctx, found.ip, name), names: found } : { names: found, ok: false, out: [failed(name), `» ${found.reason}`] };
  };
}

/* ------------------------------------------------------------------ the commands */
const BOTH = undefined, R = "router", SW = "switch";
const command = (modes, words, help, run, only = BOTH) => ({ modes, words: words.split(" "), help, run, only });
const saved = () => ({ out: ["Building configuration...", "[OK]", "» Your settings are saved with this tab all the time; this is only needed on a real one."] });
const quiet = () => ({});

const COMMANDS = [
  command(["user"], "enable", "Turn on all commands", () => goto({ mode: "priv" })),
  command(["priv"], "disable", "Back to the first level", () => goto({ mode: "user" })),
  command(["priv"], "configure terminal", "Change the settings", () => ({ session: { mode: "config" }, out: ["Enter configuration commands, one per line.  End with “end”."] })),
  command(EXEC, "exit", "Leave", () => goto({ mode: "user" })),
  command(EXEC, "ping {ip}", "See whether an address answers", routerPing, R),
  command(EXEC, "ping {word}", "The same, by name", byName((ctx, ip) => routerPing(ctx, ip), () => "% Unrecognized host or address, or protocol not running."), R),
  command(EXEC, "traceroute {ip}", "See the routers on the way", (ctx, ip) => traceLines(ctx, ip, ["Type escape sequence to abort.", `Tracing the route to ${ip}`]), R),
  command(["priv"], "show running-config", "All settings", (ctx) => ({ out: ["Building configuration...", "", ...configText(ctx.device).split("\n")] })),
  command(EXEC, "show ip interface brief", "Ports, addresses and whether they are up", showing("brief")),
  command(EXEC, "show ip route", "The routes in use", showing("route"), R),
  command(EXEC, "show ip dhcp binding", "Addresses handed out", showing("bindings"), R),
  command(EXEC, "show ip dhcp pool", "Address pools", showing("pools"), R),
  command(EXEC, "show vlan brief", "VLANs and their ports", showing("vlan"), SW),
  command(EXEC, "show vlan", "VLANs and their ports", showing("vlan"), SW),
  command(EXEC, "show interfaces trunk", "Ports that carry several VLANs", showing("trunk"), SW),
  command(EXEC, "show mac address-table", "Which machine is behind which port", showing("mac"), SW),
  command(EXEC, "show cdp neighbors", "Routers and switches next to this one", showing("neighbors")),
  command(["priv"], "clear ip dhcp binding *", "Take back all addresses", (ctx) => ({ lab: leasesOf(ctx.lab, ctx.device.id).reduce((lab, lease) => { const port = Object.keys(lease.device.config.ports).find((name) => lease.device.config.ports[name].lease?.ip === lease.ip); return patchPort(lab, lease.device.id, port, { lease: null }); }, ctx.lab) }), R),
  command(["priv"], "copy running-config startup-config", "Save", saved),
  command(["priv"], "write memory", "Save", saved),
  command(["priv"], "write", "Save", saved),

  command(CONFIG, "hostname {word}", "Name this machine", (ctx, name) => (!/^[a-z][a-z0-9-]{0,62}$/i.test(name) ? fail("% A name starts with a letter and has only letters, digits and hyphens.") : ctx.lab.devices.some((device) => device.id !== ctx.device.id && device.name.toLowerCase() === name.toLowerCase()) ? fail(`% Another machine is already called ${name}.`) : { lab: patchDevice(ctx.lab, ctx.device.id, { name }) })),
  command(CONFIG, "interface range {rest}", "Several ports at once", portRange),
  command(CONFIG, "interface {port}", "Set up a port", (ctx, port) => enterPorts(ctx, [readPort(ctx.device, port)])),
  command(CONFIG, "no interface {port}", "Remove a part of a port", (ctx, text) => { const port = readPort(ctx.device, text); return isSub(port) ? { lab: patchConfig(ctx.lab, ctx.device.id, (config) => ({ subs: Object.fromEntries(Object.entries(config.subs).filter(([name]) => name !== port)) })) } : fail("% A real port cannot be removed. Use “shutdown” to turn it off."); }, R),
  command(CONFIG, "ip route {ip} {mask} {word}", "Send a network to the next router", staticRoute, R),
  command(CONFIG, "ip route {ip} {mask} {word} {n}", "The same, with a distance (higher = spare)", (ctx, ip, mask, via, n) => (Number(n) < 1 || Number(n) > 255 ? fail("% A distance is 1 to 255.") : staticRoute(ctx, ip, mask, via, Number(n))), R),
  command(CONFIG, "no ip route {ip} {mask}", "Remove a route", noRoute, R),
  command(CONFIG, "no ip route {ip} {mask} {word}", "Remove one of several routes", noRoute, R),
  command(CONFIG, "ip dhcp pool {word}", "Hand out addresses", poolMode, R),
  command(CONFIG, "no ip dhcp pool {word}", "Remove a pool", (ctx, name) => setDhcp(ctx, (dhcp) => ({ pools: dhcp.pools.filter((pool) => pool.name !== name) })), R),
  command(CONFIG, "ip dhcp excluded-address {ip}", "Never hand this one out", exclude, R),
  command(CONFIG, "ip dhcp excluded-address {ip} {ip}", "Never hand these out, first to last", exclude, R),
  command(CONFIG, "no ip dhcp excluded-address {ip}", "Allow it again", (ctx, from) => setDhcp(ctx, (dhcp) => ({ excluded: dhcp.excluded.filter((range) => range[0] !== from) })), R),
  command(CONFIG, "no ip dhcp excluded-address {ip} {ip}", "Allow them again", (ctx, from, to) => setDhcp(ctx, (dhcp) => ({ excluded: dhcp.excluded.filter((range) => range[0] !== from || range[1] !== to) })), R),
  command(CONFIG, "ip routing", "Pass packets on (always on here)", quiet, R),
  command(CONFIG, "no ip domain-lookup", "Do not look up mistyped words", quiet),
  command(CONFIG, "vlan {word}", "Make a VLAN", (ctx, text) => vlanMode(ctx, parseVlans(text)), SW),
  command(CONFIG, "no vlan {word}", "Remove a VLAN", (ctx, text) => { const vlans = parseVlans(text); if (!vlans) return fail("% A VLAN number is 1 to 4094."); if (vlans.includes(1)) return fail("%Default VLAN 1 may not be deleted."); return { lab: patchConfig(ctx.lab, ctx.device.id, (config) => ({ vlans: Object.fromEntries(Object.entries(config.vlans).filter(([vlan]) => !vlans.includes(Number(vlan)))) })) }; }, SW),
  command(CONFIG, "exit", "Back", () => goto({ mode: "priv" })),

  command(IF, "ip address {ip} {mask}", "Give the port an address", ipAddress, R),
  command(IF, "no ip address", "Take the address away", (ctx) => setPorts(ctx, { ip: "" }), R),
  command(IF, "ip helper-address {ip}", "Pass DHCP questions on to this server", (ctx, helper) => setPorts(ctx, { helper }), R),
  command(IF, "no ip helper-address", "Stop passing them on", (ctx) => setPorts(ctx, { helper: "" }), R),
  command(IF, "encapsulation dot1Q {n}", "The VLAN of this part of the port", (ctx, n) => encapsulation(ctx, Number(n), false), R),
  command(IF, "encapsulation dot1Q {n} native", "The same, for frames without a tag", (ctx, n) => encapsulation(ctx, Number(n), true), R),
  command(IF, "switchport mode access", "For one machine, in one VLAN", (ctx) => setPorts(ctx, { mode: "access" }), SW),
  command(IF, "switchport mode trunk", "For a switch or router, with several VLANs", (ctx) => setPorts(ctx, { mode: "trunk" }), SW),
  command(IF, "switchport access vlan {n}", "The VLAN of the machine here", (ctx, n) => accessVlan(ctx, Number(n)), SW),
  command(IF, "no switchport access vlan", "Back to VLAN 1", (ctx) => setPorts(ctx, { vlan: 1 }), SW),
  command(IF, "switchport trunk encapsulation dot1q", "The kind of tag (the only one here)", quiet, SW),
  command(IF, "switchport trunk native vlan {n}", "The VLAN without a tag", (ctx, n) => (Number(n) < 1 || Number(n) > 4094 ? fail("% A VLAN number is 1 to 4094.") : setPorts(ctx, { native: Number(n) })), SW),
  command(IF, "switchport trunk allowed vlan add {word}", "Let these through as well", (ctx, text) => allowed(ctx, text, "add"), SW),
  command(IF, "switchport trunk allowed vlan remove {word}", "Stop letting these through", (ctx, text) => allowed(ctx, text, "remove"), SW),
  command(IF, "switchport trunk allowed vlan {word}", "Let only these VLANs through", (ctx, text) => allowed(ctx, text, "set"), SW),
  command(IF, "no switchport trunk allowed vlan", "Let all VLANs through", (ctx) => setPorts(ctx, { allowed: "all" }), SW),
  command(IF, "shutdown", "Turn the port off", (ctx) => power(ctx, false)),
  command(IF, "no shutdown", "Turn the port on", (ctx) => power(ctx, true)),
  command(IF, "description {rest}", "A note about this port", (ctx, note) => setPorts(ctx, { note: note.slice(0, 200) })),
  command(IF, "no description", "Remove the note", (ctx) => setPorts(ctx, { note: "" })),

  command(["vlan"], "name {word}", "Name this VLAN", (ctx, name) => ({ lab: patchConfig(ctx.lab, ctx.device.id, (config) => ({ vlans: { ...config.vlans, ...Object.fromEntries(ctx.session.vlans.map((vlan) => [vlan, name.slice(0, 32)])) } })) }), SW),
  command(["dhcp"], "network {ip} {mask}", "The network to hand out", poolNetwork, R),
  command(["dhcp"], "network {ip} {size}", "The network to hand out", poolNetwork, R),
  command(["dhcp"], "default-router {ip}", "The gateway to tell machines", poolGateway, R),
  command(["dhcp"], "dns-server {ip}", "The name server to tell machines", (ctx, dns) => setPool(ctx, { dns }), R),
  command(["dhcp"], "lease {n}", "For how many days", (ctx, n) => (Number(n) < 1 || Number(n) > 365 ? fail("% 1 to 365 days.") : setPool(ctx, { days: Number(n) })), R),
  command(PARTS, "exit", "Back", () => goto({ mode: "config" })),
  command(["config", ...PARTS], "end", "Back to the start", () => goto({ mode: "priv" })),

  command(["host"], "ipconfig", "This machine’s address", (ctx) => ({ out: hostAddress(ctx, false) })),
  command(["host"], "ipconfig /all", "The same with more details", (ctx) => ({ out: hostAddress(ctx, true) })),
  command(["host"], "ipconfig /renew", "Ask for an address again (DHCP)", renew),
  command(["host"], "ipconfig /release", "Give the address back", (ctx) => { const port = Object.keys(ctx.device.config.ports).find((name) => ctx.device.config.ports[name].mode === "dhcp"); return port ? { lab: patchPort(ctx.lab, ctx.device.id, port, { lease: null }), out: ["The address was given back."] } : fail("This machine has a fixed address."); }),
  command(["host"], "ipconfig {ip} {mask}", "Set a fixed address", hostSet),
  command(["host"], "ipconfig {ip} {mask} {ip}", "Set a fixed address and the gateway", hostSet),
  command(["host"], "ping {ip}", "See whether an address answers", hostPing),
  command(["host"], "ping {word}", "The same, by name", byName((ctx, ip, name) => hostPing(ctx, ip, name), (name) => `Ping request could not find host ${name}. Check the name and try again.`)),
  command(["host"], "tracert {ip}", "See the routers on the way", (ctx, ip) => traceLines(ctx, ip, [`Tracing route to ${ip} over a maximum of 30 hops:`])),
  command(["host"], "tracert {word}", "The same, by name", byName((ctx, ip, name) => traceLines(ctx, ip, [`Tracing route to ${name} [${ip}] over a maximum of 30 hops:`]), (name) => `Unable to resolve target system name ${name}.`)),
  command(["host"], "curl {word}", "Open a web page on a server", curl),
  command(["host"], "hostname", "This machine’s name", (ctx) => ({ out: [ctx.device.name] })),
  command(["host"], "help", "What you can type", (ctx) => ({ out: helpFor(ctx, "").out })),
];

COMMANDS.push(...serviceCommands({ command, fail, table, readPort, setPorts, longPort, CONFIG, IF, EXEC }));

const plugged = (ctx) => Object.keys(ctx.device.config.ports).find((name) => linkAt(ctx.lab, ctx.device.id, name)) || Object.keys(ctx.device.config.ports)[0];
function hostAddress(ctx, all) {
  return ["", ...Object.entries(ctx.device.config.ports).flatMap(([name, port]) => {
    const now = port.mode === "dhcp" ? port.lease || {} : port;
    const line = (label, value) => `   ${label.padEnd(36, " .")}: ${value}`;
    if (!isPortLive(ctx.lab, ctx.device, name)) return [`Ethernet adapter ${name}:`, "", line("Media State ", "Media disconnected"), ""];
    return [`Ethernet adapter ${name}:`, "", ...(all ? [line("Physical Address", macOf(ctx.device, name)), line("DHCP Enabled", port.mode === "dhcp" ? "Yes" : "No")] : []),
      line("IPv4 Address", now.ip || (port.mode === "dhcp" ? "none (no answer to DHCP)" : "none")), line("Subnet Mask ", now.ip ? maskOf(now.prefix) : ""), line("Default Gateway ", gatewayOf(ctx.device)),
      ...(all ? [line("DNS Servers ", (port.mode === "dhcp" ? now.dns : ctx.device.config.dns) || "")] : []), ""];
  })];
}
function renew(ctx) {
  const result = requestLease(ctx.lab, ctx.device.id);
  if (!result.ok) return { lab: result.lab, dhcp: result, out: result.messages.length ? ["No DHCP server answered.", `» ${result.reason}`] : [`» ${result.reason}`] };
  const device = deviceById(result.lab, ctx.device.id);
  return { lab: result.lab, dhcp: result, out: [`Discover → Offer → Request → Acknowledge${result.relay ? ` (passed on by ${result.relay})` : ""}`, ...hostAddress({ ...ctx, lab: result.lab, device }, false)] };
}
function hostSet(ctx, ip, mask, gateway) {
  const port = plugged(ctx);
  const next = setAddress(ctx.lab, ctx.device.id, port, ip, mask);
  if (next.error) return fail(`» ${next.error}`);
  const lab = patchConfig(patchPort(next.lab, ctx.device.id, port, { mode: "static" }), ctx.device.id, gateway ? { gateway } : {});
  return { lab, out: gateway && networkOf(gateway, parsePrefix(mask)) !== networkOf(ip, parsePrefix(mask)) ? [`» The gateway ${gateway} is not in this machine’s network, so it cannot be reached.`] : [] };
}
function hostPing(ctx, target, name) {
  const result = ping(ctx.lab, ctx.device.id, target);
  const answering = result.ok && result.there.at ? deviceById(ctx.lab, result.there.at) : null;
  const life = (answering && roleOf(answering) === "router" ? 255 : 128) - (result.back?.hops.length || 0);
  const router = !result.ok && result.failed === "there" && result.at !== ctx.device.id ? deviceById(ctx.lab, result.at) : null;
  const refused = router && roleOf(router) === "router" && /has no route/.test(result.reason) ? result.there.hops.at(-1)?.ip : "";
  const line = result.ok ? `Reply from ${target}: bytes=32 time<1ms TTL=${life}` : refused ? `Reply from ${refused}: Destination host unreachable.` : "Request timed out.";
  return { ping: result, out: ["", `Pinging ${name ? `${name} [${target}]` : target} with 32 bytes of data:`, ...Array(4).fill(line), "", `Packets: Sent = 4, Received = ${result.ok ? 4 : 0}, Lost = ${result.ok ? "0 (0% loss)" : "4 (100% loss)"}`, ...why(result)] };
}
function curl(ctx, address) {
  const [, scheme, name, given] = /^(https?:\/\/)?([^/:]+)(?::(\d+))?(?:\/.*)?$/i.exec(address) || [];
  if (!name) return fail("» Write an address such as http://192.168.1.80 or http://www.office.local.");
  const port = Number(given) || (/^https/i.test(scheme || "") ? 443 : 80), found = targetFor(ctx.lab, ctx.device.id, name), names = found.trips.length ? { names: found } : {};
  if (!found.ok) return { ...names, ok: false, out: [`curl: (6) Could not resolve host: ${name}`, `» ${found.reason}`] };
  const result = visit(ctx.lab, ctx.device.id, found.ip, port);
  if (result.ok) return { ping: result, ...names, out: ["HTTP/1.1 200 OK", "", `<h1>Hello from ${result.server}</h1>`] };
  return { ping: result, ...names, out: [result.failed === "service" ? `curl: (7) Failed to connect to ${name} port ${port}: Connection refused` : `curl: (28) Failed to connect to ${name} port ${port}`, `» ${result.reason}`] };
}

/* ------------------------------------------------------------------ reading a line */
const LATER = [[/^(no )?router (rip|eigrp|bgp)/i, 2], [/^(no )?ip (domain|ssh|default-gateway)/i, 2], [/^(no )?(enable (secret|password)|line|username|service|banner|crypto|ntp|logging|snmp-server|spanning-tree|channel-group|duplex|speed|cdp|vtp|ipv6|standby|interface (vlan|loopback|port-channel|serial|tunnel))\b/i, 2], [/^(show|sh) (version|arp|clock|startup|protocols|interfaces?$|spanning)/i, 2], [/^(reload|telnet|ssh|debug|terminal)\b/i, 1], [/^(arp|netstat|route|netsh|ssh|telnet)\b/i, 1]];

/** Words with their place in the line; "g 0/0" counts as one word. */
function wordsOf(line) {
  const words = [...line.matchAll(/\S+/g)].map((match) => ({ text: match[0], at: match.index }));
  return words.flatMap((word, index) => {
    if (index && /^\d+\/\d+(\.\d+)?$/.test(word.text) && /^(g|f)[a-z]*$/i.test(words[index - 1].text)) return [];
    const next = words[index + 1];
    return /^(g|f)[a-z]*$/i.test(word.text) && next && /^\d+\/\d+(\.\d+)?$/.test(next.text) ? [{ ...word, text: word.text + next.text }] : [word];
  });
}
const typeOf = (word) => (word?.[0] === "{" ? word.slice(1, -1) : "");
const available = (ctx, mode) => COMMANDS.filter((item) => item.modes.includes(mode) && (!item.only || item.only === roleOf(ctx.device)));

/** Narrows the commands down word by word. `{ found }`, `{ wrong: index }` or `{ unclear: word }`. */
function match(ctx, list, words) {
  let found = list;
  for (let index = 0; index < words.length; index += 1) {
    const text = words[index].text, low = text.toLowerCase();
    const fits = found.filter((item) => {
      if (typeOf(item.words.at(-1)) === "rest" && index >= item.words.length - 1) return true;
      const word = item.words[index];
      return word && (typeOf(word) ? TYPES[typeOf(word)].test(text, ctx.device) : word.toLowerCase().startsWith(low));
    });
    const literal = fits.filter((item) => item.words[index] && !typeOf(item.words[index]));
    const exact = literal.filter((item) => item.words[index].toLowerCase() === low);
    const next = exact.length ? exact : literal.length ? literal : fits;
    if (!next.length) return { wrong: index, found };
    if (!exact.length && new Set(literal.map((item) => item.words[index].toLowerCase())).size > 1) {
      // "sh" could be show or shutdown: the rest of the line may still tell which.
      const rest = words.slice(index + 1);
      const good = [...new Set(literal.map((item) => item.words[index]))].filter((word) => { const only = literal.filter((item) => item.words[index] === word); return rest.length && match(ctx, only.map((item) => ({ ...item, words: item.words.slice(index + 1) })), rest).found?.length && !("wrong" in match(ctx, only.map((item) => ({ ...item, words: item.words.slice(index + 1) })), rest)); });
      if (good.length !== 1) return { unclear: text, choices: [...new Set(literal.map((item) => item.words[index]))] };
      found = literal.filter((item) => item.words[index] === good[0]);
      continue;
    }
    found = next;
  }
  return { found };
}
/** In a part of the settings, a general settings command also works and leaves that part, as on a real one. */
function lookupLine(ctx, words) {
  const first = match(ctx, available(ctx, ctx.session.mode), words);
  if (!("wrong" in first) || !PARTS.includes(ctx.session.mode)) return first;
  const wider = match(ctx, available(ctx, "config"), words);
  return "wrong" in wider && wider.wrong <= first.wrong ? first : { ...wider, general: true };
}
const complete = (item, count) => item.words.length === count || (typeOf(item.words.at(-1)) === "rest" && count >= item.words.length);

function helpFor(ctx, before) {
  const partial = /\S$/.test(before), words = wordsOf(before);
  const last = partial ? words.pop() : null;
  const doing = words[0]?.text.toLowerCase() === "do" && ctx.session.mode !== "host";
  const list = doing ? available(ctx, "priv") : available(ctx, ctx.session.mode);
  const typed = doing ? words.slice(1) : words;
  const { found = [], wrong } = match(ctx, list, typed);
  if (wrong !== undefined) return { out: ["% Unrecognized command"] };
  const next = new Map();
  for (const item of found) {
    const word = item.words[typed.length];
    const label = word === undefined ? "<cr>" : typeOf(word) ? TYPES[typeOf(word)].name : word;
    if (last && (word === undefined || typeOf(word) || !word.toLowerCase().startsWith(last.text.toLowerCase()))) continue;
    const same = found.filter((other) => other.words[typed.length] === word).length > 1;
    if (!next.has(label)) next.set(label, word === undefined ? "Run it" : item.words.length > typed.length + 1 && same ? GROUPS[word] || "" : item.help);
  }
  const rows = [...next].sort(([a], [b]) => a.localeCompare(b));
  return { out: rows.length ? rows.map(([word, help]) => `  ${word.padEnd(20)} ${help}`.trimEnd()) : ["% Unrecognized command"] };
}
const GROUPS = { show: "Look at something", ip: "Addresses and routes", no: "Undo a setting", switchport: "What a switch port does", interface: "Set up a port", dhcp: "Handing out addresses", trunk: "Several VLANs on one cable", ipconfig: "This machine’s address", route: "Routes", vlan: "VLANs", allowed: "Which VLANs get through", "excluded-address": "Addresses to keep back", mode: "One VLAN or several", "running-config": "All settings", write: "Save", encapsulation: "The VLAN of a part of a port", configure: "Change the settings", nat: "Swapping private and public addresses", ospf: "Exchanging routes", router: "Exchange routes with other routers", "access-list": "Which packets get through", "access-group": "Use a list on this port", source: "What to swap", static: "Always the same address", list: "The machines to swap", pool: "Public addresses to use", clear: "Forget something", redistribute: "Pass other routes on", "default-information": "The way to everything else", "access-lists": "The access lists" };

/** What the Tab key makes of a line: the finished word, or the choices. */
export function completeLine(lab, deviceId, session, line) {
  const ctx = { lab, device: deviceById(lab, deviceId), session };
  if (!/\S$/.test(line)) return { line, choices: [] };
  const words = wordsOf(line), last = words.at(-1).text;
  const doing = words[0].text.toLowerCase() === "do" && words.length > 1;
  const pool = [...available(ctx, doing ? "priv" : session.mode), ...(PARTS.includes(session.mode) && !doing ? available(ctx, "config") : [])];
  const typed = words.slice(doing ? 1 : 0, -1);
  const { found = [], wrong } = match(ctx, pool, typed);
  if (wrong !== undefined) return { line, choices: [] };
  const choices = [...new Set(found.map((item) => item.words[typed.length]).filter((word) => word && !typeOf(word) && word.toLowerCase().startsWith(last.toLowerCase())))];
  return choices.length === 1 ? { line: `${line.slice(0, line.length - last.length)}${choices[0]} `, choices: [] } : { line, choices };
}

/**
 * Runs one line. `{ lab, session, out, ok, ping?, dhcp? }`; `ok` is false when the line was not understood or was refused.
 */
export function runLine(lab, deviceId, session, line) {
  const device = deviceById(lab, deviceId), ctx = { lab, device, session };
  const text = line.replace(/\s+$/, ""), clean = text.trim();
  const done = (result = {}) => { const out = result.out || []; return { lab: result.lab || lab, session: result.session || session, out, ok: result.ok ?? !(out[0]?.startsWith("%") && !result.lab && !result.session), ...(result.ping ? { ping: result.ping } : {}), ...(result.dhcp ? { dhcp: result.dhcp } : {}), ...(result.names ? { names: result.names } : {}) }; };
  if (!clean || clean.startsWith("!")) return done();
  if (text.endsWith("?")) return done({ ...helpFor(ctx, text.slice(0, -1)), ok: true });
  let words = wordsOf(text);
  const settings = ["config", ...PARTS].includes(session.mode);
  if (settings && words[0].text.toLowerCase() === "do" && words.length > 1) {
    const inner = runLine(lab, deviceId, { mode: "priv" }, words.slice(1).map((word) => word.text).join(" "));
    return { ...inner, session };
  }
  words = words.filter((word) => word.text);
  const result = lookupLine(ctx, words);
  const ready = result.found?.find((item) => complete(item, words.length));
  if (ready && !("wrong" in result)) {
    // An own word before a general one: "ip address dhcp" must not run as something else.
    const values = ready.words.flatMap((word, index) => (typeOf(word) === "rest" ? [text.slice(words[index].at)] : typeOf(word) ? [words[index].text] : []));
    const general = result.general ? { session: { mode: "config" } } : {};
    return done({ ...general, ...ready.run({ ...ctx, ...general }, ...values) });
  }
  if (LATER.some(([pattern]) => pattern.test(clean))) return done({ out: [`% “${clean.split(/\s+/).slice(0, 3).join(" ")}” is not supported here yet.`], ok: false });
  if (result.unclear) return done({ out: [`% Ambiguous command:  "${clean}"`, `» “${result.unclear}” could be ${result.choices.join(", ")}.`], ok: false });
  if (!("wrong" in result)) return done({ out: ["% Incomplete command.", ...helpFor(ctx, `${text} `).out.map((row) => `»${row}`)], ok: false });
  if (session.mode === "host") return done({ out: [`'${words[0].text}' ${result.wrong ? "was not understood." : "is not recognized as a command."} Type help.`, ...hintFor(words[result.wrong], result)], ok: false });
  return done({ out: [`${" ".repeat(promptOf(device, session).length + words[result.wrong].at)}^`, "% Invalid input detected at '^' marker.", ...(placeHint(ctx, words, result.wrong) || hintFor(words[result.wrong], result, ctx))], ok: false });
}
/** The line is right, but belongs in another part of the terminal. */
function placeHint(ctx, words, wrong) {
  const start = ctx.session.mode === "user" ? "Type “enable”, then “configure terminal” first." : ctx.session.mode === "priv" ? "Type “configure terminal” first." : "";
  const places = { priv: ctx.session.mode === "user" ? "Type “enable” first." : "Use “do” in front, or type “end” first.", config: start, if: `${start ? `${start} Then choose` : "Choose"} a port, such as “interface ${portsOf(ctx.device)[0].name.toLowerCase()}”.`, vlan: `${start ? `${start} Then type` : "Type"} “vlan 10” first.`, dhcp: `${start ? `${start} Then type` : "Type"} “ip dhcp pool” with a name.`, ospf: `${start ? `${start} Then type` : "Type"} “router ospf 1” first.`, acl: `${start ? `${start} Then type` : "Type"} “ip access-list extended” with a name.` };
  let near = null;
  for (const [mode, text] of Object.entries(places)) {
    if (mode === ctx.session.mode || !text) continue;
    const other = match(ctx, available(ctx, mode), words);
    if (!("wrong" in other) && !other.unclear) return [`» ${text}`];
    if (other.wrong > Math.max(wrong, 1) && (!near || other.wrong > near.wrong)) near = { wrong: other.wrong, text };
  }
  return near ? [`» ${near.text}`] : null;
}
/** What was expected instead. */
function hintFor(word, { found = [], wrong }, ctx) {
  const expected = [...new Set(found.map((item) => item.words[wrong]).filter(Boolean))];
  const types = expected.map(typeOf).filter(Boolean);
  if (types.includes("mask")) return [`» “${word.text}” is not a mask. Use one such as 255.255.255.0.`];
  if (types.includes("ip")) return [`» “${word.text}” is not an IP address.`];
  if (types.includes("port")) return [`» There is no such port. This one has ${portsOf(ctx.device).map((port) => port.name).join(", ")}.`];
  if (wrong > 0 && expected.length) return [`» After that comes ${expected.slice(0, 6).map((item) => (typeOf(item) ? TYPES[typeOf(item)].name : item)).join(", ")}.`];
  return ctx ? ["» Type ? to see what you can write here."] : [];
}

/** Runs a whole pasted configuration: `{ lab, applied, problems: [{ number, line, why }] }`. */
export function runConfig(lab, deviceId, text) {
  let next = lab, session = { mode: "config" }, applied = 0;
  const problems = [];
  String(text).split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim().replace(/^\S+(\(config[^)]*\))?#\s*/, "");
    if (!line || /^(!|building configuration|current configuration|version \d|end$|en(able)?$|conf(igure)? t(erminal)?$|exit$)/i.test(line)) { if (/^exit$/i.test(line) && session.mode !== "config") session = { mode: "config" }; return; }
    const result = runLine(next, deviceId, session, line);
    if (result.ok) { next = result.lab; session = result.session.mode === "priv" || result.session.mode === "user" ? { mode: "config" } : result.session; applied += 1; } else problems.push({ number: index + 1, line, why: result.out.filter((item) => !/^\s*\^$/.test(item)).join(" ").replace(/» /g, "") });
  });
  return { lab: next, applied, problems };
}
