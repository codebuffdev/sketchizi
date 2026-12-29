// The one-click fixes offered while traffic is being tested. A fix is { label, patches: [{ id, partial }] } or null.

import { HEALTHY_MAX } from "./trafficSimulator.js";

const MAX_COPIES = 500;
const list = (value) => (Array.isArray(value) ? value : [value]).filter(Boolean);

/** Enough copies for `rps` to fit comfortably. Null when copies are no answer (nothing to scale, or far too many needed). */
export function fixCopies(nodes, rps, atLeast = 1) {
  const patches = [];
  let added = 0;
  for (const node of list(nodes)) {
    const perCopy = Number(node.capacityPerReplica) || 0;
    const now = Math.max(0, Number(node.replicas) || 0);
    const wanted = Math.max(atLeast, perCopy > 0 ? Math.ceil(rps / (perCopy * HEALTHY_MAX) + 1e-9) : 0);
    if (wanted <= now || wanted > MAX_COPIES) continue;
    added += wanted - now;
    patches.push({ id: node.id, partial: { replicas: wanted } });
  }
  return patches.length ? { label: `Add ${added} ${added === 1 ? "copy" : "copies"}`, patches } : null;
}

const heal = (nodes, label) => {
  const patches = list(nodes).map((node) => ({ id: node.id, partial: { health: "healthy" } }));
  return patches.length ? { label, patches } : null;
};
export const turnOn = (nodes) => heal(nodes, "Turn it on");
export const setHealthy = (nodes) => heal(nodes, "Set it to healthy");
