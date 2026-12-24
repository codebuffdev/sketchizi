// Ready-made networks. Routers and switches are set up with the same lines one would type in their terminals.
import { runConfig } from "./networkCli.js";
import { exampleLab } from "./networkExample.js";
import { addDevice, connect, createLab, deviceById, patchConfig, patchPort } from "./networkModel.js";
import { requestLease } from "./networkSim.js";

/** `machines`: `{ name: [kind, x, y, settings] }`; settings are lines for routers and switches, `{ ip, gateway, dns, dhcp, … }` for the others. */
function build(title, machines, cables) {
  let lab = createLab({ title });
  const id = {};
  for (const [name, [kind, x, y]] of Object.entries(machines)) { const next = addDevice(lab, kind, { x, y, name }); lab = next.lab; id[name] = next.device.id; }
  for (const pair of cables) {
    const [a, b] = pair.split(" - ").map((end) => { const [name, port] = end.split(" "); return { device: id[name], port }; });
    const next = connect(lab, a, b);
    if (next.error) throw new Error(`${pair}: ${next.error}`);
    lab = next.lab;
  }
  for (const [name, [kind, , , settings]] of Object.entries(machines)) {
    if (typeof settings === "string") { const done = runConfig(lab, id[name], settings); if (done.problems.length) throw new Error(`${name}: ${JSON.stringify(done.problems)}`); lab = done.lab; continue; }
    if (!settings) continue;
    const { ip, dhcp, ...config } = settings;
    lab = patchPort(patchConfig(lab, id[name], config), id[name], kind === "server" ? "Gi0" : "Fa0", dhcp ? { mode: "dhcp" } : { ip, prefix: 24 });
  }
  for (const device of lab.devices) if (Object.values(device.config.ports).some((port) => port.mode === "dhcp")) lab = requestLease(lab, device.id).lab;
  return { ...lab, devices: lab.devices.map((device) => deviceById(lab, device.id)) };
}
const DNS = "8.8.8.8";

const home = () => build("Home network", {
  Internet: ["internet", 320, 0],
  "Home-Router": ["router", 320, 150, `interface gi0/0
ip address 192.168.1.1 255.255.255.0
ip nat inside
no shutdown
interface gi0/1
ip address 203.0.113.2 255.255.255.252
ip nat outside
no shutdown
ip dhcp excluded-address 192.168.1.1 192.168.1.99
ip dhcp pool HOME
network 192.168.1.0 255.255.255.0
default-router 192.168.1.1
dns-server 8.8.8.8
ip route 0.0.0.0 0.0.0.0 203.0.113.1
access-list 1 permit 192.168.1.0 0.0.0.255
ip nat inside source list 1 interface gi0/1 overload`],
  SW1: ["switch", 320, 310], Laptop: ["pc", 140, 470, { dhcp: true }], Desktop: ["pc", 320, 470, { dhcp: true }], Storage: ["server", 500, 470, { ip: "192.168.1.10", gateway: "192.168.1.1", dns: DNS }],
}, ["Internet Port1 - Home-Router Gi0/1", "Home-Router Gi0/0 - SW1 Gi0/1", "Laptop Fa0 - SW1 Fa0/1", "Desktop Fa0 - SW1 Fa0/2", "Storage Gi0 - SW1 Fa0/3"]);

const vlans = () => build("Two teams, one switch", {
  R1: ["router", 410, 0, `interface gi0/0
no shutdown
interface gi0/0.10
encapsulation dot1q 10
ip address 192.168.10.1 255.255.255.0
interface gi0/0.20
encapsulation dot1q 20
ip address 192.168.20.1 255.255.255.0`],
  SW1: ["switch", 410, 160, `vlan 10
name SALES
vlan 20
name DEV
interface range fa0/1 - 2
switchport access vlan 10
interface range fa0/3 - 4
switchport access vlan 20
interface gi0/1
switchport mode trunk`],
  "Sales-1": ["pc", 140, 330, { ip: "192.168.10.11", gateway: "192.168.10.1" }], "Sales-2": ["pc", 320, 330, { ip: "192.168.10.12", gateway: "192.168.10.1" }],
  "Dev-1": ["pc", 500, 330, { ip: "192.168.20.11", gateway: "192.168.20.1" }], "Dev-2": ["pc", 680, 330, { ip: "192.168.20.12", gateway: "192.168.20.1" }],
}, ["R1 Gi0/0 - SW1 Gi0/1", "Sales-1 Fa0 - SW1 Fa0/1", "Sales-2 Fa0 - SW1 Fa0/2", "Dev-1 Fa0 - SW1 Fa0/3", "Dev-2 Fa0 - SW1 Fa0/4"]);

const ospfRouter = (lan, links, more = "", ospf = "") => `interface gi0/2
ip address 192.168.${lan}.1 255.255.255.0
no shutdown
${links.map(([port, ip]) => `interface ${port}\nip address ${ip} 255.255.255.252\nno shutdown`).join("\n")}
${more}
router ospf 1
network 192.168.0.0 0.0.255.255 area 0
network 10.0.0.0 0.0.0.255 area 0
${ospf}`;
const rings = () => build("Three offices that find their own way", {
  Paris: ["router", 430, 0, ospfRouter(1, [["gi0/0", "10.0.0.1"], ["gi0/1", "10.0.0.5"]])], Rome: ["router", 180, 210, ospfRouter(2, [["gi0/0", "10.0.0.2"], ["gi0/1", "10.0.0.9"]])], Oslo: ["router", 680, 210, ospfRouter(3, [["gi0/0", "10.0.0.6"], ["gi0/1", "10.0.0.10"]])],
  "Paris-PC": ["pc", 640, 0, { ip: "192.168.1.10", gateway: "192.168.1.1" }], "Rome-PC": ["pc", 180, 370, { ip: "192.168.2.10", gateway: "192.168.2.1" }], "Oslo-PC": ["pc", 680, 370, { ip: "192.168.3.10", gateway: "192.168.3.1" }],
}, ["Paris Gi0/0 - Rome Gi0/0", "Paris Gi0/1 - Oslo Gi0/0", "Rome Gi0/1 - Oslo Gi0/1", "Paris Gi0/2 - Paris-PC Fa0", "Rome Gi0/2 - Rome-PC Fa0", "Oslo Gi0/2 - Oslo-PC Fa0"]);

const guests = () => build("Guests kept out", {
  R1: ["router", 360, 0, `interface gi0/0
ip address 192.168.10.1 255.255.255.0
no shutdown
interface gi0/1
ip address 192.168.50.1 255.255.255.0
ip access-group GUESTS in
no shutdown
interface gi0/2
ip address 192.168.80.1 255.255.255.0
no shutdown
ip access-list extended GUESTS
remark guests may open the web page and nothing else in here
permit tcp any host 192.168.80.80 eq www
permit icmp any any echo-reply
deny ip any 192.168.0.0 0.0.255.255
permit ip any any`],
  SW1: ["switch", 180, 160], SW2: ["switch", 540, 160],
  "Staff-1": ["pc", 90, 330, { ip: "192.168.10.11", gateway: "192.168.10.1" }], "Staff-2": ["pc", 270, 330, { ip: "192.168.10.12", gateway: "192.168.10.1" }],
  "Guest-1": ["pc", 450, 330, { ip: "192.168.50.11", gateway: "192.168.50.1" }], "Guest-2": ["pc", 630, 330, { ip: "192.168.50.12", gateway: "192.168.50.1" }],
  "Web-Server": ["server", 640, 0, { ip: "192.168.80.80", gateway: "192.168.80.1" }],
}, ["R1 Gi0/0 - SW1 Gi0/1", "R1 Gi0/1 - SW2 Gi0/1", "R1 Gi0/2 - Web-Server Gi0", "Staff-1 Fa0 - SW1 Fa0/1", "Staff-2 Fa0 - SW1 Fa0/2", "Guest-1 Fa0 - SW2 Fa0/1", "Guest-2 Fa0 - SW2 Fa0/2"]);

const names = () => build("A web server with a name", {
  Internet: ["internet", 320, 0],
  R1: ["router", 320, 150, `interface gi0/0
ip address 192.168.1.1 255.255.255.0
ip nat inside
no shutdown
interface gi0/1
ip address 203.0.113.2 255.255.255.252
ip nat outside
no shutdown
ip dhcp excluded-address 192.168.1.1 192.168.1.99
ip dhcp pool OFFICE
network 192.168.1.0 255.255.255.0
default-router 192.168.1.1
dns-server 192.168.1.53
ip route 0.0.0.0 0.0.0.0 203.0.113.1
access-list 1 permit 192.168.1.0 0.0.0.255
ip nat inside source list 1 interface gi0/1 overload
ip nat inside source static tcp 192.168.1.80 80 interface gi0/1 80`],
  SW1: ["switch", 320, 310], PC1: ["pc", 50, 470, { dhcp: true }], PC2: ["pc", 230, 470, { dhcp: true }],
  "Name-Server": ["server", 410, 470, { ip: "192.168.1.53", gateway: "192.168.1.1", dns: DNS, services: ["dns"], names: [{ name: "www.office.local", ip: "192.168.1.80" }, { name: "dns.office.local", ip: "192.168.1.53" }] }],
  "Web-Server": ["server", 590, 470, { ip: "192.168.1.80", gateway: "192.168.1.1", dns: "192.168.1.53" }],
}, ["Internet Port1 - R1 Gi0/1", "R1 Gi0/0 - SW1 Gi0/1", "PC1 Fa0 - SW1 Fa0/1", "PC2 Fa0 - SW1 Fa0/2", "Name-Server Gi0 - SW1 Fa0/3", "Web-Server Gi0 - SW1 Fa0/4"]);

/** Four mistakes that happen all the time: a VLAN port, a port that is off, a gateway and a missing NAT. */
const broken = () => {
  let lab = exampleLab("Find the four faults");
  const id = (name) => lab.devices.find((device) => device.name === name).id;
  lab = patchPort(lab, id("SW1"), "Fa0/3", { vlan: 30 });
  lab = patchPort(lab, id("R2"), "Gi0/1", { up: false });
  lab = patchConfig(lab, id("Dev-PC"), { gateway: "192.168.20.254" });
  return patchConfig(lab, id("R1"), { nat: null, acls: [] });
};

export const EXAMPLES = Object.freeze([
  { id: "home", name: "Home", about: "A router, the Internet and DHCP", make: home },
  { id: "vlans", name: "Two teams, one switch", about: "VLANs, and a router between them", make: vlans },
  { id: "office", name: "Office and branch", about: "VLANs, two sites, routes, the Internet", make: () => exampleLab("Office and branch") },
  { id: "rings", name: "Three offices", about: "OSPF: cut a cable and it finds another way", make: rings },
  { id: "guests", name: "Guests kept out", about: "Access rules: who may go where", make: guests },
  { id: "names", name: "Web server with a name", about: "DNS, and a door in from the Internet", make: names },
  { id: "broken", name: "Find the four faults", about: "A broken network to repair", make: broken },
]);
