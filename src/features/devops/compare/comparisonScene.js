// Turns a studio's own diagram into one that shows what changed: green for new, red for gone, amber for changed with the
// differences written on the card, and everything else pale. Works on the finished drawing, so every studio looks the same.
import { MUTED, fitText, measureText, textPart } from "../diagramParts.js";
import { STATUS_WORDS, countChanges, countWords } from "./comparison.js";

/** Status: [line, fill]. */
export const STATUS_COLORS = Object.freeze({ added: ["#15803d", "#e7f8ec"], removed: ["#c81e1e", "#fdeeee"], changed: ["#b45309", "#fff4dc"], same: ["#94a3b8", "#f8fafc"] });
const SIGN_COLORS = { "+": STATUS_COLORS.added[0], "-": STATUS_COLORS.removed[0], "~": STATUS_COLORS.changed[0] };
const SIGNS = { "+": "+", "-": "−", "~": "~" };
const ORDER = ["same", "changed", "added", "removed"];
const MOST_NOTES = 7;
const MOST_OTHERS = 12;
const LINE = 20;
const WIDEST = 460;
const PALE = 55;

const shorten = (notes, most) => (notes.length > most ? [...notes.slice(0, most - 1), { sign: "", text: `and ${notes.length - most + 1} more changes` }] : notes);
const noteText = ({ sign, text }) => (sign ? `${SIGNS[sign]} ${text}` : text);
const sentence = ({ sign, text }) => `${sign === "+" ? "New: " : sign === "-" ? "Gone: " : ""}${text}.`;

function tourOf(comparison, idOf, restId) {
  const { items, links } = comparison;
  const nameOf = new Map(items.filter((item) => item.card).map((item) => [item.card, item.name]));
  const drawn = items.filter((item) => item.card && idOf(item.card));
  const steps = drawn.slice(0, 40).map((item) => {
    const mine = [...links].filter(([pair, status]) => status !== "same" && pair.split(">").includes(item.card));
    const others = [...new Set(mine.flatMap(([pair]) => pair.split(">")).filter((id) => id !== item.card))];
    const known = others.map((id) => nameOf.get(id)).filter(Boolean);
    const what = item.status === "added" ? "It is new." : item.status === "removed" ? "It is no longer there." : item.notes.slice(0, 8).map(sentence).join(" ");
    return {
      kicker: `${STATUS_WORDS[item.status]} · ${item.kind}`, title: item.name, text: [what, item.status !== "changed" && known.length ? `It changes together with ${known.slice(0, 4).join(", ")}.` : ""].filter(Boolean).join(" "),
      show: [item.card, ...others].map(idOf).filter(Boolean), links: mine.map(([pair]) => pair.split(">").map(idOf)).filter((pair) => pair.every(Boolean)),
    };
  });
  const rest = items.filter((item) => !item.card);
  return [
    { kicker: "Two versions", title: "What changed", text: `${countWords(comparison)}. What stayed the same is pale.`, show: drawn.map((item) => idOf(item.card)), links: [] },
    ...steps,
    ...(rest.length && restId ? [{ kicker: "Also changed", title: "Without a card of its own", text: rest.slice(0, 6).map((item) => `${STATUS_WORDS[item.status]}: ${item.kind} ${item.name}.`).join(" "), show: [restId], links: [] }] : []),
  ];
}

/** `build(model, { grow, … })` is the studio's own scene; the result has the same form: `{ skeleton, ties, icons, files }`. */
export function buildComparisonScene(build, comparison, { newId = () => Math.random().toString(36).slice(2, 13), measure = measureText } = {}) {
  const run = newId();
  const notes = new Map(comparison.items.filter((item) => item.card && item.status === "changed").map((item) => [item.card, shorten(item.notes, MOST_NOTES)]));
  // The card gets longer by the lines that say what changed, before anything is placed.
  const grow = new Map([...notes].map(([id, lines]) => [id, { height: 16 + lines.length * LINE, width: Math.min(WIDEST, Math.ceil(Math.max(...lines.map((line) => measure(noteText(line), 14)))) + 36) }]));
  const scene = build(comparison.model, { newId, measure, grow });
  const idOf = (card) => scene.cardIds.get(card);
  const cardOf = new Map([...scene.cardIds].map(([card, id]) => [id, card]));
  const statusOfCard = (card) => comparison.cards.get(card) || "same";
  // An arrow the comparison says nothing about, to a job's environment for example, goes with the card that came or went.
  const statusOfLink = (from, to) => comparison.links.get(`${from}>${to}`) || [from, to].map(statusOfCard).find((status) => status === "added" || status === "removed") || "same";
  const statusOfTie = new Map(scene.ties.map((tie) => [tie.id, statusOfLink(cardOf.get(tie.from), cardOf.get(tie.to))]));
  const groups = new Map(scene.skeleton.filter((element) => cardOf.has(element.id)).map((element) => [element.groupIds[0], cardOf.get(element.id)]));

  const extra = [];
  const labels = new Map(); // element id of a card → id of the label that sticks out above it
  const plain = { comparison: true };
  let painted = scene.skeleton.map((element) => {
    const own = { ...element, customData: plain };
    if (statusOfTie.has(element.id)) {
      const status = statusOfTie.get(element.id);
      return { ...own, strokeColor: STATUS_COLORS[status][0], ...(status === "same" ? { opacity: PALE } : { strokeWidth: 2.5 }), ...(status === "removed" ? { strokeStyle: "dashed" } : {}) };
    }
    const card = groups.get(element.groupIds?.[0]);
    if (card === undefined) return own;
    const status = statusOfCard(card);
    const [line, fill] = STATUS_COLORS[status];
    if (element.type === "line" || element.type === "arrow") return { ...own, strokeColor: line };
    if (!cardOf.has(element.id)) return status === "same" ? { ...own, opacity: PALE } : own;
    const { height = 0 } = grow.get(card) || {};
    if (status !== "same") {
      const word = STATUS_WORDS[status];
      const width = Math.ceil(measure(word, 14)) + 20;
      const x = element.x + element.width - width - 14;
      const { groupIds } = element;
      const label = `cmp-${run}-${extra.length}`;
      labels.set(element.id, label);
      extra.push({ id: label, type: "rectangle", x, y: element.y - 16, width, height: 23, strokeColor: line, backgroundColor: line, fillStyle: "solid", strokeWidth: 1, roughness: 0, roundness: { type: 3, value: 12 }, groupIds, customData: plain });
      extra.push({ ...textPart(x + 10, element.y - 14, word, 14, "#ffffff", { groupIds }), customData: plain });
      if (height) {
        extra.push({ type: "line", x: element.x, y: element.y + element.height, points: [[0, 0], [element.width, 0]], width: element.width, height: 0, strokeColor: line, strokeWidth: 1, opacity: 35, roughness: 0, groupIds, customData: plain });
        notes.get(card).forEach((note, i) => extra.push({ ...textPart(element.x + 16, element.y + element.height + 7 + i * LINE, fitText(noteText(note), 14, element.width - 30, measure), 14, SIGN_COLORS[note.sign] || MUTED, { groupIds }), customData: plain }));
      }
    }
    return { ...own, height: element.height + height, strokeColor: line, backgroundColor: fill, strokeWidth: status === "same" ? 1.5 : 2.5, ...(status === "same" ? { opacity: PALE } : {}), ...(status === "removed" ? { strokeStyle: "dashed" } : {}) };
  });
  // Arrows share their way for a stretch: what changed is drawn over what did not.
  const at = painted.flatMap((element, index) => (statusOfTie.has(element.id) ? [index] : []));
  const sorted = at.map((index) => painted[index]).sort((a, b) => ORDER.indexOf(statusOfTie.get(a.id)) - ORDER.indexOf(statusOfTie.get(b.id)));
  at.forEach((index, i) => { painted[index] = sorted[i]; });

  // Below the drawing: what the colours mean, and what changed without having a card.
  const boxes = painted.filter((element) => element.type === "rectangle");
  const left = Math.min(80, ...boxes.map((element) => element.x));
  let y = Math.max(80, ...boxes.map((element) => element.y + element.height)) + 28;
  let x = left;
  const counts = { ...countChanges(comparison), same: comparison.same };
  ["added", "removed", "changed", "same"].filter((status) => counts[status]).forEach((status) => {
    const [line, fill] = STATUS_COLORS[status];
    const words = `${counts[status]} ${STATUS_WORDS[status].toLowerCase()}`;
    extra.push({ type: "rectangle", x, y, width: 26, height: 18, strokeColor: line, backgroundColor: fill, fillStyle: "solid", strokeWidth: 2, roughness: 0, strokeStyle: status === "removed" ? "dashed" : "solid", roundness: { type: 3, value: 5 }, customData: plain });
    extra.push({ ...textPart(x + 34, y - 1, words, 16, status === "same" ? MUTED : line), customData: plain });
    x += 34 + Math.ceil(measure(words, 16)) + 28;
  });
  const rest = comparison.items.filter((item) => !item.card);
  const restId = rest.length ? `cmp-${run}-rest` : null;
  if (rest.length) {
    y += 44;
    extra.push({ ...textPart(left, y, boxes.length ? "Also changed, without a card of its own" : "What changed", 18, MUTED), id: restId, customData: plain });
    y += 30;
    rest.slice(0, MOST_OTHERS).forEach((item) => {
      extra.push({ ...textPart(left, y, `${STATUS_WORDS[item.status]}: ${item.kind} ${item.name}`, 16, STATUS_COLORS[item.status][0]), customData: plain });
      y += 24;
      if (item.status === "changed") shorten(item.notes, 4).forEach((note) => { extra.push({ ...textPart(left + 22, y, fitText(noteText(note), 14, 720, measure), 14, SIGN_COLORS[note.sign] || MUTED), customData: plain }); y += LINE; });
    });
    if (rest.length > MOST_OTHERS) extra.push({ ...textPart(left, y, `and ${rest.length - MOST_OTHERS} more`, 14, MUTED), customData: plain });
  }
  const tour = tourOf(comparison, idOf, restId).map((step) => ({ ...step, show: [...step.show, ...step.show.map((id) => labels.get(id)).filter(Boolean)] }));
  const frame = painted.findIndex((element) => element.type === "rectangle" && !groups.has(element.groupIds?.[0]));
  if (frame >= 0) painted = painted.map((element, index) => (index === frame ? { ...element, customData: { ...plain, tour } } : element));
  return { skeleton: [...painted, ...extra], ties: scene.ties, icons: scene.icons || [], files: scene.files || [] };
}
