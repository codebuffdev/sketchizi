// What a card says beside and under its name. Pure.

import { machineText } from "./machine.js";
import { getPrimitive } from "./primitives.js";
import { formatRps, nodeCapacity } from "./trafficSimulator.js";

/** Kinds that stand for something outside the design, where a number of copies means nothing. */
const NO_COPIES = new Set(["client", "dns", "cdn", "external-api"]);

/**
 * What the part does with traffic. Running: how much arrives, out of how much it can handle, and how long an answer takes.
 * Otherwise how much it handles, or the Kubernetes / Compose facts in those views.
 */
export function cardLine({ node, mode = "canvas", facets, telemetry = null, simulate = false }) {
  if (node.health === "down") return { text: "Down", tone: "hot" };
  const fits = formatRps(nodeCapacity(node));
  if (simulate && telemetry) {
    if (!(telemetry.incomingRps > 0)) return { text: "No traffic", tone: "" };
    const arrives = formatRps(telemetry.incomingRps);
    if (node.kind === "client") return { text: `Sends ${arrives}/s`, tone: "" };
    if (telemetry.status === "overloaded") return { text: `${arrives} of ${fits}/s · full`, tone: "hot" };
    if (telemetry.lag) return { text: `${arrives}/s, piling up`, tone: "warm" };
    return { text: `${arrives} of ${fits}/s${telemetry.p95Ms == null ? "" : ` · ${telemetry.p95Ms >= 10 ? Math.round(telemetry.p95Ms) : telemetry.p95Ms} ms`}`, tone: "" };
  }
  if (mode !== "canvas") return { text: [facets.sub, facets.badge === "external" ? "" : facets.badge].filter(Boolean).join(" · "), tone: "" };
  if (node.kind === "client") return { text: String(facets.sub || ""), tone: "" };
  return node.health === "degraded" ? { text: `Slow · handles ${fits}/s`, tone: "warm" } : { text: `Handles ${fits}/s`, tone: "" };
}

/** How many copies run, for the small mark beside the name. Empty where a number of copies means nothing. */
export function cardCopies(node) {
  const copies = Math.max(0, Number(node.replicas) || 0);
  return node.kind === "client" || (NO_COPIES.has(node.kind) && copies <= 1) ? "" : `×${copies}`;
}

/** The quiet last line: what a cache answers by itself and the machine of one copy, or what one copy handles when no machine is filled in. */
export function cardFacts(node) {
  if (node.kind === "client") return "";
  const cached = node.kind === "cdn" || node.kind === "redis" || getPrimitive(node.kind)?.cache;
  const machine = machineText(node.machine);
  return [
    cached ? `${Math.round((Number(node.cacheHitRate) || 0) * 100)}% hit` : "",
    machine || (Number(node.replicas) > 1 ? `${formatRps(node.capacityPerReplica)}/s each` : ""),
  ].filter(Boolean).join(" · ");
}

/** Parts that run in many places by themselves: a single one is not a weak spot. */
export const SPREAD_OUT = new Set(["dns", "cdn", "external-api", "object-storage", "cold-storage"]);

/**
 * Where a connector's name goes: beside its longest straight stretch, or nowhere when that is too short for it or another
 * connector (`routes`: every connector's points) runs through that spot, as where a line splits.
 */
export function edgeLabelPlace(points, text = "", routes = []) {
  let best = null;
  let at = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]; const b = points[i];
    const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    if (!best || length > best.length) { at = i; best = { length, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, side: Math.abs(b.y - a.y) > Math.abs(b.x - a.x) ? "right" : "above" }; }
  }
  if (!best || best.length < (best.side === "above" ? text.length * 7 + 6 : 26)) return null;
  // Beside an upright stretch there has to be room before the line turns into the next card.
  const next = points[at + 1];
  if (best.side === "right" && next && next.x > points[at].x && next.x - points[at].x < text.length * 7 + 14) return null;
  const width = text.length * 7;
  const box = best.side === "right" ? [best.x + 8, best.y - 8, best.x + 8 + width, best.y + 8] : [best.x - width / 2, best.y - 18, best.x + width / 2, best.y - 4];
  const crossed = routes.some((route) => route !== points && route.slice(1).some((b, i) => {
    const a = route[i];
    return Math.min(a.x, b.x) < box[2] && Math.max(a.x, b.x) > box[0] && Math.min(a.y, b.y) < box[3] && Math.max(a.y, b.y) > box[1];
  }));
  return crossed ? null : best;
}
