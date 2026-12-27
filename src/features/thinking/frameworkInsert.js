/**
 * Adds a framework (zones + starter cards + chain edges) to a board without touching anything already there.
 * Placement reuses the model's `findFreeRect`, which treats existing clusters and cards as obstacles, so adding a
 * second framework, or one onto a busy board, never lands on top of existing nodes.
 */
import { addCard, addCluster, addEdge, assignClusters, findFreeRect, insertMindMap } from "./thinkingModel.js";
import { CARD_SLOT, frameworkById, layoutFramework } from "./frameworksData.js";

/**
 * @param board     current board
 * @param framework a framework object or its id
 * @param x, y      preferred top-left in world coordinates
 * @returns `{ board, cardIds, clusterIds, rect }`; the board is returned unchanged for an unknown framework.
 *          A mind map framework also returns `mindMapId` and `rootId` so the view can select the new root.
 */
export function insertFramework(board, framework, x, y, now = Date.now()) {
  const fw = typeof framework === "string" ? frameworkById(framework) : framework;
  if (!fw) return { board, cardIds: [], clusterIds: [], rect: null };
  if (fw.kind === "mindmap") {
    const placed = insertMindMap(board, x, y, now);
    return { board: placed.board, cardIds: [], clusterIds: [], rect: placed.rect, mindMapId: placed.map.id, rootId: placed.map.nodes[0].id };
  }
  const layout = layoutFramework(fw);
  const free = findFreeRect(board, x, y, layout.width, layout.height);

  let next = board;
  const clusterIds = [];
  for (const zone of layout.zones) {
    const added = addCluster(next, { x: free.x + zone.x, y: free.y + zone.y, width: zone.width, height: zone.height, title: zone.title, color: zone.color }, now);
    next = added.board;
    clusterIds.push(added.cluster.id);
  }
  const idByKey = new Map();
  for (const spec of layout.cards) {
    const added = addCard(next, { type: spec.type, hint: spec.hint, height: CARD_SLOT, x: free.x + spec.x, y: free.y + spec.y, avoidOverlap: false }, now);
    next = added.board;
    idByKey.set(spec.key, added.card.id);
  }
  for (const [from, to, label] of layout.edges) {
    if (idByKey.has(from) && idByKey.has(to)) next = addEdge(next, idByKey.get(from), idByKey.get(to), label, now).board;
  }
  next = assignClusters(next);
  return { board: next, cardIds: [...idByKey.values()], clusterIds, rect: { x: free.x, y: free.y, width: layout.width, height: layout.height } };
}
