import { configText } from "./networkConfigText.js";
import { deviceById, isCiscoLike, kindOf, readLab } from "./networkModel.js";
import { findProblems, gatewayOf, interfacesOf } from "./networkSim.js";

/** See `describeLab` in newLab.js. */
export function labInWords(value) {
  const lab = readLab(value), problems = findProblems(lab);
  const hostText = (device) => interfacesOf(device).filter((item) => item.ip).map((item) => `${item.name}: ${item.ip}/${item.prefix}${device.config.ports[item.port]?.mode === "dhcp" ? " (by DHCP)" : ""}`).concat(gatewayOf(device) ? [`Gateway: ${gatewayOf(device)}`] : []).join("\n") || "No address yet";
  return {
    devices: lab.devices.map((device) => ({ id: device.id, name: device.name, kind: kindOf(device).label, config: isCiscoLike(device), text: isCiscoLike(device) ? configText(device) : hostText(device), problems: problems.filter((problem) => problem.device === device.id && problem.level !== "setup").map((problem) => problem.text) })),
    cables: lab.links.map((link) => ({ id: link.id, from: link.a.device, to: link.b.device, label: `${deviceById(lab, link.a.device).name} ${link.a.port} – ${deviceById(lab, link.b.device).name} ${link.b.port}`, problems: problems.filter((problem) => problem.link === link.id && problem.level !== "setup").map((problem) => problem.text) })),
  };
}
