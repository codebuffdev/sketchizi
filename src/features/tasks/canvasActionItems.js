/**
 * Turns the labelled architecture nodes on a canvas into task suggestions.
 * Works on raw Excalidraw scene elements; deleted elements, arrows, frames and
 * unlabelled shapes are ignored. Deterministic: reading order (top to bottom,
 * then left to right), capped so a huge diagram can't flood the list.
 */

export const MAX_ACTION_ITEMS = 12;

const DATA_STORE = /(database|\bdb\b|postgres|mysql|rds|dynamo|redis|cache|mongo|aurora|s3|bucket|storage|warehouse)/i;
const MESSAGING = /(queue|sqs|sns|kafka|stream|pubsub|pub\/sub|rabbit|event ?bus|kinesis)/i;
const EDGE_INFRA = /(gateway|load ?balancer|\blb\b|cdn|ingress|dns|route ?53|proxy|firewall|vpc|subnet)/i;
const SKIP_TYPES = new Set(["arrow", "line", "text", "freedraw", "frame", "magicframe", "image", "embeddable", "iframe"]);

function nodeType(element) {
  const c = element.customData || {};
  const resource = c.awsResource || c.kubernetesResource || c.networkingResource;
  const raw = resource?.service || resource?.resourceType || resource?.definitionId;
  return String(raw || element.type || "node").slice(0, 80);
}

function nodeLabel(element, textByContainer) {
  const parts = (textByContainer.get(element.id) || []).map((t) => String(t.text || "").trim()).filter(Boolean);
  const direct = String(element.text || element.label?.text || "").trim();
  return [...new Set([direct, ...parts].filter(Boolean))].join(" / ").replace(/\s+/g, " ").slice(0, 120);
}

function verbFor(label, type) {
  const haystack = `${label} ${type}`;
  if (DATA_STORE.test(haystack)) return { verb: "Provision", priority: 1 };
  if (EDGE_INFRA.test(haystack)) return { verb: "Set up", priority: 1 };
  if (MESSAGING.test(haystack)) return { verb: "Configure", priority: 2 };
  return { verb: "Implement", priority: 2 };
}

/**
 * @param {Array} elements Excalidraw scene elements
 * @param {{tabId: string, existing?: Array}} options existing tasks are used to skip nodes already tracked
 * @returns {Array<{title, priority, tag, linkedCanvas}>}
 */
export function extractCanvasActionItems(elements, { tabId = "", existing = [] } = {}) {
  const live = (Array.isArray(elements) ? elements : []).filter((e) => e && !e.isDeleted && typeof e.id === "string");
  const textByContainer = new Map();
  for (const el of live) {
    if (el.type !== "text" || !el.containerId) continue;
    const list = textByContainer.get(el.containerId) || [];
    list.push(el);
    textByContainer.set(el.containerId, list);
  }
  const tracked = new Set(existing.filter((t) => t.linkedCanvas).map((t) => `${t.linkedCanvas.tab}::${t.linkedCanvas.node.toLowerCase()}`));
  const seen = new Set();
  const items = [];
  const nodes = live
    .filter((el) => !SKIP_TYPES.has(el.type) && !el.customData?.sketchiziPagePaper)
    .sort((a, b) => (Math.round((a.y || 0) / 40) - Math.round((b.y || 0) / 40)) || ((a.x || 0) - (b.x || 0)));
  for (const el of nodes) {
    const label = nodeLabel(el, textByContainer);
    if (!label) continue;
    const key = `${tabId}::${label.toLowerCase()}`;
    if (seen.has(key) || tracked.has(key)) continue;
    seen.add(key);
    const type = nodeType(el);
    const { verb, priority } = verbFor(label, type);
    items.push({ title: `${verb} ${label}`.slice(0, 200), priority, tag: "architecture", linkedCanvas: { tab: tabId, node: label, type } });
    if (items.length >= MAX_ACTION_ITEMS) break;
  }
  return items;
}
