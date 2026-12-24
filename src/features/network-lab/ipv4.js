// IPv4 arithmetic for the Network tab. Addresses are unsigned 32-bit numbers inside, text outside.

/** "10.0.1.5" -> number, or null. Leading zeros ("010") are refused: some systems read them as octal. */
export function parseIp(text) {
  const parts = String(text ?? "").trim().split(".");
  if (parts.length !== 4 || parts.some((part) => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255)) return null;
  return parts.reduce((sum, part) => sum * 256 + Number(part), 0);
}
export const formatIp = (value) => [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join(".");
export const isIp = (text) => parseIp(text) !== null;

export const sizeOf = (prefix) => 2 ** (32 - prefix);
export const maskOf = (prefix) => formatIp(2 ** 32 - sizeOf(prefix));
export const wildcardOf = (prefix) => formatIp(sizeOf(prefix) - 1);

/** "255.255.255.0", "/24" or "24" -> 24, or null when the ones and zeros are mixed. */
export function parsePrefix(text) {
  const value = String(text ?? "").trim().replace(/^\//, "");
  if (/^\d{1,2}$/.test(value)) return Number(value) <= 32 ? Number(value) : null;
  const mask = parseIp(value);
  if (mask === null) return null;
  const prefix = 32 - Math.log2(2 ** 32 - mask);
  return Number.isInteger(prefix) ? prefix : null;
}

export const networkOf = (ip, prefix) => { const value = typeof ip === "number" ? ip : parseIp(ip); return value - (value % sizeOf(prefix)); };
export const broadcastOf = (ip, prefix) => networkOf(ip, prefix) + sizeOf(prefix) - 1;
export const sameNetwork = (a, b, prefix) => networkOf(a, prefix) === networkOf(b, prefix);
export const contains = (network, prefix, ip) => networkOf(ip, prefix) === networkOf(network, prefix);
export const overlaps = (a, aPrefix, b, bPrefix) => { const prefix = Math.min(aPrefix, bPrefix); return networkOf(a, prefix) === networkOf(b, prefix); };
export const cidr = (network, prefix) => `${typeof network === "number" ? formatIp(network) : network}/${prefix}`;

/** How many machines fit: a /31 is a link between two routers, a /32 is one address. */
export const usableHosts = (prefix) => (prefix === 32 ? 1 : prefix === 31 ? 2 : sizeOf(prefix) - 2);

/** Everything about one network. */
export function describeNetwork(ip, prefix) {
  const network = networkOf(ip, prefix), broadcast = broadcastOf(ip, prefix);
  const whole = prefix >= 31;
  return {
    network: formatIp(network), prefix, cidr: cidr(network, prefix), mask: maskOf(prefix), wildcard: wildcardOf(prefix),
    first: formatIp(whole ? network : network + 1), last: formatIp(whole ? broadcast : broadcast - 1), broadcast: formatIp(broadcast), hosts: usableHosts(prefix),
  };
}

/** "10.0.0.0/24" (or with a mask, or only an address) -> `{ ip, prefix }`; `{ error }` in plain words otherwise. */
export function parseCidr(text) {
  const [address, length, extra] = String(text ?? "").trim().split(/\s*\/\s*|\s+/);
  const ip = parseIp(address);
  if (ip === null || extra) return { error: "Write a network such as 192.168.1.0/24." };
  if (length === undefined) return { error: `Add the size, such as ${address}/24.` };
  const prefix = parsePrefix(length);
  if (prefix === null) return { error: `“${length}” is not a mask. Use /0 to /32, or a mask such as 255.255.255.0.` };
  return { ip, prefix };
}

/** Why an address cannot be given to a machine, or "". */
export function hostAddressProblem(ip, prefix) {
  const value = parseIp(ip);
  if (value === null) return `“${ip}” is not an IP address.`;
  const first = Math.floor(value / 2 ** 24);
  if (first === 0) return `${ip} starts with 0, which no machine can use.`;
  if (first === 127) return `${ip} is a loopback address: a machine uses it to talk to itself.`;
  if (first >= 224) return first < 240 ? `${ip} is a multicast address, not one for a single machine.` : `${ip} is in a reserved range.`;
  if (prefix < 1) return "The mask cannot be 0.0.0.0 here.";
  if (prefix < 31 && value === networkOf(value, prefix)) return `${ip} is the name of the network ${cidr(value, prefix)} itself. Use ${formatIp(value + 1)} or higher.`;
  if (prefix < 31 && value === broadcastOf(value, prefix)) return `${ip} is the broadcast address of ${cidr(networkOf(value, prefix), prefix)}. Use ${formatIp(value - 1)} or lower.`;
  return "";
}

/** 10.x, 172.16–31.x, 192.168.x: addresses the Internet does not carry. */
export const isPrivate = (ip) => { const value = typeof ip === "number" ? ip : parseIp(ip); return contains("10.0.0.0", 8, value) || contains("172.16.0.0", 12, value) || contains("192.168.0.0", 16, value); };
