// The Excalidraw drawing of GitHub Actions workflows: a box for each, a card that says when it starts, and its jobs from
// left to right with their steps. No DOM; everything comes from the model.
import { BOX_PADDING, layoutDiagram } from "../devops/diagramLayout.js";
import { INK, MUTED, TONES, arrowPart, boxPart, cardPart, fitText, measureText, textPart } from "../devops/diagramParts.js";
import { matrixWords } from "./workflowModel.js";
import { workflowTour } from "./workflowTour.js";

const HEADER = 124;
const LINE = 17.5; // of a line 14 pixels tall
const WIDEST = 380;
const MOST_LINES = 9;
const plural = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;

/** Kind of card: its tone, what it is called, and the picture on its tile. */
const KINDS = {
  start: ["entry", "When it runs", '<path d="M13 3.500 6 13h5l-1 7.500L17.500 10.500H12z"/>'],
  check: ["workload", "Checks", '<path d="M9 4h6M10 4v5.500L5.500 18a1.500 1.500 0 0 0 1.300 2.200h10.400a1.500 1.500 0 0 0 1.300-2.200L14 9.500V4M7.800 14.500h8.400"/>'],
  build: ["config", "Build", '<path d="m12 4 7 4v8l-7 4-7-4V8zM5.200 8.200 12 12l6.800-3.800M12 12v7.800"/>'],
  deploy: ["storage", "Deploy", '<path d="M12 15V4.500M7.500 8.500 12 4l4.500 4.500M5 14v4.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V14"/>'],
  call: ["service", "Runs a workflow", '<rect x="4" y="4.500" width="7" height="6" rx="1.500"/><rect x="13" y="13.500" width="7" height="6" rx="1.500"/><path d="M7.500 10.500v3a3 3 0 0 0 3 3H13"/>'],
  work: ["workload", "Job", '<path d="m5 8 4 4-4 4M12 16.500h7"/>'],
  environment: ["other", "Environment", '<circle cx="12" cy="12" r="7.500"/><path d="M4.500 12h15M12 4.500c4.500 4.500 4.500 10.500 0 15M12 4.500c-4.500 4.500-4.500 10.500 0 15"/>'],
  workflow: ["workload", "Workflow", '<circle cx="6.500" cy="6.500" r="2.500"/><circle cx="17.500" cy="12" r="2.500"/><circle cx="6.500" cy="17.500" r="2.500"/><path d="M9 6.500h2.500a2 2 0 0 1 2 2v1.500a2 2 0 0 0 1.500 2M9 17.500h2.500a2 2 0 0 0 2-2V14a2 2 0 0 1 1.500-2"/>'],
};
const tile = (kind) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round"><rect width="24" height="24" rx="5" fill="${TONES[KINDS[kind][0]][0]}" stroke="none"/>${KINDS[kind][2]}</svg>`)}`;
export const jobIcon = (kind) => tile(kind);
export const jobKind = (kind) => KINDS[kind][1];

/** The facts of a job that are worth a line, without its steps. */
export const jobFacts = (job) => [[job.runner.includes("${{") ? "" : job.runner, matrixWords(job.matrix)].filter(Boolean).join(" · "), job.condition, job.services.length ? `With ${job.services.join(", ")}` : ""].filter(Boolean);

function jobLines(job) {
  if (job.uses) return [...jobFacts(job), job.uses];
  const facts = jobFacts(job);
  const steps = job.steps.map((step) => `${step.label}. ${step.words}`);
  const room = Math.max(3, MOST_LINES - facts.length);
  return [...facts, ...(steps.length > room ? [...steps.slice(0, room - 1), `+${steps.length - room + 1} more steps`] : steps)];
}

/** The whole drawing: `{ skeleton, ties, icons }`, as buildTerraformScene gives them. */
export function buildWorkflowScene(model, { newId = () => Math.random().toString(36).slice(2, 13), measure = measureText, grow = null } = {}) {
  const { workflows } = model;
  const run = newId();
  const cards = [];
  workflows.forEach((workflow) => {
    cards.push({ id: workflow.id, box: workflow.id, column: 0, kind: "start", about: KINDS.start[1], title: workflow.triggers.length === 1 ? "Trigger" : plural(workflow.triggers.length, "trigger"), lines: workflow.triggers.flatMap((trigger) => [trigger.words, ...trigger.details]).slice(0, MOST_LINES), address: workflow.name });
    workflow.jobs.forEach((job) => {
      cards.push({ id: job.id, box: workflow.id, column: 1 + job.depth, kind: job.kind, about: [KINDS[job.kind][1], job.matrix.runs > 1 ? `${job.matrix.runs}×` : ""].filter(Boolean).join(" · "), title: job.name, lines: jobLines(job), address: job.key });
      if (job.environment?.name) cards.push({ id: `${job.id}:environment`, box: workflow.id, column: 1 + job.depth, under: job.id, kind: "environment", about: "Environment", title: job.environment.name.replace(/\$\{\{\s*|\s*\}\}/g, ""), lines: job.environment.url ? [job.environment.url.replace(/^https?:\/\//, "")] : [], address: job.environment.name });
    });
  });
  const links = [
    ...model.links.filter((link) => !link.implied),
    ...cards.filter((card) => card.under).map((card) => ({ from: card.under, to: card.id, kind: "environment" })),
  ];
  const spec = (card) => ({
    id: card.id, column: card.column, under: card.under, height: Math.round(66 + card.lines.length * LINE + (card.lines.length ? 6 : 0)),
    width: Math.min(WIDEST, Math.ceil(Math.max(measure(card.title, 20) + 58, measure(card.about, 14) + 58, ...card.lines.map((line) => measure(line, 14)))) + 14 + 20),
  });
  const boxes = workflows.map((workflow) => ({ id: workflow.id, header: HEADER, cards: cards.filter((card) => card.box === workflow.id).map(spec) }));
  const plan = layoutDiagram(boxes, links, { left: 80, top: 80, grow });

  const icons = new Map();
  const picture = (kind) => { if (!icons.has(kind)) icons.set(kind, `gha-icon-${run}-${kind}`); return icons.get(kind); };
  const skeleton = [];
  const add = (element, data = {}) => skeleton.push({ roughness: 0, ...element, customData: { workflowDiagram: true, ...data } });
  const image = (x, y, size, kind, extra = {}) => ({ type: "image", x, y, width: size, height: size, fileId: picture(kind), status: "saved", scale: [1, 1], ...extra });
  const elementIds = new Map(cards.map((card, index) => [card.id, `gha-${run}-card-${index}`]));
  const tour = workflowTour(model).map((step) => ({ ...step, show: step.show.map((id) => elementIds.get(id)), links: step.links.map((pair) => pair.map((id) => elementIds.get(id))) }));

  workflows.forEach((workflow, index) => {
    const rect = plan.boxes.get(workflow.id);
    add(boxPart(rect, "#64748b"), index === 0 && tour.length ? { tour } : {});
    add(image(rect.x + BOX_PADDING, rect.y + 24, 40, "workflow"));
    add(textPart(rect.x + 90, rect.y + 16, fitText(workflow.name, 26, rect.width - 126, measure), 26, INK));
    const about = ["GitHub Actions", workflow.file.replace(/^.*\//, "") === workflow.name ? "" : workflow.file, plural(workflow.jobs.length, "job")];
    add(textPart(rect.x + 90, rect.y + 48, fitText(about.filter(Boolean).join(" · "), 14, rect.width - 110, measure), 14, MUTED));
    const used = [...new Set(workflow.jobs.map((job) => job.depth))].sort((a, b) => a - b);
    if (used.length > 1) used.forEach((depth) => { const { column } = plan.cards.get(workflow.jobs.find((job) => job.depth === depth).id); add(textPart(plan.columns[column] + 2, rect.y + HEADER - 30, depth ? "Then" : "First", 15, MUTED)); });
  });

  const kinds = new Map(cards.map((card) => [card.id, card.kind]));
  const ties = [];
  links.forEach((link, index) => {
    if (!plan.paths[index]) return;
    const id = `gha-${run}-arrow-${index}`;
    add(arrowPart(id, plan.paths[index], TONES[KINDS[kinds.get(link.from)][0]][0], { dashed: ["call", "after", "environment"].includes(link.kind) }));
    ties.push({ id, from: elementIds.get(link.from), to: elementIds.get(link.to) });
  });
  cards.forEach((card) => {
    const rect = plan.cards.get(card.id);
    const [tone] = KINDS[card.kind];
    const id = elementIds.get(card.id);
    const groupIds = [`${id}-group`];
    const textX = rect.x + 14 + 46 + 12;
    const room = rect.x + rect.width - 12 - textX;
    add(cardPart(rect, tone, { id, groupIds }), { workflowPart: card.address });
    add(image(rect.x + 14, rect.y + 10, 46, card.kind, { groupIds }));
    add(textPart(textX, rect.y + 9, fitText(card.about, 14, room, measure), 14, TONES[tone][0], { groupIds }));
    add(textPart(textX, rect.y + 28, fitText(card.title, 20, room, measure), 20, INK, { groupIds }));
    if (card.lines.length) add(textPart(rect.x + 16, rect.y + 64, card.lines.map((line) => fitText(line, 14, rect.width - 30, measure)).join("\n"), 14, MUTED, { groupIds }));
  });
  return { skeleton, ties, cardIds: elementIds, icons: [...icons].map(([kind, fileId]) => ({ src: tile(kind), fileId })) };
}
