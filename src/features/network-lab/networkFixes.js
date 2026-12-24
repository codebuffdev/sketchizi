// One-click repairs offered with a problem.
import { patchConfig, patchPort } from "./networkModel.js";
import { requestLease } from "./networkSim.js";

export function applyFix(lab, fix) {
  switch (fix?.type) {
    case "on": return patchPort(lab, fix.device, fix.port, { up: true });
    case "port": return patchPort(lab, fix.device, fix.port, fix.change);
    case "trunk": return fix.ends.reduce((next, [device, port]) => patchPort(next, device, port, { mode: "trunk" }), lab);
    case "vlan": return patchConfig(lab, fix.device, (config) => ({ vlans: { ...config.vlans, [fix.vlan]: `VLAN${String(fix.vlan).padStart(4, "0")}` } }));
    case "address": return patchPort(lab, fix.device, fix.port, { mode: "static", ip: fix.ip, prefix: fix.prefix });
    case "gateway": return patchConfig(lab, fix.device, { gateway: fix.ip });
    case "lease": return requestLease(lab, fix.device).lab;
    default: return lab;
  }
}
