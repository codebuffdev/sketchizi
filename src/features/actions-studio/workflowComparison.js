// What changed between two versions of the workflows, and both of them as one model to draw.
import { linkStatuses, mergeLinks, pairUp, statusOf } from "../devops/compare/comparison.js";
import { changeLines } from "../devops/compare/valueChanges.js";
import { actionOf, parseWorkflows } from "./workflowModel.js";

const list = (value) => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);
const label = (path) => path.filter((name, i) => !(i === 0 && name === "with")).join(".");
/** What tells a step apart from the others when it has changed: its name, the action whatever its version, or its first command. */
const stepKey = ({ raw }) => raw.id || raw.name || (actionOf(raw.uses) ? `${actionOf(raw.uses).owner}/${actionOf(raw.uses).name}` : raw.uses) || (typeof raw.run === "string" ? raw.run.trim().split("\n")[0] : JSON.stringify(raw));

function stepChanges(before, after) {
  const pairs = pairUp(before, after, stepKey);
  const notes = pairs.flatMap(({ before: old, after: now }) => {
    if (!old) return [{ sign: "+", text: `step: ${now.words}` }];
    if (!now) return [{ sign: "-", text: `step: ${old.words}` }];
    const [{ uses, ...past }, { uses: newUses, ...present }] = [old.raw, now.raw];
    const changes = changeLines(past, present, { label }).map(({ text }) => ({ sign: "~", text: `${now.words}: ${text}` }));
    if (uses !== newUses) changes.unshift({ sign: "~", text: actionOf(uses) && actionOf(newUses) ? `${actionOf(newUses).owner}/${actionOf(newUses).name}: ${actionOf(uses).version || "no version"} → ${actionOf(newUses).version || "no version"}` : `${now.words}: ${uses} → ${newUses}` });
    return changes;
  });
  const both = pairs.filter((pair) => pair.before && pair.after);
  const places = both.map((pair) => before.indexOf(pair.before));
  if (places.some((place, i) => i && place < places[i - 1])) notes.push({ sign: "~", text: "the steps run in another order" });
  return notes;
}
function jobChanges(before, after) {
  const rest = ({ raw }) => { const { steps: _steps, needs, ...own } = raw; return { ...own, ...(list(needs).length ? { "waits for": list(needs).map(String) } : {}) }; };
  return [...changeLines(rest(before), rest(after)), ...stepChanges(before.steps, after.steps)];
}
function startChanges(before, after) {
  const words = (workflow) => ({ "starts with": workflow.triggers.map((trigger) => [trigger.words, ...trigger.details].join(", ")) });
  const rest = ({ raw }) => { const { jobs: _jobs, on: _on, ...own } = raw; return own; };
  const starts = changeLines(words(before), words(after));
  return [...(starts.length ? starts : changeLines({ on: before.raw.on ?? null }, { on: after.raw.on ?? null })), ...changeLines(rest(before), rest(after))];
}

export function compareWorkflows(oldText, newText) {
  const [old, now] = [parseWorkflows(oldText), parseWorkflows(newText)];
  for (const [which, model] of [["old", old], ["new", now]]) {
    if (model.errors.length) return { error: `The ${which} version, line ${model.errors[0].line + 1}: ${model.errors[0].message}` };
    if (!model.jobs.length) return { error: `The ${which} version has no workflow with jobs.` };
  }
  // One file against one file is the same workflow, whatever its name.
  const single = old.workflows.length === 1 && now.workflows.length === 1;
  const keyOf = (workflow) => (single ? "" : workflow.file.split("/").pop() || workflow.name);
  const cards = new Map();
  const items = [];
  const drawnId = new Map(); // id in the old version → id in the drawing
  let same = 0;
  const note = (status, item) => { cards.set(item.card, status); if (status === "same") same += 1; else items.push({ status, ...item }); };
  let next = now.workflows.length;
  const workflows = pairUp(old.workflows, now.workflows, keyOf).map((pair) => {
    const { before, after } = pair;
    const index = after ? after.index : next++;
    const id = `${index}:start`;
    if (before) drawnId.set(before.id, id);
    const drawn = after || before;
    const notes = before && after ? startChanges(before, after) : [];
    note(statusOf(pair, notes), { kind: "workflow", name: drawn.name, notes, card: id, line: after?.onLine ?? null, open: after ? id : null });
    const jobs = pairUp(before?.jobs || [], after?.jobs || [], (job) => job.key).map((entry) => {
      const [past, present] = [entry.before, entry.after];
      const job = { ...(present || past), id: `${index}:job:${entry.key}`, workflow: index };
      if (past) drawnId.set(past.id, job.id);
      const changes = past && present ? jobChanges(past, present) : [];
      note(statusOf(entry, changes), { kind: "job", name: job.name, notes: changes, card: job.id, line: present?.line ?? null, open: present ? job.id : null });
      const place = job.environment?.name;
      if (place) cards.set(`${job.id}:environment`, !past || (present && past.environment?.name !== place) ? "added" : !present ? "removed" : "same");
      return { ...job, needs: [...new Set([...(present?.needs || []), ...(past?.needs || [])])] };
    });
    // The columns again, now that jobs of both versions stand together.
    const byKey = new Map(jobs.map((job) => [job.key, job]));
    const depths = new Map();
    const depth = (job, path) => {
      if (depths.has(job.key)) return depths.get(job.key);
      const own = Math.max(0, ...job.needs.filter((key) => byKey.has(key) && !path.includes(key) && key !== job.key).map((key) => depth(byKey.get(key), [...path, job.key]) + 1));
      depths.set(job.key, own);
      return own;
    };
    jobs.forEach((job) => { job.depth = depth(job, [job.key]); });
    return { ...drawn, id, index, jobs };
  });
  const past = old.links.filter((link) => !link.implied).map((link) => ({ ...link, from: drawnId.get(link.from), to: drawnId.get(link.to) }));
  const known = new Set(old.links.map((link) => `${drawnId.get(link.from)}>${drawnId.get(link.to)}`));
  const present = new Set(now.links.map((link) => `${link.from}>${link.to}`));
  const links = mergeLinks(past, now.links.filter((link) => !link.implied))
    .map((link) => (link.status === "added" && known.has(`${link.from}>${link.to}`) ? { ...link, status: "same" } : link))
    // A job that waits for another one now has lost only its arrow from the start; the new arrow says that already.
    .filter((link) => link.status !== "removed" || (!present.has(`${link.from}>${link.to}`) && !(link.kind === "start" && cards.get(link.to) !== "removed")));
  return { model: { workflows, jobs: workflows.flatMap((workflow) => workflow.jobs), links, errors: [] }, items, cards, links: linkStatuses(links), same };
}
