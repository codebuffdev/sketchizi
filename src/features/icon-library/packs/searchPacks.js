// One search over every pack. Results are grouped by pack; the pack with the best match comes first (of two equal
// ones, where the icon stands further to the front: AWS for "lambda", Basic for "user"). Icons that only match a synonym are
// collected in one "Similar" group at the end.
// Pure (no DOM, no React).

import { rankIcons } from "../catalog/iconSearchIndex.js";
import { PACK_IDS, packLabel } from "./iconPacks.js";

const SIMILAR_LIMIT = 10;

/**
 * @param {Record<string, object[]>} packs
 * @param {string} query
 * @param {{ first?: string }} [options] the open pack: its results lead
 * @returns {{ id: string, label: string, icons: object[] }[]}
 */
export function searchPacks(packs, query, { first = "" } = {}) {
  const groups = [];
  const similar = [];
  PACK_IDS.forEach((id, order) => {
    const hits = rankIcons(packs[id] || [], query);
    const direct = hits.filter((hit) => !hit.similar);
    if (direct.length) groups.push({ id, label: packLabel(id), icons: direct.map((hit) => hit.icon), best: direct[0].score, place: direct[0].index, order });
    // A few of each pack, so one big pack does not fill the group.
    hits.filter((hit) => hit.similar).slice(0, 3).forEach((hit) => similar.push(hit));
  });
  groups.sort((a, b) => (b.id === first) - (a.id === first) || b.best - a.best || a.place - b.place || a.order - b.order);
  similar.sort((a, b) => b.score - a.score);
  if (similar.length) groups.push({ id: "similar", label: "Similar", icons: similar.slice(0, SIMILAR_LIMIT).map((hit) => hit.icon) });
  return groups.map(({ id, label, icons }) => ({ id, label, icons }));
}
