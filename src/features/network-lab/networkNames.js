// Names instead of addresses (DNS): a machine asks its name server, which answers itself or asks the next one.
import { parseIp } from "./ipv4.js";
import { deviceById, roleOf } from "./networkModel.js";
import { exchange } from "./networkSim.js";

export const PUBLIC_SERVERS = ["8.8.8.8", "8.8.4.4", "1.1.1.1", "9.9.9.9"];
export const cleanName = (name) => String(name).trim().toLowerCase().replace(/\.$/, "");
export const isName = (text) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(cleanName(text)) && !/^[\d.]+$/.test(cleanName(text));
/** Every public name gets a steady, made-up address from the range kept for examples (198.51.100.x). */
function publicAddress(name) {
  if (!/\.[a-z]{2,}$/.test(name) || /\.(local|lan|internal|home|localdomain|test|invalid)$/.test(name)) return "";
  let hash = 7;
  for (const char of name.replace(/^www\./, "")) hash = (hash * 31 + char.charCodeAt(0)) % 100003;
  return `198.51.100.${(hash % 253) + 1}`;
}
export const namesOf = (device) => (device.kind === "server" ? device.config.names : device.config.hosts) || [];
export const answersNames = (device) => roleOf(device) === "internet" || (device.kind === "server" && device.config.services.includes("dns")) || (roleOf(device) === "router" && Boolean(device.config.dnsServer));
export const dnsOf = (device) => (roleOf(device) === "router" ? device.config.nameServer : Object.values(device.config.ports).find((port) => port.mode === "dhcp") ? Object.values(device.config.ports).find((port) => port.mode === "dhcp").lease?.dns : device.config.dns) || "";
const known = (device, name) => namesOf(device).find((entry) => cleanName(entry.name) === name)?.ip || "";

/** `{ ok, ip, name, server, trips, reason, fix }`; `trips`: the questions on the way, each as `exchange` gives them. */
export function lookUp(lab, fromId, text, depth = 0) {
  const name = cleanName(text), device = deviceById(lab, fromId), trips = [];
  const no = (reason, fix) => ({ ok: false, name, trips, reason, fix });
  if (!isName(name)) return no(`“${text}” is not a name such as web.office.local.`);
  if (name === "localhost") return { ok: true, name, ip: "127.0.0.1", trips };
  if (roleOf(device) === "router" && known(device, name)) return { ok: true, name, ip: known(device, name), trips, server: device.name };
  if (roleOf(device) === "internet") { const ip = publicAddress(name); return ip ? { ok: true, name, ip, trips, server: device.name } : no(`The Internet does not know “${name}”.`); }
  const dns = dnsOf(device);
  if (!dns) {
    const helper = lab.devices.find((other) => other.id !== device.id && roleOf(other) !== "internet" && answersNames(other)), ip = helper && Object.values(helper.config.ports).find((port) => port.ip)?.ip;
    return no(`${device.name} has no DNS server, so it does not know what address “${name}” has.`, ip ? { type: "dns", device: device.id, ip, label: `Ask ${helper.name} (${ip})` } : undefined);
  }
  const trip = exchange(lab, fromId, dns, { proto: "udp", port: 53 });
  trips.push(trip);
  if (!trip.ok) return no(`${device.name} asks ${dns} for “${name}”, but gets no answer. ${trip.reason}`, trip.fix);
  const server = deviceById(lab, trip.there.at);
  const about = `${server.name} (${dns})`;
  if (!answersNames(server) || (roleOf(server) === "internet" && !PUBLIC_SERVERS.includes(dns))) return no(`${about} got the question, but does not answer names.`, server.kind === "server" ? { type: "dns-on", device: server.id, label: `Turn on DNS on ${server.name}` } : undefined);
  const ip = roleOf(server) === "internet" ? publicAddress(name) : known(server, name);
  if (ip) return { ok: true, name, ip, trips, server: server.name };
  const next = dnsOf(server);
  if (roleOf(server) !== "internet" && next && depth < 4 && parseIp(next) !== null && !Object.values(server.config.ports).some((port) => port.ip === next)) {
    const further = lookUp(lab, server.id, name, depth + 1);
    return { ...further, trips: [...trips, ...further.trips], ...(further.ok ? {} : { reason: `${about} does not know “${name}” and asks further. ${further.reason}` }) };
  }
  return no(`${roleOf(server) === "internet" ? dns : about} does not know “${name}”.`);
}
/** An address from what someone typed: an address, or a name to look up. */
export const targetFor = (lab, fromId, text) => (parseIp(text) !== null ? { ok: true, ip: text.trim(), trips: [] } : lookUp(lab, fromId, text));
