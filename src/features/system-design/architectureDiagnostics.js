import { formatRps } from "./trafficSimulator.js";
import { getPrimitive } from "./primitives.js";

const TONE_RANK = { danger: 0, warning: 1, healthy: 2 };

/**
 * Collects every finding the simulation supports and headlines the most severe one. Within a tone the
 * historical priority order is kept, so a "danger" (an overloaded gateway) is never hidden behind a
 * "warning" (consumer lag) just because the warning check used to run first.
 * Returns { tone, message, findings, more }: `findings` lists every finding with the headline first and
 * `more` counts the findings the headline does not show.
 */
export function deriveArchitectureDiagnostic(nodes = [], simulation = null, edges = []) {
  if (!simulation || !nodes.length) return null;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const diagnostics = simulation.diagnostics || {};
  const found = []; // { tone, message, injected }
  const add = (tone, message, injected = false) => found.push({ tone, message, injected });

  const rateLimit = diagnostics.rateLimitWarnings?.[0];
  if (rateLimit) add("danger", "⚠ " + (rateLimit.statusCode || 429) + " Too Many Requests: " + rateLimit.nodeLabel + " received " + formatRps(rateLimit.incomingRps) + "/s against a " + formatRps(rateLimit.capacityRps) + "/s limit — " + formatRps(rateLimit.rejectedRps) + " requests/s rejected. Add quota-aware backoff or reduce outbound demand.");

  const stampede = diagnostics.cacheStampedes?.[0];
  if (stampede) {
    const backing = edges.filter((edge) => edge.from === stampede.nodeId)
      .map((edge) => byId.get(edge.to))
      .find((node) => node && (node.kind === "sql" || node.kind === "nosql"));
    const database = backing?.label || "Primary DB";
    const cacheName = stampede.nodeLabel || "Redis Cache";
    add("danger", `⚠ Cache Stampede: ${cacheName} is ${byId.get(stampede.nodeId)?.health === "down" ? "down" : "overloaded"} — 100% of traffic (${formatRps(stampede.incomingRps)}/s) hitting ${database}!`);
  }

  const queueLag = diagnostics.queueLags?.[0];
  if (queueLag) {
    const consumers = queueLag.consumerNames?.join(", ") || "downstream consumers";
    add("warning", `⚠ Consumer Lag: ${consumers} is down/slow — messages accumulating in ${queueLag.nodeLabel || "the queue"}.`);
  }

  const cycle = diagnostics.cycles?.[0];
  if (cycle) add("warning", `⚠ Circular dependency detected between ${cycle.labels.slice(0, -1).join(" and ")}.`);
  const depthWarning = diagnostics.depthWarnings?.[0];
  if (depthWarning) add("warning", `⚠ ${depthWarning.message}`);

  if (diagnostics.noHealthyUpstreams) {
    const group = simulation.healthChecks?.find((item) => item.allTargetsDown);
    add("danger", `503 No Healthy Upstreams: ${group?.nodeLabel || "Load Balancer"} has no healthy downstream targets.`);
  }

  const failover = (simulation.healthChecks || []).find((group) => group.downTargets > 0 && group.healthyTargets > 0);
  if (failover) {
    const survivors = failover.targetIds.map((id) => simulation.nodes[id]).filter(Boolean);
    const overloaded = survivors.find((metrics) => metrics.status === "overloaded");
    const elevated = survivors.find((metrics) => metrics.status === "elevated");
    const down = failover.downTargetIds.map((id) => byId.get(id)?.label).filter(Boolean);
    if (overloaded) add("danger", `⚠ Failover Overload: ${down.join(", ") || failover.poolLabel} replica is down — surviving replicas absorbing ${formatRps(failover.redistributedRpsPerTarget)}/s each.`);
    else if (elevated) add("warning", `Failover Pressure: ${down.join(", ") || failover.poolLabel} replica is down — surviving replicas are elevated but remain within capacity.`);
    else add("warning", `Health Check Failover: ${down.join(", ") || failover.poolLabel} replica is down — traffic stays within the ${failover.poolLabel} replica pool.`);
  }

  const retry = diagnostics.retryEdges?.[0];
  if (retry) add("warning", `⚠ Retry Amplification: degraded dependency ${byId.get(retry.to)?.label || "downstream service"} adds 25% traffic (${formatRps(retry.amplifiedRps)}/s) to its calling edge.`);

  const failed = nodes.find((node) => simulation.nodes[node.id]?.status === "down");
  if (failed) add("danger", `Single Point of Failure: ${failed.label} is down — restore it or add healthy replicas.`, true);

  // Every overloaded node is reported, worst first. The headline names the worst one; the rest are counted.
  // Load sources (clients) are skipped: they generate the traffic, they are not a capacity limit of the design.
  const overloadedNodes = nodes
    .map((node) => ({ node, metrics: simulation.nodes[node.id] }))
    .filter(({ node, metrics }) => metrics && metrics.status === "overloaded" && !isLoadSource(node))
    .sort((a, b) => (b.metrics.utilization || 0) - (a.metrics.utilization || 0));
  for (const { node, metrics } of overloadedNodes) {
    const fix = node.kind === "sql" || node.kind === "nosql" ? "Add read replicas, cache reads, or increase database capacity"
      : node.kind === "redis" ? "Increase cache replicas or capacity"
        : "increase replicas or capacity";
    add("danger", `Bottleneck: ${node.label} at ${Number.isFinite(metrics.utilization) ? Math.round(metrics.utilization * 100) : "∞"}% load (${formatRps(metrics.incomingRps)} / ${formatRps(nodeCapacityForDiagnostic(node))} RPS, p95: ${metrics.p95Ms ?? "—"}ms) — ${fix}.`);
  }

  const singlePoint = nodes
    .map((node) => ({ node, metrics: simulation.nodes[node.id] }))
    .filter(({ node, metrics }) => metrics?.incomingRps > 0 && metrics.status !== "down" && Number(node.replicas) <= 1 && node.kind !== "client")
    .sort((a, b) => b.metrics.incomingRps - a.metrics.incomingRps)[0];
  if (singlePoint) add("warning", `Single Point of Failure: ${singlePoint.node.label} has ${singlePoint.node.replicas} replica under ${formatRps(singlePoint.metrics.incomingRps)}/s load — add a replica.`);

  if (found.length) {
    // A node the user set to "down" is the scenario being tested, not a result of it, so it ranks after the
    // consequences it causes (consumer lag, failover overload) but still headlines when it is the only finding.
    // Array.prototype.sort is stable, so the priority order above is preserved within each rank.
    const rank = (item) => TONE_RANK[item.tone] + (item.injected ? 10 : 0);
    const findings = [...found].sort((a, b) => rank(a) - rank(b));
    return { tone: findings[0].tone, message: findings[0].message, findings, more: findings.length - 1 };
  }

  const cacheNodes = nodes.filter((node) => node.kind === "redis" || node.kind === "cdn" || node.cache || getPrimitive(node.kind)?.cache);
  const hit = cacheNodes.reduce((sum, node) => sum + (simulation.nodes[node.id]?.shieldedRps || 0), 0);
  const incoming = cacheNodes.reduce((sum, node) => sum + (simulation.nodes[node.id]?.incomingRps || 0), 0);
  const shield = incoming ? Math.round((hit / incoming) * 100) : 0;
  const p95 = Math.max(0, ...nodes.map((node) => simulation.nodes[node.id]?.p95Ms || 0));
  const healthy = { tone: "healthy", message: `System Healthy · End-to-End p95: ${Math.round(p95)}ms · Cache shielding ${shield}% of reads.` };
  return { ...healthy, findings: [healthy], more: 0 };
}

function isLoadSource(node) {
  return node?.kind === "client";
}

function nodeCapacityForDiagnostic(node) {
  return Math.max(0, Number(node.replicas) || 0) * Math.max(0, Number(node.capacityPerReplica) || 0);
}
