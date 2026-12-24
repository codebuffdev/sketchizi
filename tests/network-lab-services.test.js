import assert from "node:assert/strict";
import test from "node:test";
import { applyPlan, planTargets } from "../src/features/network-lab/applyPlan.js";
import { autoSetup } from "../src/features/network-lab/networkAutoSetup.js";
import { runConfig, runLine } from "../src/features/network-lab/networkCli.js";
import { configText } from "../src/features/network-lab/networkConfigText.js";
import { EXAMPLES } from "../src/features/network-lab/networkExamples.js";
import { applyFix } from "../src/features/network-lab/networkFixes.js";
import { addDevice, connect, createLab, defaultConfig, patchConfig, patchPort, readLab } from "../src/features/network-lab/networkModel.js";
import { lookUp } from "../src/features/network-lab/networkNames.js";
import { addRuleSmart, hiddenLines, readRule } from "../src/features/network-lab/networkRules.js";
import { findProblems, mainAddress, ping, requestLease, routesOf, visit } from "../src/features/network-lab/networkSim.js";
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
