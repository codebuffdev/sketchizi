// Access lists: which packets a router lets through a port. Read from top to bottom; the first line that fits decides, and what no line
// fits is stopped.
import { formatIp, parseIp, parsePrefix, wildcardOf } from "./ipv4.js";

export const ANY = Object.freeze({ ip: "0.0.0.0", wild: "255.255.255.255" });
const PROTOCOLS = ["ip", "icmp", "tcp", "udp"];
const PORTS = { ftp: 21, ssh: 22, telnet: 23, smtp: 25, domain: 53, bootps: 67, www: 80, http: 80, https: 443 };
const PORT_NAMES = { 21: "ftp", 23: "telnet", 25: "smtp", 53: "domain", 80: "www" };
export const isListNumber = (name) => /^\d+$/.test(name);
/** 1–99 look only at where a packet comes from ("standard"), 100–199 also at where it goes and what it is ("extended"). */
export function kindOfNumber(name) {
  const number = Number(name);
  if ((number >= 1 && number <= 99) || (number >= 1300 && number <= 1999)) return "standard";
  if ((number >= 100 && number <= 199) || (number >= 2000 && number <= 2699)) return "extended";
  return null;
}
export const listOf = (device, name) => (device.config.acls || []).find((list) => list.name === name) || null;
export const linesOf = (list) => list.rules.filter((rule) => rule.action);

/* ------------------------------------------------------------------ does a line fit */
/** The ones in a wildcard are the bits that do not matter. */
export const fitsPlace = (ip, place) => ((parseIp(ip) ^ parseIp(place.ip)) & ~parseIp(place.wild)) === 0;
/** Whether every address of `inner` is also one of `outer`. */
const covers = (outer, inner) => (parseIp(inner.wild) & ~parseIp(outer.wild)) === 0 && fitsPlace(inner.ip, outer);
function fitsPort(port, rule) {
  if (!rule) return true;
  const { op, a, b } = rule;
  return op === "eq" ? port === a : op === "neq" ? port !== a : op === "gt" ? port > a : op === "lt" ? port < a : port >= a && port <= b;
}
export function fitsRule(rule, packet) {
  if (rule.proto && rule.proto !== "ip" && rule.proto !== packet.proto) return false;
  return fitsPlace(packet.src, rule.from) && (!rule.to || fitsPlace(packet.dst, rule.to)) && fitsPort(packet.sport, rule.sport) && fitsPort(packet.dport, rule.port)
    && (!rule.icmp || rule.icmp === packet.icmp) && (!rule.established || packet.reply);
}
/** `{ ok, rule, list }`. A list that does not exist, or is empty, lets everything through, as on a real router. */
export function checkList(device, name, packet) {
  const list = name && listOf(device, name), lines = list ? linesOf(list) : [];
  if (!lines.length) return { ok: true };
  const rule = lines.find((line) => fitsRule(line, packet)) || null;
  return { ok: rule?.action === "permit", rule, list };
}
/** Whether a list names this packet with “permit”; for NAT, where a missing list takes nothing. */
export const listPermits = (device, name, packet) => { const list = listOf(device, name); return Boolean(list) && linesOf(list).find((line) => fitsRule(line, packet))?.action === "permit"; };

/** Whether `other` takes every packet that `line` is about. */
const hides = (other, line) => (!other.proto || other.proto === "ip" || other.proto === line.proto) && covers(other.from, line.from) && (!other.to || covers(other.to, line.to))
  && ["sport", "port", "icmp", "established"].every((key) => !other[key] || JSON.stringify(other[key]) === JSON.stringify(line[key]));
/** `[{ line, by }]`: lines that can never decide anything, because a line above takes all of their packets. */
export function hiddenLines(list) {
  const lines = linesOf(list);
  return lines.flatMap((line, index) => {
    const by = lines.slice(0, index).find((other) => hides(other, line));
    return by ? [{ line, by }] : [];
  });
}

/* ------------------------------------------------------------------ text */
const placeText = (place) => (place.wild === "255.255.255.255" ? "any" : place.wild === "0.0.0.0" ? `host ${place.ip}` : `${place.ip} ${place.wild}`);
const portText = (rule) => (rule ? ` ${rule.op} ${PORT_NAMES[rule.a] || rule.a}${rule.op === "range" ? ` ${PORT_NAMES[rule.b] || rule.b}` : ""}` : "");
export function ruleText(rule) {
  if (!rule.action) return `remark ${rule.remark}`;
  if (!rule.to) return `${rule.action} ${placeText(rule.from)}`;
  return `${rule.action} ${rule.proto} ${placeText(rule.from)}${portText(rule.sport)} ${placeText(rule.to)}${portText(rule.port)}${rule.icmp ? ` ${rule.icmp}` : ""}${rule.established ? " established" : ""}`;
}
const prefixOf = (wild) => parsePrefix(formatIp(2 ** 32 - 1 - parseIp(wild)));
const placeWords = (place) => { const prefix = prefixOf(place.wild); return prefix === 0 ? "anywhere" : prefix === 32 ? place.ip : prefix === null ? `${place.ip} ${place.wild}` : `${place.ip}/${prefix}`; };
const THINGS = { "tcp 80": "web pages", "tcp 443": "secure web pages", "udp 53": "name questions (DNS)", "tcp 22": "SSH", "tcp 23": "Telnet", "tcp 21": "FTP" };
/** A line in plain words: "Block web pages from 192.168.10.0/24 to anywhere". */
export function ruleWords(rule) {
  const what = !rule.to || rule.proto === "ip" ? "everything" : rule.proto === "icmp" ? (rule.icmp === "echo" ? "ping questions" : rule.icmp ? "ping answers" : "pings") : rule.port?.op === "eq" && THINGS[`${rule.proto} ${rule.port.a}`] ? THINGS[`${rule.proto} ${rule.port.a}`] : `${rule.proto.toUpperCase()}${portText(rule.port).replace(" eq", " port")}`;
  return `${rule.action === "permit" ? "Allow" : "Block"} ${what}${rule.established ? " that answers an open connection" : ""} from ${placeWords(rule.from)}${rule.to ? ` to ${placeWords(rule.to)}` : ""}`;
}

/* ------------------------------------------------------------------ reading a line */
function readWild(text) {
  if (parseIp(text) === null) return { error: `“${text}” is not a wildcard. Use one such as 0.0.0.255.` };
  const prefix = parsePrefix(text);
  if (prefix !== null && prefix > 0 && prefix < 32) return { error: `“${text}” is a mask. A wildcard is the other way round: ${wildcardOf(prefix)}.` };
  return { wild: text };
}
export const placeOf = (ip, wild) => ({ ip: formatIp((parseIp(ip) & ~parseIp(wild)) >>> 0), wild });
function readPlace(words, single) {
  const word = words.shift();
  if (!word) return { error: "Say which addresses: any, host 10.0.0.5, or 10.0.0.0 0.0.0.255." };
  if (/^any$/i.test(word)) return { place: { ...ANY } };
  const host = /^host$/i.test(word), ip = host ? words.shift() : word;
  if (parseIp(ip) === null) return { error: `“${ip ?? ""}” is not an IP address.` };
  if (host || (single && !words.length)) return { place: { ip, wild: "0.0.0.0" } };
  const { wild, error } = readWild(words.shift());
  return error ? { error } : { place: placeOf(ip, wild) };
}
function readPorts(words) {
  if (!/^(eq|neq|gt|lt|range)$/i.test(words[0] || "")) return {};
  const op = words.shift().toLowerCase(), read = () => { const text = (words.shift() || "").toLowerCase(), number = PORTS[text] ?? (/^\d+$/.test(text) ? Number(text) : NaN); return number >= 0 && number <= 65535 ? number : null; };
  const a = read(), b = op === "range" ? read() : undefined;
  if (a === null || b === null) return { error: "Give a port number from 0 to 65535, or a name such as www." };
  return { ports: { op, a, ...(op === "range" ? { b } : {}) } };
}
/** "permit tcp any host 10.0.0.5 eq 80" -> `{ rule }` or `{ error }`. */
export function readRule(text, kind) {
  const words = text.trim().split(/\s+/);
  const first = words.shift().toLowerCase();
  if (first === "remark") return words.length ? { rule: { remark: words.join(" ").slice(0, 100) } } : { error: "Write the note after “remark”." };
  const action = ["permit", "deny"].find((word) => word.startsWith(first) && first);
  if (!action) return { error: "A line starts with permit, deny or remark." };
  const extra = (list) => { while (/^(log|log-input)$/i.test(list[0] || "")) list.shift(); return list.length ? { error: `“${list.join(" ")}” is not supported here.` } : {}; };
  if (kind === "standard") {
    if (PROTOCOLS.includes(words[0]?.toLowerCase())) return { error: "A standard list (1–99) only looks at where a packet comes from. Use 100–199 for more." };
    const plain = words.filter((word) => !/^log$/i.test(word));
    const { place, error } = readPlace(plain, true), rest = error ? {} : extra(plain);
    return error || rest.error ? { error: error || rest.error } : { rule: { action, from: place } };
  }
  const proto = (words.shift() || "").toLowerCase();
  if (!PROTOCOLS.includes(proto)) return { error: `After ${action} comes ip, icmp, tcp or udp.` };
  const rule = { action, proto };
  for (const [place, ports] of [["from", "sport"], ["to", "port"]]) {
    const read = readPlace(words);
    if (read.error) return { error: place === "to" ? `Where it goes: ${read.error}` : read.error };
    rule[place] = read.place;
    if (proto === "tcp" || proto === "udp") { const found = readPorts(words); if (found.error) return { error: found.error }; if (found.ports) rule[ports] = found.ports; }
  }
  if (proto === "icmp" && /^echo(-reply)?$/i.test(words[0] || "")) rule.icmp = words.shift().toLowerCase();
  if (proto === "tcp" && /^est/i.test(words[0] || "")) { words.shift(); rule.established = true; }
  if (/^(eq|neq|gt|lt|range)$/i.test(words[0] || "")) return { error: `Ports belong to tcp and udp, not to ${proto}.` };
  const rest = extra(words);
  return rest.error ? { error: rest.error } : { rule };
}

/* ------------------------------------------------------------------ changing lists: each returns new `acls` */
export function addRule(acls = [], name, kind, rule, seq) {
  const list = acls.find((item) => item.name === name) || { name, kind, rules: [] };
  const next = { ...rule, seq: seq ?? (list.rules.at(-1)?.seq || 0) + 10 };
  const rules = [...list.rules.filter((item) => item.seq !== next.seq), next].sort((a, b) => a.seq - b.seq);
  return acls.includes(list) ? acls.map((item) => (item === list ? { ...list, rules } : item)) : [...acls, { ...list, rules }];
}
/** Above the first line that would answer for it, so that a new rule is not added where it can never count. */
export function addRuleSmart(acls, name, rule) {
  const list = (acls || []).find((item) => item.name === name);
  const at = list ? list.rules.findIndex((line) => line.action && hides(line, rule)) : -1;
  if (at < 0) return addRule(acls, name, list?.kind || "extended", rule);
  const rules = [...list.rules.slice(0, at), rule, ...list.rules.slice(at)].map((item, index) => ({ ...item, seq: (index + 1) * 10 }));
  return acls.map((item) => (item === list ? { ...list, rules } : item));
}
