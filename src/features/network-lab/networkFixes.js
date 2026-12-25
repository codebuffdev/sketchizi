// One-click repairs offered with a problem.
import { deviceById, patchConfig, patchPort } from "./networkModel.js";
import { setupNat } from "./networkNat.js";
import { ANY, addRule } from "./networkRules.js";
import { addRouterFor, missingRouters } from "./networkRouters.js";
import { requestLease, routesOf } from "./networkSim.js";

export function applyFix(lab, fix) {
  switch (fix?.type) {
    case "on": return patchPort(lab, fix.device, fix.port, { up: true });
    case "port": return patchPort(lab, fix.device, fix.port, fix.change);
    case "trunk": return fix.ends.reduce((next, [device, port]) => patchPort(next, device, port, { mode: "trunk" }), lab);
    case "vlan": return patchConfig(lab, fix.device, (config) => ({ vlans: { ...config.vlans, [fix.vlan]: `VLAN${String(fix.vlan).padStart(4, "0")}` } }));
    case "address": return patchPort(lab, fix.device, fix.port, { mode: "static", ip: fix.ip, prefix: fix.prefix });
    case "gateway": return patchConfig(lab, fix.device, { gateway: fix.ip });
    case "lease": return requestLease(lab, fix.device).lab;
    case "nat": return setupNat(lab, fix.device, fix.port, routesOf(lab, deviceById(lab, fix.device)));
    case "ospf-add": return patchConfig(lab, fix.device, ({ ospf }) => { const line = { net: fix.ip || fix.net, wild: fix.wild, area: fix.area }; return { ospf: { ...ospf, networks: [...ospf.networks.filter((item) => item.net !== line.net || item.wild !== line.wild), line] } }; });
    case "permit-rest": return patchConfig(lab, fix.device, ({ acls }) => { const { kind } = acls.find((list) => list.name === fix.list); return { acls: addRule(acls, fix.list, kind, { action: "permit", from: { ...ANY }, ...(kind === "extended" ? { proto: "ip", to: { ...ANY } } : {}) }) }; });
    case "web-on": case "dns-on": { const service = fix.type === "web-on" ? "web" : "dns"; return patchConfig(lab, fix.device, ({ services }) => ({ services: [...services.filter((item) => item !== service), service] })); }
    case "dns": return patchConfig(lab, fix.device, { dns: fix.ip, ...(deviceById(lab, fix.device).kind === "router" ? { nameServer: fix.ip } : {}) });
    case "router": { const group = missingRouters(lab).find((item) => item.switches.includes(fix.device)); return (group && addRouterFor(lab, group)?.lab) || lab; }
    default: return lab;
  }
}
