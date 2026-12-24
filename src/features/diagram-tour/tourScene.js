// Finds the diagrams on a canvas that can be walked through, and what a step shows there now. Reads only: a tour never
// changes the drawing. Database and Compose diagrams carry their steps on their frame; the ones of a Kubernetes diagram
// are made from the manifests on its cards.

/** Sent to the window to start the tour of the diagram in view. */
export const TOUR_EVENT = "sketchizi:diagram-tour";

const live = (elements) => elements.filter((element) => !element.isDeleted);
const manifestOf = (element) => element.customData?.kubernetesManifestResource || element.customData?.kubernetesPracticeResource || null;
const isFrame = (element) => element.type === "rectangle" && String(element.id).startsWith("k8s-box-");

/** `[{ id, frame, kind }]`, one for each diagram: `frame` is the element its button stands on. */
export function findTours(elements) {
  const all = live(elements);
  const ids = new Set(all.map((element) => element.id));
  const seen = new Set();
  const tours = all.filter((element) => {
    const steps = element.customData?.tour;
    if (!Array.isArray(steps) || !steps.length) return false;
    // A copy still names the cards of the first one, and has none of its own.
    const card = steps.flatMap((step) => step.show || []).find((id) => ids.has(id));
    if (!card || seen.has(card)) return false;
    seen.add(card);
    return true;
  }).map((frame) => ({ id: frame.id, frame, kind: "steps" }));
  const frames = all.filter(isFrame);
  if (frames.length && all.some((element) => element.type === "rectangle" && !isFrame(element) && manifestOf(element))) {
    const frame = frames.reduce((best, element) => (element.y < best.y || (element.y === best.y && element.x < best.x) ? element : best));
    tours.push({ id: frame.id, frame, kind: "kubernetes" });
  }
  return tours;
}

/** The resources on the cards of a Kubernetes diagram, `id` being the card's. */
export function resourcesOnCards(elements) {
  return live(elements).filter((element) => element.type === "rectangle" && !isFrame(element) && manifestOf(element)?.manifest).map((element) => {
    const { manifest, properties } = manifestOf(element);
    return { id: element.id, kind: manifest.kind, name: manifest.metadata?.name || properties?.name, namespace: properties?.namespace || manifest.metadata?.namespace || "default", manifest };
  });
}

/** The steps of a tour whose cards are still there. */
export function presentSteps(steps, elements) {
  const ids = new Set(live(elements).map((element) => element.id));
  return steps.map((step) => ({ ...step, show: step.show.filter((id) => ids.has(id)), whole: !step.show.length })).filter((step) => step.whole || step.show.length);
}

/** What a step lights up: `{ cards, arrows }`, elements as they are now. A loop from a table to itself belongs to its card. */
export function litElements(step, elements) {
  const wanted = new Set(step.show);
  const cards = live(elements).filter((element) => wanted.has(element.id));
  cards.sort((a, b) => step.show.indexOf(a.id) - step.show.indexOf(b.id));
  const pairs = new Set((step.links || []).map(([from, to]) => `${from}>${to}`));
  const groups = new Set(cards.flatMap((card) => card.groupIds || []));
  const arrows = live(elements).filter((element) => element.type === "arrow"
    && (pairs.has(`${element.startBinding?.elementId}>${element.endBinding?.elementId}`) || (!element.startBinding && element.groupIds?.some((id) => groups.has(id)))));
  return { cards, arrows };
}

/** [left, top, right, bottom] around cards and arrows, null when there are none. */
export function boundsAround({ cards, arrows = [] }) {
  const boxes = [
    ...cards.map((card) => [card.x, card.y, card.x + card.width, card.y + card.height]),
    ...arrows.flatMap((arrow) => arrow.points.map(([x, y]) => [arrow.x + x, arrow.y + y, arrow.x + x, arrow.y + y])),
  ];
  if (!boxes.length) return null;
  return [0, 1, 2, 3].map((side) => (side < 2 ? Math.min : Math.max)(...boxes.map((box) => box[side])));
}

/** The step about a card: the one it is the subject of, else the first that shows it; -1 for none. */
export function stepAbout(steps, cardId) {
  const own = steps.findIndex((step) => !step.group && step.show[0] === cardId);
  return own >= 0 ? own : steps.findIndex((step) => step.show.includes(cardId));
}

/** An arrow's way as an SVG path, its corners rounded as the canvas draws them. */
export function arrowPath(arrow, place, radius) {
  const points = arrow.points.map(([x, y]) => place(arrow.x + x, arrow.y + y));
  return points.map((point, i) => {
    if (!i) return `M${point.join(" ")}`;
    const next = points[i + 1];
    if (!next) return `L${point.join(" ")}`;
    const toward = ([x, y]) => {
      const length = Math.hypot(x - point[0], y - point[1]) || 1;
      const r = Math.min(radius, length / 2) / length;
      return `${point[0] + (x - point[0]) * r} ${point[1] + (y - point[1]) * r}`;
    };
    return `L${toward(points[i - 1])}Q${point.join(" ")} ${toward(next)}`;
  }).join("");
}
