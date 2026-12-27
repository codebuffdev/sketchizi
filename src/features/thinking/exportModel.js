/**
 * What the "Send to" preview modal shows, built live from the board. Pure; the modal only renders it.
 *
 * Todo: hypotheses and insights become tasks, plus questions that are still open (no insight or hypothesis linked).
 * Outline: the existing Markdown outline (clusters, then card types), unchanged.
 */
import { SEMANTIC_TYPES, cardsToTaskInputs, isUnfilled, parseBody, toMarkdownOutline, unresolvedQuestions } from "./thinkingModel.js";

export { toMarkdownOutline };

const TODO_GROUPS = [
  { type: "hypothesis", label: "Hypotheses to test" },
  { type: "insight", label: "Insights to act on" },
  { type: "question", label: "Open questions to answer" },
];

const cardLabel = (card) => card.title.trim() || card.body.split("\n").find((line) => line.trim())?.trim() || "Untitled";

/** `[{ type, label, items: [{ id, text, card }] }]`, empty groups omitted. */
export function buildTodoGroups(board) {
  const open = new Set(unresolvedQuestions(board).map((card) => card.id));
  return TODO_GROUPS
    .map((group) => ({
      ...group,
      color: SEMANTIC_TYPES[group.type].color,
      items: board.cards
        .filter((card) => card.type === group.type && !isUnfilled(card) && (group.type !== "question" || open.has(card.id)))
        .map((card) => ({ id: card.id, text: cardLabel(card), card })),
    }))
    .filter((group) => group.items.length > 0);
}

/** Markdown checklist for the ticked items, grouped the same way the preview is. */
export function todoChecklistMarkdown(groups, checkedIds) {
  const chosen = checkedIds instanceof Set ? checkedIds : new Set(checkedIds);
  const lines = [];
  for (const group of groups) {
    const items = group.items.filter((item) => chosen.has(item.id));
    if (!items.length) continue;
    lines.push(`### ${group.label}`);
    for (const item of items) {
      const tags = item.card.tags.length ? ` ${item.card.tags.map((t) => `#${t}`).join(" ")}` : "";
      lines.push(`- [ ] ${item.text}${tags}`);
      parseBody(item.card.body).filter((line) => line.kind === "check" && !line.checked).forEach((line) => lines.push(`  - [ ] ${line.text.trim()}`));
    }
    lines.push("");
  }
  return lines.length ? `${lines.join("\n").trim()}\n` : "";
}

/** Task inputs for the Todo store from the ticked items (same shape as `cardsToTaskInputs`). */
export function tasksFromChecked(groups, checkedIds) {
  const chosen = checkedIds instanceof Set ? checkedIds : new Set(checkedIds);
  return cardsToTaskInputs(groups.flatMap((group) => group.items).filter((item) => chosen.has(item.id)).map((item) => item.card));
}
