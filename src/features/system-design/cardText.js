// The one line under a card's name. Pure.

import { formatRps, nodeCapacity } from "./trafficSimulator.js";

/** Kinds that stand for something outside the design, where a number of copies means nothing. */
const NO_COPIES = new Set(["client", "dns", "cdn", "external-api"]);

const MAX_LINE = 25; // characters that fit on a card of the normal size

/**
 * Traffic running: how much arrives, how much fits when it is too much, else how long an answer takes.
 * Otherwise what the part is and how many copies run, or the Kubernetes / Compose facts in those views.
 */
export function cardLine({ node, mode = "canvas", facets, telemetry = null, simulate = false }) {
  if (node.health === "down") return { text: "Down", tone: "hot" };
  if (simulate && telemetry) {
    if (!(telemetry.incomingRps > 0)) return { text: "No traffic", tone: "" };
    const arrives = `${formatRps(telemetry.incomingRps)}/s`;
    if (telemetry.status === "overloaded") return { text: `${arrives} in, ${formatRps(nodeCapacity(node))}/s fits`, tone: "hot" };
    if (telemetry.lag) return { text: `${arrives}, piling up`, tone: "warm" };
    if (node.kind === "client" || telemetry.p95Ms == null) return { text: arrives, tone: "" };
    return { text: `${arrives} · ${telemetry.p95Ms} ms`, tone: "" };
  }
  if (mode !== "canvas") return { text: [facets.sub, facets.badge === "external" ? "" : facets.badge].filter(Boolean).join(" · "), tone: "" };
  const what = String(facets.sub || "");
  const copies = Number(node.replicas) || 0;
  const slow = node.health === "degraded" ? "Slow · " : "";
  if (NO_COPIES.has(node.kind) || copies === 1) return { text: slow + what, tone: slow ? "warm" : "" };
  const short = `${slow}${what.split(" · ")[0]} · ${copies} copies`;
  return { text: short.length > MAX_LINE ? `${slow}${copies} copies` : short, tone: slow ? "warm" : "" };
}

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
