/**
 * Per-item three-way merge for the task board ({ tasks, edges }).
 *
 * The remote store used to be overwritten wholesale by whichever device synced last. Merging by id against
 * the last synced snapshot (`base`) keeps edits from both devices:
 *   changed on one side only      -> that side
 *   changed on both sides         -> newest `updatedAt`, ties go to this device
 *   deleted on one side, untouched on the other -> deleted
 *   deleted on one side, edited on the other    -> kept (an edit beats a delete)
 * With no base (first sync) nothing counts as deleted: the union is kept.
 */
const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stable(value[k])}`).join(",")}}`;
  return JSON.stringify(value);
};
const same = (a, b) => stable(a) === stable(b);
const stamp = (item) => {
  const raw = item?.updatedAt ?? item?.modifiedAt ?? 0;
  const n = typeof raw === "number" ? raw : Date.parse(raw);
  return Number.isFinite(n) ? n : 0;
};
const mapById = (list) => new Map((Array.isArray(list) ? list : []).filter((item) => item && item.id !== undefined).map((item) => [item.id, item]));

/**
 * The remote order, with what only this device has put after its neighbour here. Two devices that each kept
 * their own order would take turns saving it back.
 */
function commonOrder(local, remote) {
  const known = new Set(remote);
  const order = [...remote];
  local.forEach((id, index) => {
    if (known.has(id)) return;
    order.splice(index ? order.indexOf(local[index - 1]) + 1 : 0, 0, id);
    known.add(id);
  });
  return order;
}

export function mergeCollection({ base, local, remote }) {
  const hasBase = Array.isArray(base);
  const b = mapById(base);
  const l = mapById(local);
  const r = mapById(remote);
  const out = [];
  const stats = { contested: 0, deleted: 0, fromRemote: 0, fromLocal: 0 };
  const ids = commonOrder([...l.keys()], [...r.keys()]);
  for (const id of ids) {
    const lv = l.get(id); const rv = r.get(id); const bv = b.get(id);
    const inBase = hasBase && b.has(id);
    if (lv && rv) {
      if (same(lv, rv)) { out.push(lv); continue; }
      const lc = !inBase || !same(lv, bv);
      const rc = !inBase || !same(rv, bv);
      if (lc && !rc) { out.push(lv); stats.fromLocal += 1; continue; }
      if (rc && !lc) { out.push(rv); stats.fromRemote += 1; continue; }
      stats.contested += 1;
      if (stamp(rv) > stamp(lv)) { out.push(rv); stats.fromRemote += 1; } else { out.push(lv); stats.fromLocal += 1; }
      continue;
    }
    const only = lv || rv;
    const fromLocal = Boolean(lv);
    if (inBase && same(only, bv)) { stats.deleted += 1; continue; } // the other side deleted it, this side never touched it
    if (inBase) stats.contested += 1; // edited here, deleted there
    out.push(only);
    if (fromLocal) stats.fromLocal += 1; else stats.fromRemote += 1;
  }
  return { items: out, stats };
}

export function mergeTaskPayloads({ base = null, local, remote }) {
  const tasks = mergeCollection({ base: base?.tasks, local: local?.tasks, remote: remote?.tasks });
  const ids = new Set(tasks.items.map((task) => task.id));
  const edges = mergeCollection({ base: base?.edges, local: local?.edges, remote: remote?.edges });
  // An edge whose task disappeared would dangle.
  const liveEdges = edges.items.filter((edge) => ids.has(edge.from) && ids.has(edge.to));
  const merged = { tasks: tasks.items, edges: liveEdges };
  return {
    merged,
    stats: { tasks: tasks.stats, edges: edges.stats },
    changedLocal: !same({ tasks: local?.tasks || [], edges: local?.edges || [] }, merged),
    changedRemote: !same({ tasks: remote?.tasks || [], edges: remote?.edges || [] }, merged),
  };
}
