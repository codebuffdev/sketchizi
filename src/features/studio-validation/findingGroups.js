// The same problem in fourteen containers is one thing to read, with fourteen places. Pure: findings in, groups out.

const LEADING_NAME = /^(Container|Service) ['"]([^'"]*)['"] /;
/** Findings that differ only in a port or an image are the same problem. */
const SAME = [[/publishes host port "[^"]*"/, "publishes a host port"], [/uses image "[^"]*" without/, "uses an image without"], [/^Image '[^']*' (uses|has)/, "Image $1"]];

/** `findings` from normalizeStudioDiagnostics(): `[{ id, severity, message, remediation, places: [{ resource, details }] }]`, in the same order. */
export function groupFindings(findings) {
  const groups = new Map();
  for (const finding of findings) {
    const shared = SAME.reduce((text, [pattern, words]) => text.replace(pattern, words), finding.message.replace(LEADING_NAME, "$1 "));
    const key = `${finding.severity}:${shared}`;
    if (!groups.has(key)) groups.set(key, { id: key, severity: finding.severity, message: finding.message, shared, remediation: finding.remediation, places: [], count: 0 });
    const group = groups.get(key);
    group.count += 1;
    const detail = finding.message.match(LEADING_NAME)?.[2] || "";
    const place = group.places.find((entry) => entry.resource === finding.resource);
    if (place) { if (detail && !place.details.includes(detail)) place.details.push(detail); }
    else if (finding.resource) group.places.push({ resource: finding.resource, details: detail ? [detail] : [] });
  }
  return [...groups.values()].map(({ shared, count, ...group }) => ({ ...group, message: count > 1 ? shared : group.message }));
}

/** What the tab shows: how many problems there are, and the worst kind. Tips are not problems. */
export function summarizeGroups(groups) {
  const problems = groups.filter((group) => group.severity !== "info");
  return { count: problems.length, severity: problems.some((group) => group.severity === "error") ? "error" : problems.length ? "warning" : "ok" };
}

/** The worst finding of each resource: Map "Deployment/web" → "error" | "warning". */
export function worstByResource(findings) {
  const worst = new Map();
  for (const { resource, severity } of findings) {
    if (severity === "error" || (severity === "warning" && !worst.has(resource))) worst.set(resource, severity);
  }
  return worst;
}
