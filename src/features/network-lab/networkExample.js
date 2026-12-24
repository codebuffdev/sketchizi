// A small working network to start from: an office with two VLANs, a second site, and the Internet.
import { addDevice, connect, createLab, deviceById, patchConfig, patchPort } from "./networkModel.js";
import { setupNat } from "./networkNat.js";
import { requestLease, routesOf } from "./networkSim.js";

export function exampleLab(title = "Network") {
  let lab = createLab({ title });
  const id = {};
  const place = (key, kind, x, y, name) => { const next = addDevice(lab, kind, { x, y, name }); lab = next.lab; id[key] = next.device.id; };
  const cable = (a, aPort, b, bPort) => { const next = connect(lab, { device: id[a], port: aPort }, { device: id[b], port: bPort }); if (next.error) throw new Error(next.error); lab = next.lab; };
  place("net", "internet", 480, 0); place("r1", "router", 480, 150, "R1"); place("r2", "router", 800, 150, "R2");
  place("sw1", "switch", 320, 310, "SW1"); place("sw2", "switch", 800, 310, "SW2");
  place("sales", "pc", 140, 470, "Sales-PC"); place("dev", "pc", 320, 470, "Dev-PC"); place("server", "server", 500, 470, "Web-Server"); place("branch", "pc", 800, 470, "Branch-PC");
  cable("r1", "Gi0/0", "sw1", "Gi0/1"); cable("r1", "Gi0/1", "r2", "Gi0/1"); cable("r1", "Gi0/2", "net", "Port1"); cable("r2", "Gi0/0", "sw2", "Gi0/1");
  cable("sales", "Fa0", "sw1", "Fa0/1"); cable("dev", "Fa0", "sw1", "Fa0/2"); cable("server", "Gi0", "sw1", "Fa0/3"); cable("branch", "Fa0", "sw2", "Fa0/1");
  const on = (key, port, ip, prefix) => { lab = patchPort(lab, id[key], port, { up: true, ...(ip ? { ip, prefix } : {}) }); };
  on("r1", "Gi0/0"); on("r1", "Gi0/1", "10.0.0.1", 30); on("r1", "Gi0/2", "203.0.113.2", 30); on("r2", "Gi0/1", "10.0.0.2", 30); on("r2", "Gi0/0", "192.168.30.1", 24);
  lab = patchConfig(lab, id.r1, {
    subs: { "Gi0/0.10": { vlan: 10, up: true, ip: "192.168.10.1", prefix: 24 }, "Gi0/0.20": { vlan: 20, up: true, ip: "192.168.20.1", prefix: 24 } },
    routes: [{ net: "192.168.30.0", prefix: 24, via: "10.0.0.2" }, { net: "0.0.0.0", prefix: 0, via: "203.0.113.1" }],
    dhcp: { excluded: [["192.168.10.1", "192.168.10.20"]], pools: [{ name: "SALES", net: "192.168.10.0", prefix: 24, gateway: "192.168.10.1", dns: "8.8.8.8", days: 1 }] },
  });
  lab = patchConfig(lab, id.r2, { routes: [{ net: "0.0.0.0", prefix: 0, via: "10.0.0.1" }] });
  lab = patchConfig(lab, id.sw1, { vlans: { 1: "default", 10: "SALES", 20: "DEV" } });
  lab = patchPort(lab, id.sw1, "Gi0/1", { mode: "trunk" });
  lab = patchPort(lab, id.sw1, "Fa0/1", { vlan: 10 });
  for (const port of ["Fa0/2", "Fa0/3"]) lab = patchPort(lab, id.sw1, port, { vlan: 20 });
  const host = (key, port, ip, gateway) => { lab = patchPort(lab, id[key], port, { ip, prefix: 24 }); lab = patchConfig(lab, id[key], { gateway, dns: "8.8.8.8" }); };
  host("dev", "Fa0", "192.168.20.10", "192.168.20.1"); host("server", "Gi0", "192.168.20.80", "192.168.20.1"); host("branch", "Fa0", "192.168.30.10", "192.168.30.1");
  lab = patchPort(lab, id.sales, "Fa0", { mode: "dhcp" });
  lab = setupNat(lab, id.r1, "Gi0/2", routesOf(lab, deviceById(lab, id.r1)));
  return requestLease(lab, id.sales).lab;
}
