import assert from "node:assert/strict";
import test from "node:test";
import { planVlsm, rangeToNetworks, splitEqually, summarize } from "../src/features/network-lab/addressPlanner.js";
import { describeNetwork, hostAddressProblem, parseCidr, parseIp, parsePrefix } from "../src/features/network-lab/ipv4.js";
import { completeLine, newSession, promptOf, runConfig, runLine } from "../src/features/network-lab/networkCli.js";
import { configText } from "../src/features/network-lab/networkConfigText.js";
import { exampleLab } from "../src/features/network-lab/networkExample.js";
import { addDevice, connect, createLab, deviceById } from "../src/features/network-lab/networkModel.js";
import { ping } from "../src/features/network-lab/networkSim.js";

/** Types lines into one machine and remembers the network. */
function terminal(lab, id) {
  const state = { lab, session: newSession(deviceById(lab, id)) };
  const type = (...lines) => { let last; for (const line of lines) { last = runLine(state.lab, id, state.session, line); Object.assign(state, { lab: last.lab, session: last.session }); } return last; };
  return { state, type, say: (line) => type(line).out.join("\n"), prompt: () => promptOf(deviceById(state.lab, id), state.session), config: () => deviceById(state.lab, id).config };
}
const one = (kind) => { const { lab, device } = addDevice(createLab(), kind); return terminal(lab, device.id); };

test("masks, networks and addresses", () => {
  assert.deepEqual(describeNetwork("172.16.5.130", 20), { network: "172.16.0.0", prefix: 20, cidr: "172.16.0.0/20", mask: "255.255.240.0", wildcard: "0.0.15.255", first: "172.16.0.1", last: "172.16.15.254", broadcast: "172.16.15.255", hosts: 4094 });
  assert.equal(describeNetwork("10.0.0.1", 31).hosts, 2);
  assert.deepEqual([parsePrefix("255.255.255.252"), parsePrefix("255.0.255.0"), parsePrefix("/33"), parsePrefix("0.0.0.0")], [30, null, null, 0]);
  assert.deepEqual([parseIp("256.1.1.1"), parseIp("1.2.3"), parseIp("01.2.3.4"), parseIp("255.255.255.255")], [null, null, null, 4294967295]);
  assert.match(parseCidr("10.0.0.0").error, /Add the size/);
  assert.match(hostAddressProblem("127.0.0.1", 8), /loopback/);
  assert.match(hostAddressProblem("224.0.0.5", 24), /multicast/);
  assert.equal(hostAddressProblem("10.0.0.0", 31), "");
});

test("equal subnets, by number of networks or of machines", () => {
  const four = splitEqually("192.168.1.0/24", "networks", 4);
  assert.deepEqual(four.subnets.map((net) => net.cidr), ["192.168.1.0/26", "192.168.1.64/26", "192.168.1.128/26", "192.168.1.192/26"]);
  assert.equal(splitEqually("192.168.1.0/24", "networks", 5).prefix, 27);
  assert.equal(splitEqually("10.0.0.0/8", "hosts", 500).prefix, 23);
  assert.equal(splitEqually("192.168.1.77/24", "networks", 1).subnets[0].cidr, "192.168.1.0/24");
  assert.match(splitEqually("192.168.1.0/24", "hosts", 255).error, /room for 254 machines/);
  assert.match(splitEqually("192.168.1.0/24", "networks", 200).error, /too many parts/);
  assert.match(splitEqually("192.168.1.0/24", "networks", "").error, /How many/);
});

test("VLSM fits the largest first, wastes nothing between, and says when it does not fit", () => {
  const plan = planVlsm("192.168.1.0/24", [{ name: "Link", hosts: 2 }, { name: "Sales", hosts: 100 }, { name: "Lab", hosts: 25 }, { name: "Office", hosts: 50 }]);
  assert.deepEqual(plan.subnets.map((net) => `${net.name} ${net.cidr}`), ["Sales 192.168.1.0/25", "Office 192.168.1.128/26", "Lab 192.168.1.192/27", "Link 192.168.1.224/30"]);
  assert.deepEqual(plan.free, ["192.168.1.228/30", "192.168.1.232/29", "192.168.1.240/28"]);
  assert.match(planVlsm("192.168.1.0/24", [{ hosts: 200 }, { hosts: 100 }]).error, /128 too few.*\/23 would fit/);
  assert.match(planVlsm("10.0.0.0/8", [{ name: "A", hosts: 0 }]).error, /How many machines are in “A”/);
  assert.deepEqual(rangeToNetworks(0, 4294967295), ["0.0.0.0/0"]);
});

test("supernetting: one route, and a warning when it covers more", () => {
  const good = summarize("10.0.0.0/24\n10.0.1.0/24, 10.0.2.0/24\n10.0.3.0/24");
  assert.deepEqual([good.summary.cidr, good.extra], ["10.0.0.0/22", 0]);
  const more = summarize("10.0.1.0/24\n10.0.2.0/24");
  assert.deepEqual([more.summary.cidr, more.extra, more.exact], ["10.0.0.0/22", 512, ["10.0.1.0/24", "10.0.2.0/24"]]);
  assert.match(summarize("10.0.0.0/24\nhello").error, /^hello:/);
});

test("a router is set up by typing, with short forms, and the prompt follows", () => {
  const r = one("router");
  assert.equal(r.prompt(), "R1>");
  r.type("en"); assert.equal(r.prompt(), "R1#");
  r.type("conf t"); assert.equal(r.prompt(), "R1(config)#");
  r.type("int g0/0"); assert.equal(r.prompt(), "R1(config-if)#");
  assert.match(r.say("ip add 10.0.1.1 255.255.255.0"), /still off.*no shutdown/);
  r.type("no shut", "interface gig 0/1.10");
  assert.equal(r.prompt(), "R1(config-subif)#");
  assert.match(r.say("ip address 10.0.10.1 255.255.255.0"), /VLAN first/);
  r.type("encapsulation dot1q 10", "ip address 10.0.10.1 255.255.255.0", "ip route 0.0.0.0 0.0.0.0 10.0.1.2", "hostname Edge");
  assert.equal(r.prompt(), "Edge(config)#", "a general command leaves the port");
  assert.deepEqual(r.config().ports["Gi0/0"], { up: true, ip: "10.0.1.1", prefix: 24 });
  assert.deepEqual([r.config().subs["Gi0/1.10"].vlan, r.config().routes.length], [10, 1]);
  assert.match(r.say("do sh ip int br"), /GigabitEthernet0\/0\s+10\.0\.1\.1\s+YES manual down/);
  assert.equal(r.prompt(), "Edge(config)#");
  r.type("no ip route 0.0.0.0 0.0.0.0", "end");
  assert.equal(r.config().routes.length, 0);
});

test("wrong lines are refused with the reason and change nothing", () => {
  const r = one("router");
  assert.match(r.say("configure terminal"), /Type “enable” first/);
  r.type("enable", "configure terminal");
  const before = r.state.lab;
  assert.match(r.say("ip route 10.0.3.5 255.255.255.0 10.0.0.2"), /machine’s address with this mask; the network is 10\.0\.3\.0/);
  assert.match(r.say("ip route 10.0.3.0 255.0.255.0 10.0.0.2"), /\^\n% Invalid input[^]*is not a mask/);
  assert.match(r.say("interface g9/9"), /no such port.*Gi0\/0/);
  assert.match(r.say("router ospf 1"), /not supported here yet/);
  assert.match(r.say("ip route 10.0.3.0"), /Incomplete command/);
  assert.match(r.say("i"), /Ambiguous/);
  assert.match(r.say("banana"), /Invalid input/);
  assert.match(r.say("ip address 10.0.0.1 255.255.255.0"), /Invalid input[^]*Choose a port, such as “interface gi0\/0”/);
  assert.equal(r.state.lab, before);
  const caret = r.type("ip route 10.0.3.0 x 1").out[0];
  assert.equal(caret.length - 1, "R1(config)#ip route 10.0.3.0 ".length);
});

test("help with ? and Tab", () => {
  const s = one("switch");
  s.type("en", "conf t", "int fa0/1");
  assert.match(s.say("switchport ?"), /access[^]*mode[^]*trunk/);
  assert.match(s.say("sw?"), /switchport/);
  const { lab, session } = s.state, id = lab.devices[0].id;
  assert.equal(completeLine(lab, id, session, "switchport mo").line, "switchport mode ");
  assert.deepEqual(completeLine(lab, id, session, "switchport mode ").choices, []);
  assert.deepEqual(completeLine(lab, id, session, "s").choices.sort(), ["shutdown", "switchport"]);
  assert.equal(completeLine(lab, id, { mode: "config" }, "do sh").line, "do show ");
});

test("a switch: VLANs, ranges, trunks", () => {
  const s = one("switch");
  s.type("en", "conf t", "vlan 10", "name SALES", "int range fa0/1 - 3");
  assert.equal(s.prompt(), "SW1(config-if-range)#");
  assert.match(s.say("switchport access vlan 20"), /Creating vlan 20/);
  s.type("int g0/1", "switchport mode trunk", "switchport trunk allowed vlan 10,20", "switchport trunk allowed vlan add 30");
  assert.deepEqual([s.config().ports["Fa0/3"].vlan, s.config().ports["Gi0/1"].allowed, s.config().vlans], [20, [10, 20, 30], { 1: "default", 10: "SALES", 20: "VLAN0020" }]);
  s.type("switchport trunk allowed vlan remove 20");
  assert.deepEqual(s.config().ports["Gi0/1"].allowed, [10, 30]);
  assert.match(s.say("do show vlan brief"), /20\s+VLAN0020\s+active\s+Fa0\/1, Fa0\/2, Fa0\/3/);
  assert.match(s.say("no vlan 1"), /may not be deleted/);
});

test("the settings as text make the same machine again", () => {
  const lab = exampleLab();
  for (const name of ["R1", "R2", "SW1", "SW2"]) {
    const source = lab.devices.find((device) => device.name === name);
    const { lab: empty, device } = addDevice(createLab(), source.kind, { name: "New" });
    const result = runConfig(empty, device.id, configText(source, { paste: true }));
    assert.deepEqual(result.problems, [], name);
    const copy = deviceById(result.lab, device.id);
    assert.equal(copy.name, name);
    assert.equal(configText(copy), configText(source), name);
    assert.deepEqual(JSON.parse(JSON.stringify(copy.config.routes || [])), source.config.routes || []);
  }
});

test("a pasted configuration tells which lines it did not take", () => {
  const { lab, device } = addDevice(createLab(), "router");
  const result = runConfig(lab, device.id, "R1#conf t\nR1(config)#interface g0/0\n ip address 10.0.0.1 255.255.255.0\n no shutdown\n duplex auto\n!\nrouter ospf 1\n network 10.0.0.0 0.0.0.255 area 0\nip route 10.9.0.0 255.255.0.0 10.0.0.2");
  assert.deepEqual(result.problems.map((item) => item.number), [5, 7, 8]);
  assert.match(result.problems[1].why, /not supported here yet/);
  assert.deepEqual([deviceById(result.lab, device.id).config.ports["Gi0/0"].ip, deviceById(result.lab, device.id).config.routes.length], ["10.0.0.1", 1]);
});

test("a whole network set up only by typing works", () => {
  let lab = createLab();
  const id = {};
  for (const [name, kind] of [["pc", "pc"], ["r", "router"], ["s", "server"]]) { const next = addDevice(lab, kind); lab = next.lab; id[name] = next.device.id; }
  for (const [a, ap, b, bp] of [["pc", "Fa0", "r", "Gi0/0"], ["r", "Gi0/1", "s", "Gi0"]]) lab = connect(lab, { device: id[a], port: ap }, { device: id[b], port: bp }).lab;
  const type = (who, ...lines) => { const t = terminal(lab, id[who]); const last = t.type(...lines); lab = t.state.lab; return last.out.join("\n"); };
  type("r", "en", "conf t", "int g0/0", "ip address 10.0.1.1 255.255.255.0", "no shut", "int g0/1", "ip address 10.0.2.1 255.255.255.0", "no shut", "ip dhcp excluded-address 10.0.1.1 10.0.1.9", "ip dhcp pool LAN", "network 10.0.1.0 /24", "default-router 10.0.1.1");
  type("s", "ipconfig 10.0.2.80 255.255.255.0 10.0.2.1");
  assert.match(type("pc", "ipconfig /renew"), /fixed address/);
  lab = { ...lab, devices: lab.devices.map((device) => (device.id === id.pc ? { ...device, config: { ...device.config, ports: { Fa0: { mode: "dhcp", ip: "", prefix: 24 } } } } : device)) };
  assert.match(type("pc", "ipconfig /renew"), /IPv4 Address[ .]*: 10\.0\.1\.10/);
  assert.match(type("pc", "ping 10.0.2.80"), /Reply from 10\.0\.2\.80: bytes=32 time<1ms TTL=127/);
  assert.match(type("pc", "tracert 10.0.2.80"), /1 .*10\.0\.1\.1\n\s+2 .*10\.0\.2\.80/);
  assert.match(type("pc", "curl http://10.0.2.80/"), /200 OK/);
  assert.match(type("pc", "ping 10.0.9.9"), /Reply from 10\.0\.1\.1: Destination host unreachable/);
  assert.match(type("r", "show ip dhcp binding"), /10\.0\.1\.10/);
  assert.match(type("r", "show ip route"), /C\s+10\.0\.1\.0\/24 is directly connected, GigabitEthernet0\/0/);
  assert.equal(ping(lab, id.s, "10.0.1.10").ok, true);
});
