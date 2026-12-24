// Terminal commands for access lists, NAT, OSPF and names. `tools`: what networkCli.js shares with its own commands.
import { cidr, formatIp, isPrivate, maskOf, networkOf, parseIp, parsePrefix } from "./ipv4.js";
import { patchConfig, roleOf } from "./networkModel.js";
import { interfacesOf } from "./networkLinks.js";
import { natOf, outsideIp, portsToInternet } from "./networkNat.js";
import { cleanName, dnsOf, isName, lookUp, namesOf } from "./networkNames.js";
import { areaOf, costOf, ospfNeighbours, routerIdOf } from "./networkOspf.js";
import { addRule, isListNumber, kindOfNumber, linesOf, listOf, placeOf, readRule, ruleText } from "./networkRules.js";
import { routesOf, send } from "./networkSim.js";

export function serviceCommands({ command, fail, table, readPort, setPorts, longPort, CONFIG, IF, EXEC }) {
  const R = "router", quiet = () => ({}), ACL = ["acl"], OSPF = ["ospf"];
  const patch = (ctx, change) => ({ lab: patchConfig(ctx.lab, ctx.device.id, change) });

  /* ---- access lists ---- */
  const addLine = (ctx, name, kind, text, seq) => {
    const { rule, error } = readRule(text, kind);
    if (error) return fail("% Invalid input", `» ${error}`);
    return patch(ctx, (config) => ({ acls: addRule(config.acls, name, kind, rule, seq) }));
  };
  const numbered = (ctx, name, text) => { const kind = kindOfNumber(name); return kind ? addLine(ctx, name, kind, text) : fail("% Use 1–99 for a standard list, or 100–199 for an extended one."); };
  const enterList = (kind) => (ctx, name) => {
    const list = listOf(ctx.device, name);
    if (list && list.kind !== kind) return fail(`% ${name} is ${list.kind === "standard" ? "a standard" : "an extended"} list.`);
    if (isListNumber(name) && kindOfNumber(name) !== kind) return fail(`% The number ${name} is not one for ${kind} lists.`);
    return { ...(list ? {} : patch(ctx, (config) => ({ acls: [...(config.acls || []), { name, kind, rules: [] }] }))), session: { mode: "acl", list: name, kind } };
  };
  const dropList = (ctx, name) => (listOf(ctx.device, name) ? patch(ctx, (config) => ({ acls: config.acls.filter((list) => list.name !== name) })) : fail(`% There is no list ${name}.`));
  const inList = (word) => (ctx, text, seq) => addLine(ctx, ctx.session.list, ctx.session.kind, `${word} ${text}`, seq);
  const dropLine = (test) => (ctx, value) => {
    const list = listOf(ctx.device, ctx.session.list), keep = (list?.rules || []).filter((rule) => !test(rule, value, ctx));
    return !list || keep.length === list.rules.length ? fail("% There is no such line.") : patch(ctx, (config) => ({ acls: config.acls.map((item) => (item === list ? { ...list, rules: keep } : item)) }));
  };
  const sameLine = (word) => dropLine((rule, text, ctx) => { const read = readRule(`${word} ${text}`, ctx.session.kind); return read.rule && ruleText(read.rule) === ruleText(rule); });
  const useList = (key) => (ctx, name) => ({ ...setPorts(ctx, { [key]: name }), out: listOf(ctx.device, name) ? [] : [`» There is no list ${name} yet. Until then everything gets through.`] });
  const showLists = (ctx, only) => {
    const lists = (ctx.device.config.acls || []).filter((list) => !only || list.name === only);
    return { out: lists.length ? lists.flatMap((list) => [`${list.kind === "standard" ? "Standard" : "Extended"} IP access list ${list.name}`, ...list.rules.map((rule) => `    ${rule.seq} ${ruleText(rule)}`), ...(linesOf(list).length ? ["» Everything else is blocked."] : ["» Empty: it lets everything through."])]) : ["» There are no access lists."] };
  };

  /* ---- NAT ---- */
  const setNat = (ctx, change) => patch(ctx, () => { const nat = natOf(ctx.device); return { nat: { ...nat, ...change(nat) } }; });
  const natRule = (ctx, acl, where, overload) => ({ ...setNat(ctx, (nat) => ({ rules: [...nat.rules.filter((rule) => rule.acl !== acl), { acl, ...where, overload }] })), out: listOf(ctx.device, acl) ? [] : [`» There is no list ${acl} yet. It has to name the inside addresses, such as: access-list ${isListNumber(acl) ? acl : 1} permit 192.168.1.0 0.0.0.255`] });
  const pool = (ctx, name, from, to, mask) => {
    const prefix = parsePrefix(mask);
    if (prefix === null) return fail("% That is not a mask.");
    if (parseIp(from) > parseIp(to)) return fail("% The first address is higher than the last.");
    if (networkOf(from, prefix) !== networkOf(to, prefix)) return fail(`% ${from} and ${to} are not in one network with this mask.`);
    return { ...setNat(ctx, (nat) => ({ pools: [...nat.pools.filter((item) => item.name !== name), { name, from, to, prefix }] })), out: isPrivate(from) ? [`» ${from} is a private address; the Internet does not carry it.`] : [] };
  };
  const addStatic = (ctx, entry) => setNat(ctx, (nat) => ({ statics: [...nat.statics.filter((item) => !(item.outside === entry.outside && item.proto === entry.proto && item.outsidePort === entry.outsidePort)), entry] }));
  const dropStatic = (test) => { const drop = (ctx, ...values) => { const { statics } = natOf(ctx.device), keep = statics.filter((entry) => !test(entry, ...values)); return keep.length === statics.length ? fail("% There is no such line.") : setNat(ctx, () => ({ statics: keep })); }; return drop; };
  const forward = (proto) => (ctx, inside, insidePort, outside, outsidePort) => addStatic(ctx, { inside, outside: readPort(ctx.device, outside) || outside, proto, insidePort: Number(insidePort), outsidePort: Number(outsidePort) });
  const dropForward = (proto) => dropStatic((entry, inside, insidePort) => entry.proto === proto && entry.inside === inside && entry.insidePort === Number(insidePort));
  const translations = (ctx) => {
    const rows = [], swaps = [], nat = natOf(ctx.device);
    for (const entry of nat.statics) { const outside = outsideIp(ctx.device, entry); rows.push([entry.proto || "---", entry.proto ? `${outside}:${entry.outsidePort}` : outside, entry.proto ? `${entry.inside}:${entry.insidePort}` : entry.inside, "---"]); }
    if (portsToInternet(ctx.lab, ctx.device).length || nat.rules.length) for (const host of ctx.lab.devices) if (roleOf(host) === "host" && interfacesOf(host).some((item) => item.ip)) send(ctx.lab, host.id, "8.8.8.8", { table: swaps });
    for (const swap of swaps.filter((entry) => entry.device === ctx.device.id)) rows.push([swap.proto, swap.global, swap.local, swap.peer]);
    return { out: rows.length ? [...table(["Pro", "Inside global", "Inside local", "Outside global"], rows, [4, 22, 22]), ...(swaps.length ? ["» As if every machine had just pinged 8.8.8.8."] : [])] : ["» Nothing is swapped. Mark the ports with “ip nat inside” and “ip nat outside”, and add an “ip nat inside source” line."] };
  };

  /* ---- OSPF ---- */
  const setOspf = (ctx, change) => patch(ctx, ({ ospf }) => ({ ospf: { ...ospf, ...change(ospf) } }));
  const enterOspf = (ctx, text) => {
    const id = Number(text), { ospf } = ctx.device.config;
    if (id < 1 || id > 65535) return fail("% The number is 1 to 65535.");
    if (ospf && ospf.id !== id) return fail(`% ${ctx.device.name} already runs OSPF ${ospf.id}. One is enough here.`);
    return { ...(ospf ? {} : patch(ctx, () => ({ ospf: { id, routerId: "", networks: [], passive: [], defaultRoute: false, redistribute: false } }))), session: { mode: "ospf" } };
  };
  const readLine = (ip, wild) => { const prefix = parsePrefix(wild); return prefix && prefix < 32 ? { error: `${wild} is a mask. Here comes a wildcard, the other way round: ${formatIp(2 ** 32 - 1 - parseIp(wild))}.` } : (() => { const place = placeOf(ip, wild); return { net: place.ip, wild }; })(); };
  const network = (ctx, ip, wild, area) => {
    const line = readLine(ip, wild);
    if (line.error) return fail("% Invalid input", `» ${line.error}`);
    const next = setOspf(ctx, (ospf) => ({ networks: [...ospf.networks.filter((item) => item.net !== line.net || item.wild !== line.wild), { ...line, area: Number(area) }] }));
    const device = next.lab.devices.find((item) => item.id === ctx.device.id);
    return { ...next, out: interfacesOf(device).some((item) => areaOf(device, item) === Number(area)) ? [] : ["» Saved, but no port of this router has an address in it."] };
  };
  const noNetwork = (ctx, ip, wild) => { const line = readLine(ip, wild), { networks } = ctx.device.config.ospf, keep = networks.filter((item) => item.net !== line.net || item.wild !== line.wild); return keep.length === networks.length ? fail("% There is no such line.") : setOspf(ctx, () => ({ networks: keep })); };
  const needsDefault = (ctx) => (ctx.device.config.routes.some((route) => route.prefix === 0) ? [] : [`» ${ctx.device.name} has no route for everything else itself, so there is nothing to tell yet.`]);
  const ospfOn = (ctx, item) => item.ip && areaOf(ctx.device, item) !== null;
  const noOspf = (ctx) => (ctx.device.config.ospf ? null : { out: ["» OSPF is not on. Type “router ospf 1” in the settings."] });

  /* ---- names ---- */
  const addHost = (ctx, name, ip) => (isName(name) ? patch(ctx, (config) => ({ hosts: [...(config.hosts || []).filter((entry) => cleanName(entry.name) !== cleanName(name)), { name: cleanName(name), ip }] })) : fail(`% “${name}” is not a name.`));

  return [
    command(CONFIG, "access-list {n} {rest}", "A line of a numbered list: access-list 1 permit 10.0.0.0 0.0.0.255", numbered, R),
    command(CONFIG, "no access-list {n}", "Remove a list", dropList, R),
    command(CONFIG, "ip access-list standard {word}", "A list that looks at where packets come from", enterList("standard"), R),
    command(CONFIG, "ip access-list extended {word}", "A list that also looks at where they go and what they are", enterList("extended"), R),
    command(CONFIG, "no ip access-list standard {word}", "Remove a list", dropList, R),
    command(CONFIG, "no ip access-list extended {word}", "Remove a list", dropList, R),
    command(ACL, "permit {rest}", "Let through, such as: tcp any host 10.0.0.5 eq 80", inList("permit"), R),
    command(ACL, "deny {rest}", "Block, such as: ip 10.0.0.0 0.0.0.255 any", inList("deny"), R),
    command(ACL, "remark {rest}", "A note", inList("remark"), R),
    command(ACL, "{n} {rest}", "A line at this place in the list", (ctx, seq, text) => addLine(ctx, ctx.session.list, ctx.session.kind, text, Number(seq)), R),
    command(ACL, "no {n}", "Remove the line with this number", dropLine((rule, seq) => rule.seq === Number(seq)), R),
    command(ACL, "no permit {rest}", "Remove this line", sameLine("permit"), R),
    command(ACL, "no deny {rest}", "Remove this line", sameLine("deny"), R),
    command(IF, "ip access-group {word} in", "Check packets that come in here", useList("aclIn"), R),
    command(IF, "ip access-group {word} out", "Check packets that go out here", useList("aclOut"), R),
    command(IF, "no ip access-group {word} in", "Stop checking", (ctx) => setPorts(ctx, { aclIn: "" }), R),
    command(IF, "no ip access-group {word} out", "Stop checking", (ctx) => setPorts(ctx, { aclOut: "" }), R),
    command(EXEC, "show access-lists", "The access lists", (ctx) => showLists(ctx), R),
    command(EXEC, "show access-lists {word}", "One access list", showLists, R),
    command(EXEC, "show ip access-lists", "The access lists", (ctx) => showLists(ctx), R),
    command(EXEC, "show ip access-lists {word}", "One access list", showLists, R),

    command(IF, "ip nat inside", "This port leads to the machines inside", (ctx) => setPorts(ctx, { nat: "inside" }), R),
    command(IF, "ip nat outside", "This port leads to the Internet", (ctx) => setPorts(ctx, { nat: "outside" }), R),
    command(IF, "no ip nat inside", "Take the mark away", (ctx) => setPorts(ctx, { nat: "" }), R),
    command(IF, "no ip nat outside", "Take the mark away", (ctx) => setPorts(ctx, { nat: "" }), R),
    command(CONFIG, "ip nat inside source list {word} interface {port} overload", "Everyone shares the address of a port", (ctx, acl, port) => natRule(ctx, acl, { port: readPort(ctx.device, port) }, true), R),
    command(CONFIG, "ip nat inside source list {word} pool {word}", "Each machine gets an address from a pool", (ctx, acl, name) => natRule(ctx, acl, { pool: name }, false), R),
    command(CONFIG, "ip nat inside source list {word} pool {word} overload", "They share the addresses of a pool", (ctx, acl, name) => natRule(ctx, acl, { pool: name }, true), R),
    ...["interface {port} overload", "interface {port}", "pool {word}", "pool {word} overload", ""].map((tail) => command(CONFIG, `no ip nat inside source list {word}${tail ? ` ${tail}` : ""}`, "Stop swapping these", (ctx, acl) => (natOf(ctx.device).rules.some((rule) => rule.acl === acl) ? setNat(ctx, (nat) => ({ rules: nat.rules.filter((rule) => rule.acl !== acl) })) : fail("% There is no such line.")), R)),
    command(CONFIG, "ip nat pool {word} {ip} {ip} netmask {mask}", "Public addresses to use, first to last", pool, R),
    command(CONFIG, "ip nat pool {word} {ip} {ip} prefix-length {n}", "The same", pool, R),
    command(CONFIG, "no ip nat pool {word}", "Remove a pool", (ctx, name) => setNat(ctx, (nat) => ({ pools: nat.pools.filter((item) => item.name !== name) })), R),
    command(CONFIG, "ip nat inside source static {ip} {ip}", "One machine always gets this public address", (ctx, inside, outside) => addStatic(ctx, { inside, outside }), R),
    command(CONFIG, "no ip nat inside source static {ip} {ip}", "Remove it", dropStatic((entry, inside, outside) => !entry.proto && entry.inside === inside && entry.outside === outside), R),
    ...["tcp", "udp"].flatMap((proto) => [
      command(CONFIG, `ip nat inside source static ${proto} {ip} {n} {ip} {n}`, "Let the outside reach one port of a machine", forward(proto), R),
      command(CONFIG, `ip nat inside source static ${proto} {ip} {n} interface {port} {n}`, "The same, at the address of a port", forward(proto), R),
      command(CONFIG, `no ip nat inside source static ${proto} {ip} {n} {ip} {n}`, "Remove it", dropForward(proto), R),
      command(CONFIG, `no ip nat inside source static ${proto} {ip} {n} interface {port} {n}`, "Remove it", dropForward(proto), R),
    ]),
    command(EXEC, "show ip nat translations", "Which address became which", translations, R),
    command(["priv"], "clear ip nat translation *", "Forget them (nothing is remembered here)", quiet, R),

    command(CONFIG, "router ospf {n}", "Exchange routes with other routers", enterOspf, R),
    command(CONFIG, "no router ospf {n}", "Turn OSPF off", (ctx) => patch(ctx, () => ({ ospf: null })), R),
    command(OSPF, "network {ip} {ip} area {n}", "Ports to include: network 10.0.0.0 0.0.0.255 area 0", network, R),
    command(OSPF, "no network {ip} {ip} area {n}", "Leave them out", noNetwork, R),
    command(OSPF, "router-id {ip}", "The name of this router in OSPF", (ctx, routerId) => setOspf(ctx, () => ({ routerId })), R),
    command(OSPF, "no router-id", "Choose it by itself", (ctx) => setOspf(ctx, () => ({ routerId: "" })), R),
    command(OSPF, "passive-interface {port}", "Announce its network, but look for no routers there", (ctx, port) => setOspf(ctx, (ospf) => ({ passive: [...new Set([...ospf.passive, readPort(ctx.device, port)])] })), R),
    command(OSPF, "no passive-interface {port}", "Look for routers there again", (ctx, port) => setOspf(ctx, (ospf) => ({ passive: ospf.passive.filter((name) => name !== readPort(ctx.device, port)) })), R),
    command(OSPF, "default-information originate", "Tell the others the way to everything else", (ctx) => ({ ...setOspf(ctx, () => ({ defaultRoute: true })), out: needsDefault(ctx) }), R),
    command(OSPF, "default-information originate always", "The same, even without having one", (ctx) => setOspf(ctx, () => ({ defaultRoute: "always" })), R),
    command(OSPF, "no default-information originate", "Stop telling it", (ctx) => setOspf(ctx, () => ({ defaultRoute: false })), R),
    command(OSPF, "redistribute static", "Also tell the typed-in routes", (ctx) => setOspf(ctx, () => ({ redistribute: true })), R),
    command(OSPF, "redistribute static subnets", "Also tell the typed-in routes", (ctx) => setOspf(ctx, () => ({ redistribute: true })), R),
    command(OSPF, "no redistribute static", "Stop telling them", (ctx) => setOspf(ctx, () => ({ redistribute: false })), R),
    command(IF, "ip ospf cost {n}", "What this way costs; the cheapest is used", (ctx, n) => (Number(n) < 1 || Number(n) > 65535 ? fail("% 1 to 65535.") : setPorts(ctx, { cost: Number(n) })), R),
    command(IF, "no ip ospf cost", "Back to 1", (ctx) => setPorts(ctx, { cost: 0 }), R),
    command(EXEC, "show ip ospf neighbor", "Routers that exchange routes with this one", (ctx) => noOspf(ctx) || (() => { const rows = ospfNeighbours(ctx.lab, ctx.device).map((item) => [item.id, "1", "FULL/  -", "00:00:36", item.via, longPort(item.port)]); return { out: rows.length ? table(["Neighbor ID", "Pri", "State", "Dead Time", "Address", "Interface"], rows, [15, 4, 9, 10, 14]).concat(`» ${[...new Set(ospfNeighbours(ctx.lab, ctx.device).map((item) => `${item.id} is ${item.name}`))].join(", ")}.`) : ["» No other router answers with OSPF yet."] }; })(), R),
    command(EXEC, "show ip ospf interface brief", "The ports OSPF uses", (ctx) => noOspf(ctx) || { out: table(["Interface", "PID", "Area", "IP Address/Mask", "Cost"], interfacesOf(ctx.device).filter((item) => ospfOn(ctx, item)).map((item) => [item.name, ctx.device.config.ospf.id, areaOf(ctx.device, item), cidr(item.ip, item.prefix), costOf(ctx.device, item)]), [12, 5, 6, 19]) }, R),
    command(EXEC, "show ip ospf", "How OSPF is set up", (ctx) => noOspf(ctx) || { out: [` Routing Process "ospf ${ctx.device.config.ospf.id}" with ID ${routerIdOf(ctx.device) || "none (no address yet)"}`, ...[...new Set(interfacesOf(ctx.device).filter((item) => ospfOn(ctx, item)).map((item) => areaOf(ctx.device, item)))].map((area) => `    Area ${area}`), ` ${routesOf(ctx.lab, ctx.device).filter((route) => route.type === "O").length} routes learned from others`] }, R),

    command(CONFIG, "ip host {word} {ip}", "A name for an address", addHost, R),
    command(CONFIG, "no ip host {word}", "Forget a name", (ctx, name) => patch(ctx, (config) => ({ hosts: (config.hosts || []).filter((entry) => cleanName(entry.name) !== cleanName(name)) })), R),
    command(CONFIG, "ip name-server {ip}", "Who to ask for names", (ctx, nameServer) => patch(ctx, () => ({ nameServer })), R),
    command(CONFIG, "no ip name-server {ip}", "Stop asking", (ctx) => patch(ctx, () => ({ nameServer: "" })), R),
    command(CONFIG, "ip dns server", "Answer questions about names", (ctx) => patch(ctx, () => ({ dnsServer: true })), R),
    command(CONFIG, "no ip dns server", "Stop answering", (ctx) => patch(ctx, () => ({ dnsServer: false })), R),
    command(CONFIG, "ip domain-lookup", "Look up names (always on here)", quiet, R),
    command(EXEC, "show hosts", "The names it knows", (ctx) => { const names = namesOf(ctx.device); return { out: [...(dnsOf(ctx.device) ? [`Name server is ${dnsOf(ctx.device)}`] : []), ...(names.length ? table(["Host", "Address"], names.map((entry) => [entry.name, entry.ip]), [28]) : ["» No names here."])] }; }, R),
    command(["host"], "nslookup {word}", "Which address a name has", (ctx, text) => {
      const found = lookUp(ctx.lab, ctx.device.id, text), dns = dnsOf(ctx.device);
      const head = [`Server:  ${found.trips[0]?.ok ? found.server || "Unknown" : "Unknown"}`, `Address:  ${dns || "none"}`, ""];
      return { names: found, out: found.ok ? [...head, `Name:    ${found.name}`, `Address:  ${found.ip}`] : [...head, `*** ${found.name || text}: no address found`, `» ${found.reason}`] };
    }),
  ];
}

/** The settings of these services as text, for the configuration of a router. `[before, after]`: around its ports. */
export function serviceText(config) {
  const nat = { statics: [], pools: [], rules: [], ...config.nat }, long = (name) => (/^\d+\./.test(name) ? name : `interface ${name.replace(/^Gi/, "GigabitEthernet")}`);
  const { ospf } = config, before = [], after = [];
  const names = [...(config.hosts || []).map((entry) => `ip host ${entry.name} ${entry.ip}`), ...(config.nameServer ? [`ip name-server ${config.nameServer}`] : []), ...(config.dnsServer ? ["ip dns server"] : [])];
  if (names.length) before.push(names);
  if (ospf) after.push([`router ospf ${ospf.id}`, ...(ospf.routerId ? [` router-id ${ospf.routerId}`] : []), ...(ospf.redistribute ? [" redistribute static subnets"] : []), ...ospf.passive.map((name) => ` passive-interface ${name.replace(/^Gi/, "GigabitEthernet")}`), ...ospf.networks.map((line) => ` network ${line.net} ${line.wild} area ${line.area}`), ...(ospf.defaultRoute ? [` default-information originate${ospf.defaultRoute === "always" ? " always" : ""}`] : [])]);
  const lines = [...nat.pools.map((pool) => `ip nat pool ${pool.name} ${pool.from} ${pool.to} netmask ${maskOf(pool.prefix)}`),
    ...nat.rules.map((rule) => `ip nat inside source list ${rule.acl} ${rule.port ? long(rule.port) : `pool ${rule.pool}`}${rule.overload ? " overload" : ""}`),
    ...nat.statics.map((entry) => `ip nat inside source static ${entry.proto ? `${entry.proto} ${entry.inside} ${entry.insidePort} ${long(entry.outside)} ${entry.outsidePort}` : `${entry.inside} ${entry.outside}`}`)];
  if (lines.length) after.push(lines);
  for (const list of config.acls || []) after.push(isListNumber(list.name) ? list.rules.map((rule) => `access-list ${list.name} ${ruleText(rule)}`) : [`ip access-list ${list.kind} ${list.name}`, ...list.rules.map((rule) => ` ${ruleText(rule)}`)]);
  return [before, after.filter((block) => block.length)];
}
/** …and of one port. */
export const portServiceText = (port) => [...(port.aclIn ? [` ip access-group ${port.aclIn} in`] : []), ...(port.aclOut ? [` ip access-group ${port.aclOut} out`] : []), ...(port.nat ? [` ip nat ${port.nat}`] : []), ...(port.cost ? [` ip ospf cost ${port.cost}`] : [])];
