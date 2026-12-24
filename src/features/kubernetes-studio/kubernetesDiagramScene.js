// The drawing made from Kubernetes manifests: a box for each namespace, cards in columns from the way in to the storage,
// and one arrow for each connection.
import { BOX_PADDING, layoutDiagram } from "../devops/diagramLayout.js";
import { INK, MUTED, TONES, arrowPart, boxPart, cardPart, fitText, measureText, textPart } from "../devops/diagramParts.js";
import { productIcon } from "../devops/productIcons.js";
import { kubernetesLinks, pathBetween } from "./kubernetesDiagramLinks.js";
import { CLUSTER_KINDS, WORKLOADS, kubernetesFacts, kubernetesIcon, plural, spaced, toneOf } from "./kubernetesFacts.js";
import { describeKubernetesResource } from "./kubernetesManifestModel.js";

const COLUMN_NAMES = ["Entry", "Services", "Workloads", "Config & storage", "Access"];
const BOX_COLOR = "#64748b";
const BOX_HEADER = 124;
const CARD_HEIGHT = 112;
const SHORT_HEIGHT = 92; // a card with one fact
const WIDEST = 420;
const SMALL_HEIGHT = 64;
const CLUSTER_ROWS = 8;
const LONG_COLUMN = 6;
const NAMESPACE_RULES = ["ResourceQuota", "LimitRange"]; // They hold for the whole namespace, so they stand beside its name

function columnOf(kind) {
  if (["Ingress", "Gateway", "HTTPRoute", "ServiceMonitor"].includes(kind)) return 0;
  if (["Service", "Endpoints", "EndpointSlice", "NetworkPolicy"].includes(kind)) return 1;
  if (WORKLOADS.includes(kind)) return 2;
  if (["Role", "RoleBinding"].includes(kind)) return 4;
  return 3;
}
const isMain = (kind) => ["entry", "service", "workload"].includes(toneOf(kind));

/**
 * The words on a card, already shortened to fit: `{ kind, name, details }`. `small` is a card with two lines, where the
 * fact goes behind the kind. `width` is the room for text, `lines` how many lines the facts can take.
 */
export function kubernetesCardWords(resource, { small = false, lines = 2, width, detailsWidth = width, measure = measureText }) {
  const facts = kubernetesFacts(resource).filter(Boolean);
  const kind = spaced(resource.kind);
  return small
    ? { kind: fitText([kind, facts[0]].filter(Boolean).join(" · "), 13, width, measure), name: fitText(resource.name, 17, width, measure), details: "" }
    : { kind: fitText(kind, 14, width, measure), name: fitText(resource.name, 20, width, measure), details: (lines === 1 ? [facts.join(" · ")].filter(Boolean) : facts).map((fact) => fitText(fact, 14, detailsWidth, measure)).join("\n") };
}

/** The width a card needs to show its words whole. */
function widthFor(resource, small, measure) {
  const words = kubernetesCardWords(resource, { small, width: Infinity, measure });
  const logo = !small && productIcon(describeKubernetesResource(resource).images[0]) ? 38 : 0;
  const room = Math.max(measure(words.name, small ? 17 : 20) + logo, measure(words.kind, small ? 13 : 14), ...words.details.split("\n").map((line) => measure(line, 14)));
  return Math.min(WIDEST, Math.ceil(room) + (small ? 38 : 46) + 42);
}

const linesIn = (card) => (card && card.height < CARD_HEIGHT ? 1 : 2);

/** Cards that serve just one other card hang under it: an autoscaler under its Deployment, a certificate under its Ingress. */
function hangUnder(resources, links) {
  const under = new Map();
  for (const resource of resources) {
    const mine = links.filter((link) => link.from === resource || link.to === resource);
    if (mine.length !== 1) continue;
    const other = mine[0].from === resource ? mine[0].to : mine[0].from;
    if (other.namespace !== resource.namespace || CLUSTER_KINDS.has(resource.kind) !== CLUSTER_KINDS.has(other.kind)) continue;
    const helper = ["HorizontalPodAutoscaler", "PodDisruptionBudget", "NetworkPolicy", "ServiceAccount"].includes(resource.kind) && WORKLOADS.includes(other.kind);
    const certificate = resource.kind === "Secret" && other.kind === "Ingress";
    const role = ["Role", "ClusterRole"].includes(resource.kind) && ["RoleBinding", "ClusterRoleBinding"].includes(other.kind);
    if (helper || certificate || role) under.set(resource.id, other.id);
  }
  return under;
}

/** A long column gets hard to read and makes the whole drawing tiny: its cards without any arrow go in rows below the rest. */
function setLoose(cards, linked) {
  for (const column of new Set(cards.map((card) => card.column))) {
    const mine = cards.filter((card) => card.column === column && !card.under && !card.corner);
    if (mine.length > LONG_COLUMN) mine.forEach((card) => { card.loose = !linked.has(card.id); });
  }
  // The same kinds side by side.
  return [...cards.filter((card) => !card.loose), ...cards.filter((card) => card.loose).sort((a, b) => WORKLOADS.indexOf(a.kind) - WORKLOADS.indexOf(b.kind))];
}

/**
 * `{ skeleton, ties, icons }`: elements for convertToExcalidrawElements(…, { regenerateIds: false }), the arrows to tie with
 * attachArrows(), and the pictures to load as `[{ fileId, src }]` (`src` is an address or a data: URL).
 * `practice` marks the drawing as one from Kube Lab, which is no part of your own manifests.
 */
export function buildKubernetesScene(resources, { practice = false, newId = () => Math.random().toString(36).slice(2, 13), measure = measureText, grow = null, links = kubernetesLinks(resources).filter((link) => !link.implied) } = {}) {
  const run = newId();
  const under = hangUnder(resources, links);
  const namespaces = new Map(resources.filter((resource) => resource.kind === "Namespace").map((resource) => [resource.name, resource]));
  const cards = resources.filter((resource) => resource.kind !== "Namespace");
  const names = [...new Set([...cards.filter((resource) => !CLUSTER_KINDS.has(resource.kind)).map((resource) => resource.namespace || "default"), ...namespaces.keys()])];
  const cardSpec = (resource) => {
    const small = !isMain(resource.kind) || under.has(resource.id);
    return {
      id: resource.id, kind: resource.kind, column: CLUSTER_KINDS.has(resource.kind) ? 0 : columnOf(resource.kind), under: under.get(resource.id), corner: NAMESPACE_RULES.includes(resource.kind),
      height: small ? SMALL_HEIGHT : kubernetesFacts(resource).filter(Boolean).length > 1 ? CARD_HEIGHT : SHORT_HEIGHT, width: widthFor(resource, small, measure),
    };
  };
  const linked = new Set(links.flatMap((link) => [link.from.id, link.to.id]));
  const boxes = names.map((name) => ({ id: name, header: BOX_HEADER, cards: setLoose(cards.filter((resource) => !CLUSTER_KINDS.has(resource.kind) && (resource.namespace || "default") === name).map(cardSpec), linked) }));
  const clusterWide = cards.filter((resource) => CLUSTER_KINDS.has(resource.kind));
  if (clusterWide.length) {
    // Often many roles without much to connect them: more columns instead of one endless one, the connected ones first.
    const own = clusterWide.map(cardSpec).sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)));
    own.filter((card) => !card.under).forEach((card, index) => { card.column = Math.floor(index / CLUSTER_ROWS); });
    boxes.push({ id: "\0cluster", side: true, header: BOX_HEADER - 44, cards: own });
  }
  const plan = layoutDiagram(boxes, links.map((link) => ({ from: link.from.id, to: link.to.id })), { left: 80, top: 80, grow });

  const skeleton = [];
  const icons = new Map();
  const picture = (src) => {
    if (!icons.has(src)) icons.set(src, `k8s-icon-${run}-${icons.size}`);
    return icons.get(src);
  };
  const dataFor = (resource) => ({
    [practice ? "kubernetesPracticeResource" : "kubernetesManifestResource"]: {
      provider: "kubernetes", resourceType: String(resource.kind || "resource").toLowerCase(), catalog: "kubernetes", importedFromYaml: !practice,
      properties: { name: resource.name, namespace: resource.namespace || "default", apiVersion: resource.apiVersion, manifestResourceId: resource.id },
      manifest: resource.manifest,
    },
  });
  const drawing = practice ? {} : { kubernetesDiagram: true };
  const image = (x, y, size, src, extra) => ({ type: "image", x, y, width: size, height: size, fileId: picture(src), status: "saved", scale: [1, 1], ...extra });

  const toneById = new Map(cards.map((resource) => [resource.id, toneOf(resource.kind)]));
  const headingOf = (column, inBox) => (column === 3 && inBox.filter((card) => card.column === 3).every((card) => toneById.get(card.id) === "other") ? "Other" : COLUMN_NAMES[column]);
  boxes.forEach((box) => {
    const rect = plan.boxes.get(box.id);
    const own = namespaces.get(box.id);
    const customData = { ...drawing, ...(own ? dataFor(own) : {}) };
    const part = (name) => ({ customData: { ...customData, kubernetesPart: name } });
    const title = box.side ? "Cluster" : box.id;
    skeleton.push(boxPart(rect, BOX_COLOR, { id: `k8s-box-${newId()}`, customData }));
    skeleton.push(image(rect.x + BOX_PADDING, rect.y + 24, 40, kubernetesIcon(box.side ? "Node" : "Namespace").src, { customData }));
    skeleton.push(textPart(rect.x + BOX_PADDING + 54, rect.y + 16, fitText(title, 26, Math.min(rect.x + rect.width - 60, ...box.cards.map((card) => plan.cards.get(card.id)).filter((card) => card.corner).map((card) => card.x)) - rect.x - BOX_PADDING - 78, measure), 26, INK, part("name")));
    skeleton.push(textPart(rect.x + BOX_PADDING + 54, rect.y + 48, `${box.side ? "Shared by all namespaces" : "Namespace"} · ${plural(box.cards.length, "resource")}`, 14, MUTED, { customData }));
    if (box.side) return;
    const used = new Map();
    box.cards.filter((card) => !plan.cards.get(card.id).corner && !card.loose).forEach((card) => used.set(plan.cards.get(card.id).column, card.under ? used.get(plan.cards.get(card.id).column) ?? null : card.column));
    used.forEach((column, index) => {
      if (column === null || column === undefined) return;
      skeleton.push(textPart(plan.columns[index] + 2, rect.y + BOX_HEADER - 30, headingOf(column, box.cards), 15, MUTED, { customData: drawing }));
    });
    if (plan.loose.has(box.id)) skeleton.push(textPart(rect.x + BOX_PADDING + 2, plan.loose.get(box.id) - 30, "Not connected", 15, MUTED, { customData: drawing }));
  });

  const elementIds = new Map(cards.map((resource) => [resource.id, `k8s-resource-${newId()}`]));
  const ties = [];
  links.forEach((link, index) => {
    const path = plan.paths[index];
    if (!path) return;
    const id = `k8s-link-${newId()}`;
    skeleton.push(kubernetesArrow(id, path, link, practice));
    ties.push({ id, from: elementIds.get(link.from.id), to: elementIds.get(link.to.id) });
  });

  cards.forEach((resource) => {
    const rect = plan.cards.get(resource.id);
    const tone = toneOf(resource.kind);
    const [line] = TONES[tone];
    const small = rect.height === SMALL_HEIGHT;
    const icon = kubernetesIcon(resource.kind);
    const customData = { ...drawing, diagramIcon: true, iconId: icon.id, iconName: resource.kind, iconCategory: icon.category, iconSource: "kubernetes", ...dataFor(resource) };
    const extra = { groupIds: [`k8s-import-${run}-${resource.id}`], customData };
    const part = (name) => ({ ...extra, customData: { ...customData, kubernetesPart: name, ...(small ? { kubernetesSmall: true } : {}) } });
    const size = small ? 38 : 46;
    const textX = rect.x + 14 + size + 12;
    const product = small ? null : productIcon(describeKubernetesResource(resource).images[0]);
    const room = rect.x + rect.width - 12 - textX - (product ? 38 : 0);
    const words = kubernetesCardWords(resource, { small, lines: linesIn(rect), width: room, detailsWidth: rect.x + rect.width - 12 - textX, measure });
    skeleton.push(cardPart(rect, tone, { ...extra, id: elementIds.get(resource.id) }));
    skeleton.push(image(rect.x + 14, rect.y + (small ? (rect.height - size) / 2 : 14), size, icon.src, extra));
    skeleton.push(textPart(textX, rect.y + (small ? 9 : 10), words.kind, small ? 13 : 14, line, part("kind")));
    skeleton.push(textPart(textX, rect.y + (small ? 28 : 29), words.name, small ? 17 : 20, INK, part("name")));
    if (words.details) skeleton.push(textPart(textX, rect.y + 60, words.details, 14, MUTED, part("details")));
    if (product) skeleton.push(image(rect.x + rect.width - 44, rect.y + 14, 30, product.url, { ...extra, customData: { ...customData, iconName: product.name, kubernetesPart: "logo" } }));
  });
  return { skeleton, ties, cardIds: elementIds, icons: [...icons].map(([src, fileId]) => ({ src, fileId })) };
}

function kubernetesArrow(id, path, link, practice = false) {
  const traffic = link.label === "routes to";
  const [color] = TONES[toneOf(traffic ? link.from.kind : ["config", "storage", "access", "other", "entry"].includes(toneOf(link.from.kind)) ? link.from.kind : link.to.kind)];
  return arrowPart(id, path, color, {
    dashed: !traffic,
    // Your own diagram gets no kubernetesRelationship here: the app takes it off again at once, which would block undo.
    extra: { customData: practice ? { kubernetesPracticeRelationship: { fromResourceId: link.from.id, toResourceId: link.to.id, label: link.label } } : { kubernetesDiagram: true } },
  });
}

/**
 * What changes in one named part of a card or box after its resource was edited. `card` is its rectangle. `logoId` is the
 * file of the image's product logo, if it has one: a card with a logo that no longer fits loses it, or gets the new one.
 */
export function kubernetesPartPatch(element, resource, card, logoId, measure = measureText) {
  const part = element.customData?.kubernetesPart;
  if (part === "logo") return logoId ? { fileId: logoId, status: "saved" } : { isDeleted: true };
  if (element.type !== "text") return {};
  const inner = card ? card.x + card.width - 12 - element.x : element.width;
  const box = resource.kind === "Namespace";
  const small = Boolean(element.customData.kubernetesSmall);
  const text = box
    ? (part === "name" ? fitText(resource.name, 26, card ? card.width - 150 : element.width, measure) : element.text)
    : kubernetesCardWords(resource, { small, lines: linesIn(card), width: inner - (logoId && !small ? 38 : 0), detailsWidth: inner, measure })[part];
  if (text === undefined || text === element.text) return {};
  const lines = text.split("\n");
  return {
    text, originalText: text, width: Math.max(...lines.map((line) => measure(line, element.fontSize))),
    height: lines.length * element.fontSize * (element.lineHeight || 1.25),
  };
}

/** The arrows an edit adds, between cards wherever they stand now: `{ skeleton, ties }`. The links come from syncKubernetesArrows(). */
export function buildMissingArrows(links, newId = () => Math.random().toString(36).slice(2, 13)) {
  const ties = [];
  const skeleton = links.map((link) => {
    const id = `k8s-link-${newId()}`;
    ties.push({ id, from: link.from.element.id, to: link.to.element.id });
    return kubernetesArrow(id, pathBetween(link.from.element, link.to.element), link);
  });
  return { skeleton, ties };
}
