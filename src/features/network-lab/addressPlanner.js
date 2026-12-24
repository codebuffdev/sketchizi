// The address planner: equal subnets, subnets that fit the need (VLSM), and one route for many networks (supernetting).
import { cidr, contains, describeNetwork, formatIp, maskOf, networkOf, parseCidr, sizeOf, usableHosts } from "./ipv4.js";

const MAX_SUBNETS = 1024;
const many = (count, word) => `${count.toLocaleString("en")} ${word}${count === 1 ? "" : "s"}`;

/** The smallest network with room for this many machines, as a prefix length. Two machines get a /30, as routers expect. */
export function prefixForHosts(hosts) {
  let prefix = 30;
  while (prefix > 0 && usableHosts(prefix) < hosts) prefix -= 1;
  return usableHosts(prefix) >= hosts ? prefix : null;
}

/** Equal parts of a network: `{ subnets, prefix, working }` or `{ error }`. `by` is "networks" or "hosts". */
export function splitEqually(text, by, amount) {
  const base = parseCidr(text);
  if (base.error) return base;
  const count = Number(amount);
  if (!Number.isInteger(count) || count < 1) return { error: by === "hosts" ? "How many machines should fit in each network?" : "How many networks do you need?" };
  const bits = by === "hosts" ? 0 : Math.ceil(Math.log2(count));
  const prefix = by === "hosts" ? prefixForHosts(count) : base.prefix + bits;
  if (prefix === null || prefix < base.prefix) return { error: `${cidr(networkOf(base.ip, base.prefix), base.prefix)} has room for ${many(usableHosts(base.prefix), "machine")}, not ${count.toLocaleString("en")}.` };
  if (prefix > 30 && !(prefix === base.prefix)) return { error: `That is too many parts: each would be a /${Math.min(prefix, 99)}, with no room for two machines and a router.` };
  const total = 2 ** (prefix - base.prefix), start = networkOf(base.ip, base.prefix);
  const subnets = Array.from({ length: Math.min(total, MAX_SUBNETS) }, (_, index) => describeNetwork(start + index * sizeOf(prefix), prefix));
  const borrowed = prefix - base.prefix;
  const working = [
    by === "hosts"
      ? `${many(count, "machine")} need ${32 - prefix} host bits: 2^${32 - prefix} − 2 = ${usableHosts(prefix).toLocaleString("en")} usable addresses.`
      : `${many(count, "network")} need ${many(bits, "bit")}: 2^${bits} = ${2 ** bits}.`,
    `/${base.prefix} + ${many(borrowed, "borrowed bit")} = /${prefix}, which is the mask ${maskOf(prefix)}.`,
    `In binary: ${binaryMask(prefix)}`,
    `The networks start every ${sizeOf(prefix).toLocaleString("en")} addresses, and there are 2^${borrowed} = ${total.toLocaleString("en")} of them.`,
  ];
  return { base: describeNetwork(base.ip, base.prefix), prefix, total, subnets, working };
}

export const binaryMask = (prefix) => "1".repeat(prefix).padEnd(32, "0").match(/.{8}/g).join(".");

/**
 * VLSM. `needs`: `[{ name, hosts }]`. The largest goes first, so each network starts where its size allows and nothing is wasted between them.
 * `{ subnets: [{ name, hosts, ...network }], free: [cidr], used, size }` or `{ error }`.
 */
export function planVlsm(text, needs) {
  const base = parseCidr(text);
  if (base.error) return base;
  const list = needs.map((need, index) => ({ name: String(need.name || "").trim() || `Network ${index + 1}`, hosts: Number(need.hosts), index }));
  if (!list.length) return { error: "Add at least one network you need." };
  const wrong = list.find((need) => !Number.isInteger(need.hosts) || need.hosts < 1);
  if (wrong) return { error: `How many machines are in “${wrong.name}”?` };
  const sized = list.map((need) => ({ ...need, prefix: prefixForHosts(need.hosts) })).sort((a, b) => a.prefix - b.prefix || b.hosts - a.hosts || a.index - b.index);
  const size = sizeOf(base.prefix), start = networkOf(base.ip, base.prefix);
  const used = sized.reduce((sum, need) => sum + (need.prefix === null ? Infinity : sizeOf(need.prefix)), 0);
  if (used > size) {
    const missing = used - size;
    return { error: `These need ${used.toLocaleString("en")} addresses and ${cidr(start, base.prefix)} has ${size.toLocaleString("en")}: ${missing.toLocaleString("en")} too few.${Number.isFinite(used) ? ` A /${32 - Math.ceil(Math.log2(used))} would fit.` : ""}` };
  }
  let next = start;
  const subnets = sized.map((need) => {
    const network = describeNetwork(next, need.prefix);
    next += sizeOf(need.prefix);
    return { name: need.name, need: need.hosts, ...network };
  });
  return { base: describeNetwork(base.ip, base.prefix), subnets, free: rangeToNetworks(next, start + size - 1), used, size };
}

/** The fewest networks that cover a range of addresses exactly. */
export function rangeToNetworks(from, to) {
  const list = [];
  for (let at = from; at <= to;) {
    let prefix = 32;
    while (prefix > 0 && at % sizeOf(prefix - 1) === 0 && at + sizeOf(prefix - 1) - 1 <= to) prefix -= 1;
    list.push(cidr(at, prefix));
    at += sizeOf(prefix);
  }
  return list;
}

/** Joins networks that lie next to each other or inside each other; the result covers exactly the same addresses. */
export function joinExactly(networks) {
  const ranges = networks.map(({ ip, prefix }) => [networkOf(ip, prefix), networkOf(ip, prefix) + sizeOf(prefix) - 1]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [from, to] of ranges) {
    const last = merged.at(-1);
    if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to); else merged.push([from, to]);
  }
  return merged.flatMap(([from, to]) => rangeToNetworks(from, to));
}

/**
 * Supernetting. `text`: networks, one on each line or with commas.
 * `{ summary, extra, exact, working }`: one network for all, which other addresses it also takes in, and the exact alternative.
 */
export function summarize(text) {
  const lines = String(text || "").split(/[\n,;]+/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return { error: "Write at least two networks, one on each line." };
  const networks = [];
  for (const line of lines) {
    const parsed = parseCidr(line);
    if (parsed.error) return { error: `${line}: ${parsed.error}` };
    networks.push(parsed);
  }
  const low = Math.min(...networks.map(({ ip, prefix }) => networkOf(ip, prefix)));
  const high = Math.max(...networks.map(({ ip, prefix }) => networkOf(ip, prefix) + sizeOf(prefix) - 1));
  let prefix = Math.min(...networks.map((item) => item.prefix));
  while (prefix > 0 && !contains(low, prefix, high)) prefix -= 1;
  const exact = joinExactly(networks);
  const covered = exact.reduce((sum, item) => sum + sizeOf(parseCidr(item).prefix), 0);
  const summary = describeNetwork(low, prefix);
  return {
    summary, exact, count: networks.length, extra: sizeOf(prefix) - covered,
    working: [
      `First address: ${binaryIp(low)}`, `Last address: ${binaryIp(high)}`,
      `The first ${prefix} bits are the same, so one route is ${summary.cidr} (mask ${summary.mask}).`,
    ],
  };
}
export const binaryIp = (value) => `${formatIp(value)} = ${formatIp(value).split(".").map((part) => Number(part).toString(2).padStart(8, "0")).join(".")}`;
