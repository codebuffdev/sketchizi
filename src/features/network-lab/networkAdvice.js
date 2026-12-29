// What the tab says about a network that does not work: one sentence with one button, and a few words on the machine itself.

const RANK = { bad: 0, warn: 1 };

/**
 * What to say, one at a time: `[{ text, tone, fix?, problem?, setup? }]`. Problems that one click repairs come first and alone: the
 * others are mostly their consequences and go away with them. `canSetUp`: "Set it up for me" has something to fill in, which
 * comes before what no button repairs.
 */
export function adviceFor(problems, canSetUp = false) {
  const serious = problems.filter((problem) => problem.level in RANK).sort((a, b) => RANK[a.level] - RANK[b.level]);
  const fixable = serious.filter((problem, index) => problem.fix && serious.findIndex((other) => JSON.stringify(other.fix) === JSON.stringify(problem.fix)) === index); // the same repair once
  const told = (fixable.length ? fixable : serious).map((problem) => ({ text: problem.text, tone: problem.level, fix: problem.fix, problem }));
  return canSetUp && !fixable.length ? [{ text: "This network is not fully set up yet.", tone: "setup", setup: true }, ...told] : told;
}

const SHORT = [
  [/did not get an address/, "got no address"],
  [/no gateway/, "no gateway"],
  [/gateway/, "wrong gateway"],
  [/both have the address/, "address clash"],
  [/is used in two places/, "network clash"],
  [/is not in the network around/, "wrong network"],
  [/cannot use the Internet/, "no Internet"],
  [/NAT/, "NAT unfinished"],
  [/OSPF/, "OSPF unfinished"],
  [/route to/, "route not used"],
  [/^List|uses the list/, "check the rules"],
  [/VLAN/, "VLAN is missing"],
];
/** The worst problem of a machine in two or three words, for its card. */
export function shortProblem(problems, device) {
  const [worst] = problems.filter((problem) => problem.device === device && problem.level in RANK).sort((a, b) => RANK[a.level] - RANK[b.level]);
  return worst ? { tone: worst.level, text: SHORT.find(([pattern]) => pattern.test(worst.text))?.[1] || "has a problem" } : null;
}
