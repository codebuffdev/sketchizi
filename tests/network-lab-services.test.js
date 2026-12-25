import assert from "node:assert/strict";
import test from "node:test";
import { applyPlan, planTargets } from "../src/features/network-lab/applyPlan.js";
import { autoSetup } from "../src/features/network-lab/networkAutoSetup.js";
import { runConfig, runLine } from "../src/features/network-lab/networkCli.js";
import { configText } from "../src/features/network-lab/networkConfigText.js";
import { EXAMPLES } from "../src/features/network-lab/networkExamples.js";
import { applyFix } from "../src/features/network-lab/networkFixes.js";
import { addDevice, connect, createLab, defaultConfig, patchConfig, pasteDevices, patchPort, readLab } from "../src/features/network-lab/networkModel.js";
import { lookUp } from "../src/features/network-lab/networkNames.js";
import { addRuleSmart, hiddenLines, readRule } from "../src/features/network-lab/networkRules.js";
import { findProblems, mainAddress, ping, requestLease, routesOf, visit } from "../src/features/network-lab/networkSim.js";
import { contentsAt, leaseRecord, recordsOf, totalsOf } from "../src/features/network-lab/networkPackets.js";
import { allConfigs, pictureSvg } from "../src/features/network-lab/networkPicture.js";
import { labTour } from "../src/features/network-lab/networkTour.js";

const example = (id) => EXAMPLES.find((item) => item.id === id).make();
const named = (lab, name) => lab.devices.find((device) => device.name === name);
const go = (lab, from, to) => ping(lab, named(lab, from).id, /^\d/.test(to) ? to : mainAddress(named(lab, to)));
const set = (lab, name, text) => { const done = runConfig(lab, named(lab, name).id, text); assert.deepEqual(done.problems, []); return done.lab; };
const show = (lab, name, line) => runLine(lab, named(lab, name).id, { mode: "priv" }, line).out.join("\n");
const everyone = (lab) => { const hosts = lab.devices.filter((device) => ["pc", "server"].includes(device.kind)); return hosts.flatMap((from) => hosts.map((to) => [from, to, ping(lab, from.id, mainAddress(to))])); };

test("every example works, can be saved and read again, and survives as text", () => {
  for (const { id, make } of EXAMPLES) {
    const lab = make();
    assert.deepEqual(readLab(JSON.parse(JSON.stringify(lab))), lab, id);
    if (id !== "broken") { assert.deepEqual(findProblems(lab), [], id); for (const [from, to, result] of everyone(lab)) if (id !== "guests" || !from.name.startsWith("Guest")) assert.ok(result.ok, `${id}: ${from.name} → ${to.name}: ${result.reason}`); }
    for (const device of id === "broken" ? [] : lab.devices.filter((item) => ["router", "switch"].includes(item.kind))) {
      const empty = { ...lab, devices: lab.devices.map((item) => (item.id === device.id ? { ...item, config: defaultConfig(item.kind) } : item)) };
      const text = configText(device), back = runConfig(empty, device.id, configText(device, { paste: true }));
      assert.deepEqual(back.problems, [], `${id} ${device.name}`);
      assert.equal(configText(named(back.lab, device.name)), text, `${id} ${device.name}`);
    }
  }
});

test("the broken example is repaired by its own suggestions", () => {
  let lab = example("broken");
  assert.equal(go(lab, "Sales-PC", "8.8.8.8").ok, false);
  lab = patchPort(lab, named(lab, "SW1").id, "Fa0/3", { vlan: 20 });
  for (let round = 0; round < 9; round += 1) { const problem = findProblems(lab).find((item) => item.fix); if (!problem) break; lab = applyFix(lab, problem.fix); }
  assert.deepEqual(findProblems(lab), []);
  assert.ok(everyone(lab).every(([, , result]) => result.ok));
});

test("access lists: the first line that fits decides, and the rest is blocked", () => {
  let lab = example("guests");
  const guest = named(lab, "Guest-1").id;
  assert.equal(visit(lab, guest, "192.168.80.80").ok, true);
  assert.match(go(lab, "Guest-1", "Web-Server").reason, /R1 blocks this: “deny ip any 192\.168\.0\.0 0\.0\.255\.255” \(list GUESTS at Gi0\/1, coming in\)/);
  assert.equal(go(lab, "Guest-1", "Guest-2").ok, true, "same network: no router asked");
  assert.equal(go(lab, "Staff-1", "Guest-1").ok, true, "answers may come back");
  lab = set(lab, "R1", "ip access-list extended GUESTS\nno permit ip any any\nno deny ip any 192.168.0.0 0.0.255.255");
  assert.match(go(lab, "Guest-1", "Web-Server").reason, /no line of list GUESTS|ends? with|allows/i);
  // In the other direction, with a standard list.
  lab = set(example("guests"), "R1", "access-list 5 deny 192.168.50.0 0.0.0.255\naccess-list 5 permit any\ninterface gi0/1\nno ip access-group GUESTS in\ninterface gi0/2\nip access-group 5 out");
  assert.equal(visit(lab, named(lab, "Guest-1").id, "192.168.80.80").ok, false);
  assert.equal(go(lab, "Guest-1", "Staff-1").ok, true);
});

test("access lists: answers with “established”, hidden lines and lines above a last “permit any”", () => {
  const lab = set(example("guests"), "R1", "no ip access-list extended GUESTS\nip access-list extended GUESTS\npermit tcp any any established");
  assert.equal(visit(lab, named(lab, "Guest-1").id, "192.168.80.80").ok, false);
  const rule = (text) => readRule(text, "extended").rule;
  assert.equal(hiddenLines({ kind: "extended", rules: [{ ...rule("permit ip any any"), seq: 10 }, { ...rule("deny icmp any any"), seq: 20 }] }).length, 1);
  const acls = addRuleSmart([{ name: "X", kind: "extended", rules: [{ ...rule("permit ip any any"), seq: 10 }] }], "X", rule("deny icmp any any"));
  assert.deepEqual(acls[0].rules.map((item) => item.action), ["deny", "permit"]);
  const [guests] = addRuleSmart(example("guests").devices.find((item) => item.name === "R1").config.acls, "GUESTS", rule("permit icmp any host 192.168.80.80"));
  assert.deepEqual(guests.rules.slice(3).map((item) => `${item.action} ${item.proto}`), ["permit icmp", "deny ip", "permit ip"], "an exception goes above the line it is an exception to");
  assert.ok(readRule("permit tcp 10.0.0.0 255.255.255.0 any", "extended").error, "a mask instead of a wildcard");
});

test("a list that stops DHCP is named as the reason", () => {
  let lab = example("home");
  lab = set(lab, "Home-Router", "access-list 101 permit tcp any any\ninterface gi0/0\nip access-group 101 in");
  const asked = requestLease(lab, named(lab, "Laptop").id);
  assert.equal(asked.ok, false);
  assert.match(asked.reason, /101/);
});

test("NAT: sharing one address, a pool that runs out, fixed ones and an open port", () => {
  let lab = example("names");
  const out = go(lab, "PC1", "8.8.8.8");
  assert.ok(out.there.notes.some((note) => /192\.168\.1\.100 for 203\.0\.113\.2/.test(note)));
  assert.match(show(lab, "R1", "show ip nat translations"), /203\.0\.113\.2:80 +192\.168\.1\.80:80/);
  assert.equal(visit(lab, named(lab, "Internet").id, "203.0.113.2").server, "Web-Server");
  assert.equal(visit(lab, named(lab, "Internet").id, "203.0.113.2", 443).ok, false, "only port 80 is open");
  lab = patchPort(patchPort(lab, named(lab, "Internet").id, "Port1", { prefix: 29 }), named(lab, "R1").id, "Gi0/1", { prefix: 29 });
  lab = set(lab, "R1", "ip nat inside source static 192.168.1.53 203.0.113.3");
  assert.equal(go(lab, "Internet", "203.0.113.3").ok, true);
  const off = patchConfig(lab, named(lab, "R1").id, { nat: null });
  assert.match(go(off, "PC1", "8.8.8.8").reason, /private address.*NAT/);
  const fix = findProblems(off).find((item) => item.fix?.type === "nat").fix;
  assert.equal(go(applyFix(off, fix), "PC1", "8.8.8.8").ok, true);
  assert.match(go(patchPort(lab, named(lab, "R1").id, "Gi0/0", { nat: "" }), "PC1", "8.8.8.8").reason, /inside/);
});

test("OSPF: routes are learned, follow the cheapest way and find another when a cable is off", () => {
  let lab = example("rings");
  assert.match(show(lab, "Paris", "show ip route"), /O +192\.168\.2\.0\/24 \[110\/2\] via 10\.0\.0\.2/);
  assert.match(show(lab, "Paris", "show ip ospf neighbor"), /FULL[\s\S]*FULL/);
  const steps = (from) => go(from, "Paris-PC", "Rome-PC").there.hops.length, direct = steps(lab);
  const dear = set(lab, "Paris", "interface gi0/0\nip ospf cost 50");
  assert.equal(steps(dear), direct + 1);
  lab = patchPort(lab, named(lab, "Rome").id, "Gi0/0", { up: false });
  assert.equal(steps(lab), direct + 1, "through Oslo");
  lab = patchPort(lab, named(lab, "Rome").id, "Gi0/1", { up: false });
  assert.equal(go(lab, "Paris-PC", "Rome-PC").ok, false);
  const apart = set(example("rings"), "Paris", "router ospf 1\nnetwork 10.0.0.0 0.0.0.255 area 1");
  assert.equal(routesOf(apart, named(apart, "Paris")).filter((route) => route.type === "O").length, 0);
  assert.ok(findProblems(apart).some((item) => /area/i.test(item.text)));
});

test("names: a server answers, another is asked, and a missing one is explained", () => {
  const lab = example("names"), pc = named(lab, "PC1").id;
  assert.equal(lookUp(lab, pc, "www.office.local").ip, "192.168.1.80");
  assert.equal(lookUp(lab, pc, "example.com").ok, true, "passed on to the Internet");
  assert.equal(lookUp(lab, pc, "nothing.office.local").ok, false);
  assert.match(runLine(lab, pc, { mode: "host" }, "curl http://www.office.local").out.join("\n"), /200 OK[\s\S]*Web-Server/);
  assert.match(runLine(lab, pc, { mode: "host" }, "ping www.office.local").out.join("\n"), /Pinging www\.office\.local \[192\.168\.1\.80\]/);
  assert.match(runLine(lab, pc, { mode: "host" }, "ping 192.168.1").out.join("\n"), /is not an IP address/);
  const none = patchPort(lab, pc, "Fa0", { mode: "static", ip: "192.168.1.7", prefix: 24 });
  assert.match(lookUp(none, pc, "www.office.local").reason, /DNS server/);
});

test("the terminal has a place for each kind of setting and says where a line belongs", () => {
  const lab = example("rings"), id = named(lab, "Paris").id;
  let session = { mode: "config" };
  const type = (line) => { const done = runLine(lab, id, session, line); session = done.session; return done; };
  type("ip access-list standard STAFF");
  assert.equal(session.mode, "acl");
  type("exit");
  type("router ospf 1");
  assert.equal(session.mode, "ospf");
  type("exit");
  assert.equal(session.mode, "config");
  assert.match(type("network 10.0.0.0 0.0.0.255 area 0").out.join(" "), /router ospf 1/);
  assert.match(type("access-list 300 permit any").out.join(" "), /1–99/);
});

test("“Set it up for me” makes a bare network work, and leaves a finished one alone", () => {
  for (const vlan of [1, 10]) {
    let lab = createLab();
    const id = {};
    for (const [name, kind] of Object.entries({ net: "internet", r1: "router", r2: "router", s1: "switch", s2: "switch", a: "pc", b: "pc", c: "pc", d: "server" })) { const next = addDevice(lab, kind, { name }); lab = next.lab; id[name] = next.device.id; }
    for (const [from, to] of [["net", "r1"], ["r1", "r2"], ["r1", "s1"], ["r2", "s2"], ["a", "s1"], ["b", "s1"], ["d", "s1"], ["c", "s2"]]) lab = connect(lab, { device: id[from] }, { device: id[to] }).lab;
    lab = patchPort(lab, id.s1, "Fa0/2", { vlan });
    const next = autoSetup(lab);
    assert.deepEqual(findProblems(next.lab), []);
    assert.ok(everyone(next.lab).every(([, , result]) => result.ok));
    for (const name of "abcd") assert.ok(ping(next.lab, id[name], "8.8.8.8").ok);
    assert.deepEqual(autoSetup(next.lab), { lab: next.lab, changes: [] });
  }
  for (const { id } of EXAMPLES.filter((item) => item.id !== "broken")) assert.deepEqual(autoSetup(example(id)).changes, [], id);
});

test("“Set it up for me” keeps what someone typed", () => {
  let lab = createLab();
  const id = {};
  for (const [name, kind] of Object.entries({ r: "router", s: "switch", a: "pc", b: "pc" })) { const next = addDevice(lab, kind, { name }); lab = next.lab; id[name] = next.device.id; }
  for (const [from, to] of [["r", "s"], ["a", "s"], ["b", "s"]]) lab = connect(lab, { device: id[from] }, { device: id[to] }).lab;
  lab = patchConfig(patchPort(lab, id.a, "Fa0", { ip: "172.20.5.7", prefix: 24 }), id.a, { gateway: "172.20.5.254" });
  const done = autoSetup(lab).lab;
  assert.equal(named(done, "a").config.ports.Fa0.ip, "172.20.5.7");
  assert.equal(Object.values(named(done, "r").config.ports).find((port) => port.ip).ip, "172.20.5.254");
  assert.ok(ping(done, id.b, "172.20.5.7").ok);
});

test("the walk-through tells what is there, and shows only machines that exist", () => {
  const titles = (id) => labTour(example(id)).map((step) => step.title);
  assert.deepEqual(labTour(createLab()), []);
  assert.ok(titles("office").includes("One switch, several networks"));
  assert.ok(titles("rings").includes("Routes that find themselves"));
  assert.ok(titles("guests").includes("Who may go where"));
  assert.ok(titles("names").includes("Names instead of numbers"));
  assert.ok(titles("broken").includes("Not right yet"));
  for (const { make, id } of EXAMPLES) { const lab = make(); for (const step of labTour(lab)) { assert.ok(step.show.length, `${id}: ${step.title}`); assert.ok(step.show.every((item) => lab.devices.some((device) => device.id === item))); assert.doesNotMatch(step.text, /undefined|null/); } }
});

test("a new address plan takes rules, OSPF, names and open ports along", () => {
  const plan = (lab, label, network, prefix) => { const { device, port } = planTargets(lab).find((item) => item.label === label), done = applyPlan(lab, [{ device, port, network, prefix }]); assert.equal(done.error, undefined); return done.lab; };
  const guests = plan(example("guests"), "R1 Gi0/2", "10.8.0.0", 24);
  assert.equal(visit(guests, named(guests, "Guest-1").id, mainAddress(named(guests, "Web-Server"))).ok, true);
  const names = plan(example("names"), "R1 Gi0/0", "10.9.0.0", 24), pc = requestLease(names, named(names, "PC1").id).lab;
  assert.equal(lookUp(pc, named(pc, "PC1").id, "www.office.local").ip, mainAddress(named(pc, "Web-Server")));
  assert.equal(visit(pc, named(pc, "Internet").id, "203.0.113.2").server, "Web-Server");
  assert.equal(go(pc, "PC1", "8.8.8.8").ok, true, "the NAT list follows");
  const rings = plan(example("rings"), "Rome Gi0/2", "172.16.2.0", 24);
  assert.equal(go(rings, "Paris-PC", "Rome-PC").ok, true, "OSPF still tells about the new network");
});

/* ---- the packet tracker ---- */
const names = (record) => record.stops.map((stop) => stop.name);
test("a packet is kept with every machine it came to, switches too, and what changed in it", () => {
  const lab = example("office"), [record] = recordsOf(lab, go(lab, "Sales-PC", "8.8.8.8"));
  assert.equal(record.ok, true);
  assert.deepEqual(names(record), ["Sales-PC", "SW1", "R1", "Internet", "Internet", "R1", "SW1", "Sales-PC"]);
  const at = (index) => Object.fromEntries(contentsAt(record.stops, index).map((item) => [item.key, item]));
  assert.equal(at(1).vlan.value, "10", "the trunk needs a tag");
  assert.equal(at(1).macFrom.was, "", "a switch does not touch the addresses");
  assert.deepEqual([at(2).from.was, at(2).from.value], ["192.168.10.21", "203.0.113.2"]);
  assert.ok(at(2).macFrom.was && at(2).macTo.was, "each stretch has its own hardware addresses");
  assert.equal(at(5).to.value, "192.168.10.21");
  assert.equal(at(3).ttl.value, "63");
});

test("a lost packet says where and why, and only lost ones are counted as lost", () => {
  const lab = example("guests"), guest = named(lab, "Guest-1").id;
  const lost = recordsOf(lab, go(lab, "Guest-1", "Web-Server")), page = recordsOf(lab, visit(lab, guest, "192.168.80.80"));
  assert.deepEqual([lost[0].ok, lost[0].stops.at(-1).name, lost[0].stops.at(-1).bad], [false, "R1", true]);
  assert.match(lost[0].stops.at(-1).lines.at(-1), /deny ip any/);
  assert.ok(page[0].stops.some((stop) => stop.lines.some((line) => /GUESTS at Gi0\/1 lets it through/.test(line))));
  const totals = totalsOf([...lost, ...page]);
  assert.deepEqual([totals.sent, totals.lost, [...totals.stopped]], [3, 1, [["R1", 1]]]);
  assert.equal([...totals.links.values()].reduce((sum, number) => sum + number, 0), 2 + 3 * 2);
  assert.equal(lost[0].to, "Web-Server", "by name, although it never got there");
  const refused = recordsOf(lab, visit(lab, named(lab, "Staff-1").id, "192.168.10.12"));
  assert.equal(refused[0].ok, false);
  assert.equal(totalsOf(refused).lost, 0, "a refusal is an answer");
});

test("questions about names, address requests and broken networks are kept as well", () => {
  let lab = example("names");
  const pc = named(lab, "PC1").id, found = lookUp(lab, pc, "example.com"), records = recordsOf(lab, visit(lab, pc, found.ip), found);
  assert.deepEqual(records.map((record) => [record.kind, record.from]), [["Name", "PC1"], ["Name", "Name-Server"], ["Web page", "PC1"]]);
  const lease = leaseRecord(lab, requestLease(lab, pc), pc);
  assert.deepEqual([...new Set(lease.stops.map((stop) => stop.message))], ["Discover", "Offer", "Request", "Acknowledge"]);
  assert.equal(totalsOf([lease]).sent, 4);
  lab = { ...lab, links: lab.links.filter((link) => ![link.a.device, link.b.device].includes(pc)) };
  assert.equal(recordsOf(lab, go(lab, "PC1", "Web-Server"))[0].stops[0].bad, true);
  assert.equal(leaseRecord(lab, requestLease(lab, pc), pc), null, "nothing left the machine");
  assert.deepEqual(recordsOf(lab, go(lab, "PC1", "127.0.0.1")), []);
  for (const { make, id } of EXAMPLES) {
    const all = make(), hosts = all.devices.filter((device) => mainAddress(device));
    for (const from of hosts) for (const to of hosts) for (const record of recordsOf(all, ping(all, from.id, mainAddress(to)))) for (const [index, stop] of record.stops.entries()) {
      assert.ok(stop.name && stop.lines.length, `${id}: ${record.from} → ${record.to}`);
      assert.doesNotMatch(`${stop.lines.join(" ")} ${JSON.stringify(contentsAt(record.stops, index))}`, /undefined|null|NaN/);
      if (stop.steps.length) assert.equal(stop.steps[0].to, stop.device);
    }
  }
});

test("an address request that a router passes on names the relay", () => {
  let lab = createLab();
  const id = {};
  for (const [name, kind] of Object.entries({ pc: "pc", r: "router", s: "server" })) { const next = addDevice(lab, kind, { name }); lab = next.lab; id[name] = next.device.id; }
  for (const [from, to] of [["pc", "r"], ["r", "s"]]) lab = connect(lab, { device: id[from] }, { device: id[to] }).lab;
  lab = set(lab, "r", "interface gi0/0\nip address 10.0.1.1 255.255.255.0\nip helper-address 10.0.2.9\nno shutdown\ninterface gi0/1\nip address 10.0.2.1 255.255.255.0\nno shutdown");
  lab = patchConfig(patchPort(patchPort(lab, id.s, "Gi0", { ip: "10.0.2.9", prefix: 24 }), id.pc, "Fa0", { mode: "dhcp" }), id.s, { gateway: "10.0.2.1", dhcp: { excluded: [], pools: [{ name: "FAR", net: "10.0.1.0", prefix: 24, gateway: "10.0.1.1", dns: "", days: 1 }] } });
  const asked = requestLease(lab, id.pc), record = leaseRecord(asked.lab, asked, id.pc);
  assert.equal(asked.ok, true);
  assert.deepEqual(names(record).slice(0, 3), ["pc", "r", "s"]);
  assert.deepEqual([record.stops[1].fields.from, record.stops[1].fields.to], ["10.0.1.1", "10.0.2.9"]);
  assert.match(record.stops[1].lines[0], /helper address/);
});

/** Machines and cables by name: `build(["pc", "switch"], [["PC1", "SW1"]])`. */
const build = (kinds, cables) => {
  let lab = createLab();
  for (const kind of kinds) lab = addDevice(lab, kind).lab;
  for (const [a, b] of cables) { const done = connect(lab, { device: named(lab, a).id }, { device: named(lab, b).id }); assert.equal(done.error, undefined); lab = done.lab; }
  return lab;
};
const vlanOf = (lab, sw, host, vlan) => { const id = named(lab, host).id, link = lab.links.find((item) => item.a.device === id || item.b.device === id), end = link.a.device === id ? link.b : link.a; return patchPort(lab, named(lab, sw).id, end.port, { vlan }); };

test("Set it up for me: VLANs on several switches get through, past a switch that has no machines", () => {
  let lab = build(["switch", "switch", "switch", "router", "pc", "pc", "internet"], [["SW1", "SW2"], ["SW1", "SW3"], ["R1", "SW2"], ["PC1", "SW3"], ["PC2", "SW3"], ["Internet", "R1"]]);
  lab = vlanOf(lab, "SW3", "PC1", 10);
  const done = autoSetup(lab);
  assert.deepEqual(findProblems(done.lab).filter((problem) => problem.level === "bad"), []);
  assert.ok(named(done.lab, "SW1").config.vlans[10]);
  assert.ok(go(done.lab, "PC1", "PC2").ok);
  assert.ok(go(done.lab, "PC1", "8.8.8.8").ok);
  assert.deepEqual(autoSetup(done.lab).changes, []);
});

test("A switch that lacks a VLAN used on both sides is a problem with a repair", () => {
  let lab = build(["switch", "switch", "switch", "pc", "pc"], [["SW1", "SW2"], ["SW2", "SW3"], ["PC1", "SW1"], ["PC2", "SW3"]]);
  lab = autoSetup(vlanOf(vlanOf(lab, "SW1", "PC1", 10), "SW3", "PC2", 10)).lab;
  const { 10: gone, ...vlans } = named(lab, "SW2").config.vlans;
  assert.ok(gone);
  const broken = patchConfig(lab, named(lab, "SW2").id, { vlans });
  assert.equal(go(broken, "PC1", "PC2").ok, false);
  const problem = findProblems(broken).find((item) => /SW2 does not have VLAN 10/.test(item.text));
  assert.ok(problem);
  assert.ok(go(applyFix(broken, problem.fix), "PC1", "PC2").ok);
});

test("Set it up for me: three routers on one switch share a network, and all learn the way to the Internet", () => {
  const lab = autoSetup(build(["switch", "router", "router", "router", "pc", "server", "internet"], [["R1", "SW1"], ["R2", "SW1"], ["R3", "SW1"], ["PC1", "R3"], ["Server1", "R2"], ["Internet", "R1"]])).lab;
  assert.deepEqual(findProblems(lab), []);
  assert.ok(go(lab, "PC1", "Server1").ok);
  assert.ok(go(lab, "Server1", "8.8.8.8").ok);
});

test("Set it up for me keeps to a gateway that someone typed", () => {
  let lab = build(["pc", "pc"], [["PC1", "PC2"]]);
  lab = patchConfig(lab, named(lab, "PC1").id, { gateway: "192.168.7.1" });
  const done = autoSetup(lab).lab;
  assert.match(mainAddress(named(done, "PC1")), /^192\.168\.7\.(?!1$)/);
  assert.deepEqual(findProblems(done).filter((problem) => /not in its own network/.test(problem.text)), []);
});

test("The Internet plugged into a switch with several machines asks for a router", () => {
  const lab = build(["switch", "pc", "pc", "internet"], [["PC1", "SW1"], ["PC2", "SW1"], ["Internet", "SW1"]]);
  assert.ok(findProblems(lab).some((problem) => /Put a router between Internet and SW1/.test(problem.text)));
  assert.ok(!findProblems(example("office")).some((problem) => /Put a router/.test(problem.text)));
});

test("Copies keep their cables and settings, not their addresses, also in another network", () => {
  const from = example("office"), ids = [named(from, "SW1").id, named(from, "Sales-PC").id];
  for (const target of [from, createLab()]) {
    const next = pasteDevices(target, from, ids, { x: 5, y: 5 }), fresh = next.lab.devices.filter((device) => next.ids.includes(device.id));
    assert.equal(fresh.length, 2);
    assert.equal(next.lab.links.length, target.links.length + 1);
    assert.equal(mainAddress(fresh.find((device) => device.kind === "pc")), "");
    assert.deepEqual(readLab(JSON.parse(JSON.stringify(next.lab))), next.lab);
  }
});

test("A network as a picture and as text", () => {
  const lab = example("office"), odd = { ...lab, devices: lab.devices.map((device, index) => (index ? device : { ...device, name: "A<&\"" })) };
  const { svg, width, height } = pictureSvg(odd, { iconOf: () => "<path/>" });
  assert.ok(width > 100 && height > 100);
  assert.ok(svg.includes("A&lt;&amp;&quot;") && !/NaN|undefined/.test(svg));
  assert.equal(svg.match(/<line /g).length, lab.links.length);
  const text = allConfigs(lab);
  for (const device of lab.devices) assert.equal(text.includes(`${device.name} (`), device.kind !== "internet");
  assert.ok(!/undefined|\[object/.test(text));
});

test("a router is added where only a router can help", () => {
  // Two VLANs on two switches, no router: nothing but a router can join them.
  let lab = build(["switch", "switch", "pc", "pc", "pc"], [["SW1", "SW2"], ["SW1", "PC1"], ["SW1", "PC2"], ["SW2", "PC3"]]);
  lab = vlanOf(vlanOf(lab, "SW1", "PC1", 10), "SW2", "PC3", 20);
  lab = vlanOf(lab, "SW1", "PC2", 10);
  const told = findProblems(lab).find((item) => item.fix?.type === "router");
  assert.match(told.text, /VLAN 10 and 20 do not reach each other/);
  const fixed = applyFix(lab, told.fix);
  assert.equal(fixed.devices.filter((device) => device.kind === "router").length, 1);
  const done = autoSetup(lab);
  assert.ok(done.changes.some((line) => /^Added R1 on SW\d: it joins VLAN 10 and 20$/.test(line)), done.changes.join("\n"));
  assert.deepEqual(findProblems(done.lab), []);
  assert.ok(everyone(done.lab).every(([, , result]) => result.ok));
  assert.equal(autoSetup(done.lab).lab.devices.length, done.lab.devices.length, "a second click adds nothing");
  const router = named(done.lab, "R1");
  for (const other of lab.devices) assert.ok(other.x !== router.x || other.y !== router.y, "it covers nothing");
});

test("one VLAN, or a router already there, needs no new router", () => {
  const plain = build(["switch", "pc", "pc"], [["SW1", "PC1"], ["SW1", "PC2"]]);
  assert.equal(autoSetup(plain).lab.devices.length, 3);
  let lab = build(["switch", "pc", "pc", "router"], [["SW1", "PC1"], ["SW1", "PC2"], ["SW1", "R1"]]);
  lab = vlanOf(vlanOf(lab, "SW1", "PC1", 10), "SW1", "PC2", 20);
  assert.equal(autoSetup(lab).lab.devices.length, 4);
});

test("the Internet on a switch with several machines gets a router in between", () => {
  const done = autoSetup(build(["switch", "pc", "pc", "internet"], [["SW1", "PC1"], ["SW1", "PC2"], ["SW1", "Internet"]]));
  assert.match(done.changes[0], /^Added R1 between .* and SW1: it shares the one address of/);
  for (const name of ["PC1", "PC2"]) assert.ok(go(done.lab, name, "8.8.8.8").ok);
});
