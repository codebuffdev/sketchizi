import assert from "node:assert/strict";
import test from "node:test";
import { exampleLab } from "../src/features/network-lab/networkExample.js";
import { applyFix } from "../src/features/network-lab/networkFixes.js";
import { addDevice, addRoute, checkConnection, connect, createLab, moveCable, pasteDevices, patchConfig, patchPort, readLab, removeDevices, setAddress } from "../src/features/network-lab/networkModel.js";
import { findProblems, lookup, ping, reach, requestLease, routesOf, send } from "../src/features/network-lab/networkSim.js";

/** `build({ r1: "router" }, ["pc1", "r1 Gi0/0"])`; names are the machines' names. */
function build(devices, cables = []) {
  let lab = createLab();
  const id = {};
  for (const [name, kind] of Object.entries(devices)) { const next = addDevice(lab, kind, { name }); lab = next.lab; id[name] = next.device.id; }
  for (const pair of cables) {
    const [from, to] = pair.map((text) => { const [name, port] = text.split(" "); return { device: id[name], port }; });
    const next = connect(lab, from, to);
    assert.equal(next.error, undefined, pair.join(" – "));
    lab = next.lab;
  }
  return { lab, id };
}
const host = (lab, id, ip, prefix = 24, gateway = "") => patchConfig(patchPort(lab, id, Object.keys(lab.devices.find((d) => d.id === id).config.ports)[0], { ip, prefix }), id, { gateway });
const on = (lab, id, port, ip, prefix = 24) => { const next = setAddress(patchPort(lab, id, port, { up: true }), id, port, ip, prefix); assert.equal(next.error, undefined); return next.lab; };
const texts = (lab, level) => findProblems(lab).filter((item) => !level || item.level === level).map((item) => item.text);

/** pc1 – r1 – r2 – pc2 with addresses, without static routes. */
function twoRouters() {
  let { lab, id } = build({ pc1: "pc", r1: "router", r2: "router", pc2: "pc" }, [["pc1 Fa0", "r1 Gi0/0"], ["r1 Gi0/1", "r2 Gi0/1"], ["r2 Gi0/0", "pc2 Fa0"]]);
  lab = host(lab, id.pc1, "10.0.1.5", 24, "10.0.1.1");
  lab = host(lab, id.pc2, "10.0.2.5", 24, "10.0.2.1");
  lab = on(on(lab, id.r1, "Gi0/0", "10.0.1.1"), id.r1, "Gi0/1", "10.0.0.1", 30);
  lab = on(on(lab, id.r2, "Gi0/0", "10.0.2.1"), id.r2, "Gi0/1", "10.0.0.2", 30);
  return { lab, id };
}

test("connections that are impossible are refused with the reason", () => {
  const { lab, id } = build({ pc1: "pc", pc2: "pc", pc3: "pc", s: "server", i1: "internet", i2: "internet" }, [["pc1 Fa0", "pc2 Fa0"]]);
  const refuse = (a, b, cable, pattern) => { const result = checkConnection(lab, a, b, cable); assert.equal(result.ok, false); assert.match(result.reason, pattern); };
  refuse({ device: id.pc1 }, { device: id.pc1 }, "auto", /cannot be connected to itself/);
  refuse({ device: id.pc1 }, { device: id.pc3 }, "auto", /pc1 has no free port left/);
  refuse({ device: id.pc3 }, { device: id.pc2, port: "Fa0" }, "auto", /already has a cable, to pc1/);
  refuse({ device: id.pc3 }, { device: id.s }, "fibre", /pc3 has no fibre port/);
  refuse({ device: id.pc3, port: "Fa0" }, { device: id.s, port: "Gi1" }, "auto", /copper and s Gi1 is fibre/);
  refuse({ device: id.i1 }, { device: id.i2 }, "auto", /already one network/);
  assert.equal(checkConnection(lab, { device: id.pc3 }, { device: id.s }).ok, true);
});

test("a cable's end can move to another free port of the same kind", () => {
  const { lab, id } = build({ r1: "router", r2: "router" }, [["r1 Gi0/0", "r2 Gi0/0"]]);
  const moved = moveCable(lab, lab.links[0].id, id.r1, "Gi0/2");
  assert.equal(moved.lab.links[0].a.port, "Gi0/2");
  assert.match(moveCable(lab, lab.links[0].id, id.r1, "Gi0/3").error, /fibre/);
});

test("two machines on one cable: same network works, different networks are red with a repair", () => {
  let { lab, id } = build({ pc1: "pc", pc2: "pc" }, [["pc1 Fa0", "pc2 Fa0"]]);
  lab = host(host(lab, id.pc1, "10.0.1.5"), id.pc2, "10.0.2.5");
  const [problem] = findProblems(lab);
  assert.equal(problem.level, "bad");
  assert.match(problem.text, /10\.0\.1\.5\/24 and 10\.0\.2\.5\/24 are not in the same network/);
  assert.match(ping(lab, id.pc1, "10.0.2.5").reason, /has no gateway/);
  const fixed = applyFix(lab, problem.fix);
  assert.deepEqual(findProblems(fixed), []);
  assert.equal(ping(fixed, id.pc2, "10.0.2.1").ok, true);
});

test("a router's port is off until it is turned on, and an own address is required on each port", () => {
  let { lab, id } = build({ pc1: "pc", r1: "router" }, [["pc1 Fa0", "r1 Gi0/0"]]);
  lab = setAddress(host(lab, id.pc1, "10.0.1.5", 24, "10.0.1.1"), id.r1, "Gi0/0", "10.0.1.1", 24).lab;
  const problem = findProblems(lab).find((item) => item.fix?.type === "on");
  assert.match(problem.text, /r1 Gi0\/0 is off.*no shutdown/);
  assert.match(ping(lab, id.pc1, "10.0.1.1").reason, /is off/);
  lab = applyFix(lab, problem.fix);
  assert.equal(ping(lab, id.pc1, "10.0.1.1").ok, true);
  assert.match(setAddress(lab, id.r1, "Gi0/1", "10.0.1.130", 25).error, /overlaps with GigabitEthernet0\/0/);
  assert.match(setAddress(lab, id.r1, "Gi0/1", "10.0.9.0", 24).error, /name of the network/);
  assert.match(setAddress(lab, id.r1, "Gi0/1", "10.0.9.255", 24).error, /broadcast/);
});

test("without a route the packet stops at the router, and a missing way back is named", () => {
  const { lab, id } = twoRouters();
  const lost = ping(lab, id.pc1, "10.0.2.5");
  assert.deepEqual([lost.failed, lost.at], ["there", id.r1]);
  assert.match(lost.reason, /r1 has no route to 10\.0\.2\.5/);
  const oneWay = addRoute(lab, id.r1, { net: "10.0.2.0", mask: "255.255.255.0", via: "10.0.0.2" }).lab;
  const back = ping(oneWay, id.pc1, "10.0.2.5");
  assert.deepEqual([back.failed, back.at], ["back", id.r2]);
  assert.match(back.reason, /question arrived.*r2 has no route to 10\.0\.1\.5/);
  const both = addRoute(oneWay, id.r2, { net: "10.0.1.0", mask: 24, via: "10.0.0.1" }).lab;
  const good = ping(both, id.pc1, "10.0.2.5");
  assert.equal(good.ok, true);
  assert.deepEqual(good.there.hops.map((hop) => hop.ip), ["10.0.1.1", "10.0.0.2"]);
  assert.equal(good.there.steps.length, 3);
  assert.deepEqual(findProblems(both), []);
});

test("the most exact route wins, then the smaller distance", () => {
  let { lab, id } = twoRouters();
  const add = (route) => { const next = addRoute(lab, id.r1, route); assert.equal(next.error, undefined); lab = next.lab; };
  add({ net: "0.0.0.0", mask: 0, via: "10.0.0.2" }); add({ net: "10.0.0.0", mask: 8, via: "10.0.0.2" }); add({ net: "10.0.2.0", mask: 24, via: "10.0.0.2", distance: 5 }); add({ net: "10.0.2.0", mask: 24, via: "Gi0/1", distance: 9 });
  const routes = routesOf(lab, lab.devices[1]);
  assert.equal(lookup(routes, "10.0.2.5").distance, 5);
  assert.equal(lookup(routes, "10.99.0.1").prefix, 8);
  assert.equal(lookup(routes, "8.8.8.8").prefix, 0);
  assert.equal(lookup(routes, "10.0.0.2").type, "C");
  assert.match(addRoute(lab, id.r1, { net: "10.0.3.5", mask: "255.255.255.0", via: "10.0.0.2" }).error, /the network is 10\.0\.3\.0/);
  assert.match(addRoute(lab, id.r1, { net: "10.0.3.0", mask: 24, via: "10.0.0.1" }).error, /own address/);
});

test("routes that point at each other are found, not followed for ever", () => {
  let { lab, id } = twoRouters();
  lab = addRoute(lab, id.r1, { net: "0.0.0.0", mask: 0, via: "10.0.0.2" }).lab;
  lab = addRoute(lab, id.r2, { net: "0.0.0.0", mask: 0, via: "10.0.0.1" }).lab;
  assert.match(ping(lab, id.pc1, "8.8.8.8").reason, /round in circles between r1 and r2|between r2 and r1/);
});

test("VLANs keep machines apart on one switch; a trunk carries them to the next", () => {
  let { lab, id } = build({ a: "pc", b: "pc", c: "pc", s1: "switch", s2: "switch" }, [["a Fa0", "s1 Fa0/1"], ["b Fa0", "s1 Fa0/2"], ["c Fa0", "s2 Fa0/1"], ["s1 Gi0/1", "s2 Gi0/1"]]);
  lab = host(host(host(lab, id.a, "10.0.0.1"), id.b, "10.0.0.2"), id.c, "10.0.0.3");
  assert.equal(ping(lab, id.a, "10.0.0.3").ok, true);
  for (const sw of [id.s1, id.s2]) lab = patchPort(patchConfig(lab, sw, { vlans: { 1: "default", 10: "SALES" } }), sw, "Fa0/1", { vlan: 10 });
  assert.match(ping(lab, id.a, "10.0.0.2").reason, /another VLAN/);
  assert.equal(ping(lab, id.a, "10.0.0.3").ok, false, "the cable between the switches is VLAN 1 only");
  lab = patchPort(lab, id.s1, "Gi0/1", { mode: "trunk" });
  const mismatch = findProblems(lab).find((item) => item.link);
  assert.match(mismatch.text, /One end is a trunk/);
  lab = applyFix(lab, mismatch.fix);
  assert.equal(ping(lab, id.a, "10.0.0.3").ok, true);
  assert.equal(ping(patchPort(lab, id.s1, "Gi0/1", { allowed: [20] }), id.a, "10.0.0.3").ok, false);
});

test("a ring of switches does not hang", () => {
  const { lab, id } = build({ a: "pc", s1: "switch", s2: "switch", s3: "switch" }, [["a Fa0", "s1 Fa0/1"], ["s1 Fa0/2", "s2 Fa0/2"], ["s2 Fa0/3", "s3 Fa0/3"], ["s3 Fa0/4", "s1 Fa0/4"]]);
  assert.deepEqual(reach(lab, lab.devices[0], "Fa0"), []);
  assert.ok(id.a);
});

test("the example works from every machine to every other, and to the Internet", () => {
  const lab = exampleLab();
  assert.deepEqual(findProblems(lab), []);
  const hosts = lab.devices.filter((device) => ["pc", "server"].includes(device.kind));
  const address = (device) => { const port = Object.values(device.config.ports)[0]; return port.lease?.ip || port.ip; };
  for (const from of hosts) for (const to of [...hosts.map(address), "8.8.8.8", "203.0.113.1"]) {
    const result = ping(lab, from.id, to);
    assert.equal(result.ok, true, `${from.name} → ${to}: ${result.reason}`);
  }
  assert.equal(address(hosts[0]), "192.168.10.21", "after the excluded addresses");
  const strict = patchConfig(lab, lab.devices.find((device) => device.name === "R1").id, { nat: null });
  assert.match(ping(strict, hosts[0].id, "8.8.8.8").reason, /private address.*NAT/);
});

test("DHCP: asks, skips used addresses, runs out, and passes a router only with a helper", () => {
  let { lab, id } = build({ a: "pc", b: "pc", fixed: "pc", sw: "switch", r1: "router", dhcp: "server" }, [["a Fa0", "sw Fa0/1"], ["b Fa0", "sw Fa0/2"], ["fixed Fa0", "sw Fa0/3"], ["sw Gi0/1", "r1 Gi0/0"], ["r1 Gi0/1", "dhcp Gi0"]]);
  lab = on(on(lab, id.r1, "Gi0/0", "10.0.1.1", 29), id.r1, "Gi0/1", "10.0.9.1");
  lab = host(host(lab, id.fixed, "10.0.1.3", 29), id.dhcp, "10.0.9.2", 24, "10.0.9.1");
  for (const pc of [id.a, id.b]) lab = patchPort(lab, pc, "Fa0", { mode: "dhcp" });
  assert.match(requestLease(lab, id.a).reason, /Nothing on this network hands out/);
  lab = patchConfig(lab, id.dhcp, { dhcp: { excluded: [["10.0.1.4", "10.0.1.5"]], pools: [{ name: "LAN", net: "10.0.1.0", prefix: 29, gateway: "10.0.1.1", dns: "" }] } });
  assert.match(requestLease(lab, id.a).reason, /behind r1.*helper-address 10\.0\.9\.2/);
  lab = patchPort(lab, id.r1, "Gi0/0", { helper: "10.0.9.2" });
  const first = requestLease(lab, id.a);
  assert.deepEqual([first.ok, first.lease.ip, first.relay, first.messages.map((item) => item.name).join()], [true, "10.0.1.2", "r1", "Discover,Offer,Request,Acknowledge"]);
  const second = requestLease(first.lab, id.b);
  assert.equal(second.lease.ip, "10.0.1.6", ".3 is taken, .4 and .5 are excluded");
  assert.equal(requestLease(second.lab, id.a).lease.ip, "10.0.1.2", "asking again keeps the address");
  assert.equal(ping(second.lab, id.a, "10.0.9.2").ok, true);
  const full = patchPort(second.lab, id.fixed, "Fa0", { mode: "dhcp" });
  assert.equal(requestLease(full, id.fixed).lease.ip, "10.0.1.3");
  assert.match(requestLease(patchConfig(full, id.dhcp, (config) => ({ dhcp: { ...config.dhcp, excluded: [["10.0.1.3", "10.0.1.5"]] } })), id.fixed).reason, /no address left/);
});

test("duplicate addresses, a wrong gateway and one network in two places are reported", () => {
  let { lab, id } = twoRouters();
  assert.ok(texts(host(lab, id.pc2, "10.0.1.5", 24, "10.0.2.1"), "bad").some((text) => /both have the address 10\.0\.1\.5/.test(text)));
  assert.ok(texts(patchConfig(lab, id.pc1, { gateway: "10.0.7.1" }), "bad").some((text) => /gateway 10\.0\.7\.1 is not in its own network/.test(text)));
  const none = findProblems(patchConfig(lab, id.pc1, { gateway: "" })).find((item) => item.level === "warn");
  assert.deepEqual([none.fix.type, none.fix.ip], ["gateway", "10.0.1.1"]);
  lab = host(on(lab, id.r2, "Gi0/0", "10.0.1.200"), id.pc2, "10.0.1.7", 24, "10.0.1.200");
  assert.ok(texts(lab, "bad").some((text) => /10\.0\.1\.0\/24 is used in two places/.test(text)));
});

test("a machine that is not a router does not pass packets on", () => {
  let { lab, id } = build({ a: "pc", b: "pc" }, [["a Fa0", "b Fa0"]]);
  lab = host(host(lab, id.a, "10.0.0.1", 24, "10.0.0.2"), id.b, "10.0.0.2");
  assert.match(send(lab, id.a, "10.0.5.5").reason, /is not a router/);
});

test("stored tabs that are damaged still open, and copies get no address", () => {
  const lab = exampleLab();
  const damaged = readLab({ devices: [...lab.devices, { id: "x", kind: "toaster" }, null, lab.devices[0]], links: [...lab.links, { id: "l", a: { device: "nobody", port: "x" }, b: { device: lab.devices[0].id, port: "Port2" } }, { ...lab.links[0], id: "again" }] });
  assert.equal(damaged.devices.length, lab.devices.length);
  assert.equal(damaged.links.length, lab.links.length);
  assert.deepEqual(readLab(JSON.parse(JSON.stringify(lab))), lab);
  assert.deepEqual(readLab(null).devices, []);
  const copied = pasteDevices(lab, lab, [lab.devices[1].id], { x: 40, y: 40 }), copy = copied.lab.devices.find((device) => device.id === copied.ids[0]);
  assert.ok(Object.values(copy.config.ports).every((port) => !port.ip));
  assert.equal(removeDevices(lab, [lab.devices[1].id]).links.length, lab.links.length - 3);
});

test("a route that stopped working is named, not the detour the packet took", () => {
  const start = exampleLab(), id = (name) => start.devices.find((device) => device.name === name).id;
  const lab = patchPort(start, id("R1"), "Gi0/1", { up: false });
  const failed = ping(lab, id("Sales-PC"), "192.168.30.10");
  assert.equal(failed.ok, false);
  assert.match(failed.reason, /R1 has a route to 192\.168\.30\.0\/24, but cannot use it: R1 Gi0\/1 is off/);
  assert.equal(ping(applyFix(lab, failed.fix), id("Sales-PC"), "192.168.30.10").ok, true);
});
