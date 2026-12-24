// "Walk me through it" for a network: what it is made of and how its packets travel, in a few short steps.
import { cidr } from "./ipv4.js";
import { deviceById, roleOf } from "./networkModel.js";
import { linesOf, ruleWords } from "./networkRules.js";
import { natOf } from "./networkNat.js";
import { answersNames, lookUp, namesOf } from "./networkNames.js";
import { findProblems, gatewayOf, interfacesOf, isUp, lookup, mainAddress, ping, reach, requestLease, routesOf } from "./networkSim.js";

const list = (items, most = 4) => (items.length > most ? `${items.slice(0, most - 1).join(", ")} and ${items.length - most + 1} more` : items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0] || "");
const count = (number, word) => `${number} ${word}${number === 1 ? "" : word.endsWith("ch") ? "es" : "s"}`;

/** `[{ title, text, show: [machine ids], links: [cable ids], play: { ping | lease | names, from } | null }]`. */
export function labTour(lab) {
  const steps = [], add = (title, text, show, more = {}) => steps.push({ title, text, show: [...new Set(show)], links: [], play: null, ...more });
  const of = (role) => lab.devices.filter((device) => roleOf(device) === role), name = (id) => deviceById(lab, id).name;
  const hosts = of("host"), routers = of("router"), switches = of("switch");
  if (!lab.devices.length) return steps;
  const kinds = [["router", "router"], ["switch", "switch"], ["pc", "PC"], ["server", "server"]].map(([kind, word]) => [lab.devices.filter((device) => device.kind === kind).length, word]).filter(([number]) => number).map(([number, word]) => count(number, word));
  add("The whole network", `${kinds.length ? `${of("internet").length ? "Connected to the Internet:" : "It has"} ${list(kinds, 9)}.` : "This is the Internet."} A green cable works; a red one is set up wrong.`, lab.devices.map((device) => device.id));

  for (const router of routers.slice(0, 3)) {
    const near = interfacesOf(router).filter((item) => item.ip && isUp(lab, router, item));
    if (!near.length) continue;
    add(`${router.name} joins networks`, `${router.name} has a port in ${near.length === 1 ? "one network" : `${near.length} networks`}: ${list(routesOf(lab, router).filter((route) => route.type === "C").map((route) => cidr(route.net, route.prefix)), 5)}. Machines in different networks can only talk through a router.`, [router.id, ...near.flatMap((item) => reach(lab, router, item.port, item.tag).map((entry) => entry.device.id))]);
  }
  const divided = switches.find((device) => Object.keys(device.config.vlans).length > 2);
  if (divided) {
    const vlans = Object.entries(divided.config.vlans).filter(([vlan]) => vlan !== "1").map(([vlan, label]) => `${vlan} (${label || "no name"})`);
    add("One switch, several networks", `${divided.name} keeps VLAN ${list(vlans)} apart, as if each had a switch of its own. A cable that carries them all is called a trunk.`, [divided.id, ...lab.links.filter((link) => [link.a.device, link.b.device].includes(divided.id)).flatMap((link) => [link.a.device, link.b.device])]);
  }
  const waiting = hosts.find((device) => Object.values(device.config.ports).some((port) => port.mode === "dhcp" && port.lease));
  if (waiting) {
    const asked = requestLease(lab, waiting.id);
    if (asked.ok) add("Addresses by themselves", `${waiting.name} has no address when it starts. It calls out to everyone; ${name(asked.lease.server)} offers ${asked.lease.ip}, and also tells it the gateway. This is DHCP.`, [waiting.id, asked.lease.server], { play: { lease: asked, from: waiting.id } });
  }
  // The longest way between two machines that works.
  let far = null;
  const some = hosts.filter((device) => mainAddress(device)).slice(0, 14);
  for (const from of some) for (const to of some) {
    if (from === to) continue;
    const result = ping(lab, from.id, mainAddress(to));
    if (result.ok && (!far || result.there.steps.length > far.result.there.steps.length)) far = { from, to, result };
  }
  if (far) {
    const { from, to, result } = far, hops = result.there.hops.map((hop) => deviceById(lab, hop.device)).filter((device) => roleOf(device) === "router");
    const next = hops.length > 1 ? lookup(routesOf(lab, hops[0]), mainAddress(to)) : null;
    add(`From ${from.name} to ${to.name}`, hops.length ? `${mainAddress(to)} is not in ${from.name}’s own network, so the packet goes to its gateway ${gatewayOf(from)}. ${next ? `${hops[0].name} looks in its table: ${cidr(next.net, next.prefix)} is behind ${name(hops[1].id)}. ` : `${hops[0].name} has a port in that network and delivers it. `}The answer comes back the same way.` : `Both are in the same network, so the packet goes straight there; no router is needed.`, [from.id, to.id, ...result.there.steps.flatMap((step) => [step.from, step.to])], { play: { ping: result, from: from.id } });
  }
  const speaking = routers.filter((device) => device.config.ospf);
  if (speaking.length > 1) add("Routes that find themselves", `${list(speaking.map((device) => device.name))} tell each other which networks they have (OSPF). When a cable breaks, they work out another way by themselves, if there is one. Try it: turn a port off and send the ping again.`, speaking.map((device) => device.id));
  const internet = of("internet")[0], edge = routers.find((device) => natOf(device).rules.length || natOf(device).statics.length);
  const outward = internet && some.map((device) => ({ device, result: ping(lab, device.id, "8.8.8.8") })).find(({ result }) => result.ok);
  if (edge && outward) {
    const swap = outward.result.there.notes.find((note) => note.includes("swapped"));
    add("Out to the Internet", `Private addresses such as ${mainAddress(outward.device)} do not exist on the Internet. ${swap ? swap.replace(" (NAT)", "").replace("swapped", "swaps it for one that does:").replace(/: \S+ for /, ": ") : `${edge.name} swaps them for its own.`} On the answer it swaps them back. This is NAT, and it is why a whole office needs only one public address.`, [outward.device.id, edge.id, internet.id], { play: { ping: outward.result, from: outward.device.id } });
  }
  const guard = routers.map((device) => { const port = Object.entries({ ...device.config.ports, ...device.config.subs }).find(([, item]) => item.aclIn || item.aclOut); const found = port && (device.config.acls || []).find((item) => item.name === (port[1].aclIn || port[1].aclOut)); return found && linesOf(found).length ? { device, port: port[0], found } : null; }).find(Boolean);
  if (guard) add("Who may go where", `${guard.device.name} checks packets at ${guard.port} against a list, from top to bottom. The first line that fits decides: ${linesOf(guard.found).slice(0, 3).map(ruleWords).join("; ")}. What no line allows is blocked.`, [guard.device.id, ...reach(lab, guard.device, guard.port.split(".")[0], interfacesOf(guard.device).find((item) => item.name === guard.port)?.tag ?? null).map((entry) => entry.device.id)]);
  const teller = lab.devices.find((device) => device.kind === "server" && answersNames(device) && namesOf(device).length);
  if (teller) {
    const [entry] = namesOf(teller), found = some.filter((device) => device.id !== teller.id).map((device) => ({ device, found: lookUp(lab, device.id, entry.name) })).find((item) => item.found.ok);
    if (found) add("Names instead of numbers", `People type ${entry.name}, not ${entry.ip}. ${found.device.name} first asks ${teller.name} which address the name has, and then goes there. This is DNS.`, [teller.id, found.device.id], { play: { names: found.found, from: found.device.id } });
  }
  const wrong = findProblems(lab).filter((problem) => problem.level !== "setup");
  if (wrong.length) add("Not right yet", `${wrong[0].text}${wrong.length > 1 ? ` And ${count(wrong.length - 1, "more problem")}: open Problems to see ${wrong.length === 2 ? "it" : "them"}.` : ""}`, wrong.flatMap((problem) => (problem.device ? [problem.device] : [lab.links.find((link) => link.id === problem.link)].filter(Boolean).flatMap((link) => [link.a.device, link.b.device]))));
  return steps;
}
