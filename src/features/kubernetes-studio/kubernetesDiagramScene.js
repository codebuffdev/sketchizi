// The drawing made from Kubernetes manifests: a box for each namespace, cards in columns from the way in to the storage,
// and one arrow for each connection.
import { kubernetesIcons } from "../../kubernetesArchitectureLibrary.js";
import { BOX_PADDING, layoutDiagram } from "../devops/diagramLayout.js";
import { INK, MUTED, TONES, arrowPart, boxPart, cardPart, fitText, measureText, shortImage, textPart } from "../devops/diagramParts.js";
import { productIcon } from "../devops/productIcons.js";
import { kubernetesLinks, pathBetween } from "./kubernetesDiagramLinks.js";
import { describeKubernetesResource } from "./kubernetesManifestModel.js";

const WORKLOADS = ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job", "CronJob"];
const CLUSTER_KINDS = new Set(["Node", "PersistentVolume", "StorageClass", "ClusterRole", "ClusterRoleBinding", "CustomResourceDefinition", "IngressClass", "PriorityClass"]);
const COLUMN_NAMES = ["Entry", "Services", "Workloads", "Config & storage", "Access"];
const BOX_COLOR = "#64748b";
const BOX_HEADER = 112;
const CARD_HEIGHT = 112;
const SMALL_HEIGHT = 64;
const CLUSTER_ROWS = 8;

function toneOf(kind) {
  if (["Ingress", "Gateway", "HTTPRoute", "IngressClass", "ServiceMonitor"].includes(kind)) return "entry";
  if (["Service", "Endpoints", "EndpointSlice"].includes(kind)) return "service";
  if (WORKLOADS.includes(kind)) return "workload";
  if (["ConfigMap", "Secret"].includes(kind)) return "config";
  if (["PersistentVolumeClaim", "PersistentVolume", "StorageClass"].includes(kind)) return "storage";
  if (["ServiceAccount", "Role", "RoleBinding", "ClusterRole", "ClusterRoleBinding"].includes(kind)) return "access";
  return "other";
}

function columnOf(kind) {
  if (["Ingress", "Gateway", "HTTPRoute", "ServiceMonitor"].includes(kind)) return 0;
  if (["Service", "Endpoints", "EndpointSlice", "NetworkPolicy"].includes(kind)) return 1;
  if (WORKLOADS.includes(kind)) return 2;
  if (["Role", "RoleBinding"].includes(kind)) return 4;
  return 3;
}
const isMain = (kind) => ["entry", "service", "workload"].includes(toneOf(kind));

const KIND_NAMES = { PersistentVolumeClaim: "Volume claim", PersistentVolume: "Volume", HorizontalPodAutoscaler: "Autoscaler", PodDisruptionBudget: "Disruption budget", CustomResourceDefinition: "Custom type" };
const spaced = (kind) => KIND_NAMES[kind] || String(kind).replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** The one or two things worth knowing about a resource. Names of keys only, never their values. */
export function kubernetesFacts({ kind, manifest }) {
  const spec = manifest?.spec || {};
  const { images, ports, hosts } = describeKubernetesResource({ kind, manifest });
  const keys = Object.keys({ ...(manifest?.data || {}), ...(manifest?.stringData || {}), ...(manifest?.binaryData || {}) }).length;
  if (kind === "Service") return [spec.clusterIP === "None" ? "Headless" : spec.type || "ClusterIP", ports.map((port) => port.replace("/TCP", "").replace("→", " → ")).join(", ")];
  if (kind === "Ingress") return [hosts.join(", ") || "Any host", spec.tls?.length ? "HTTPS" : ""];
  if (kind === "CronJob") return [images.map(shortImage).join(", "), spec.schedule ? `Schedule ${spec.schedule}` : ""];
  if (kind === "DaemonSet") return [images.map(shortImage).join(", "), "One on every node"];
  if (kind === "Pod" || kind === "Job") return [images.map(shortImage).join(", "), ""];
  if (WORKLOADS.includes(kind)) return [images.map(shortImage).join(", "), plural(spec.replicas ?? 1, "replica")];
  if (kind === "ConfigMap" || kind === "Secret") return [keys ? plural(keys, "key") : "", ""];
  if (kind === "PersistentVolumeClaim") return [spec.resources?.requests?.storage || "", ""];
  if (kind === "PersistentVolume") return [spec.capacity?.storage || "", ""];
  if (kind === "HorizontalPodAutoscaler") return [`${spec.minReplicas ?? 1}–${spec.maxReplicas ?? "?"} replicas`, ""];
  if (kind === "StorageClass") return [String(manifest?.provisioner || "").split(".").slice(0, 1).join(""), ""];
  return ["", ""];
}

/**
 * The words on a card, already shortened to fit: `{ kind, name, details }`. `small` is a card with two lines, where the
 * fact goes behind the kind. `width` is the room for text.
 */
export function kubernetesCardWords(resource, { small = false, width, detailsWidth = width, measure = measureText }) {
  const facts = kubernetesFacts(resource).filter(Boolean);
  const kind = spaced(resource.kind);
  return small
    ? { kind: fitText([kind, facts[0]].filter(Boolean).join(" · "), 13, width, measure), name: fitText(resource.name, 17, width, measure), details: "" }
    : { kind: fitText(kind, 14, width, measure), name: fitText(resource.name, 20, width, measure), details: facts.map((fact) => fitText(fact, 14, detailsWidth, measure)).join("\n") };
}

const iconNamed = (kind) => kubernetesIcons.find((icon) => icon.name === kind);
/** The puzzle piece stands for kinds without an icon of their own, which are mostly custom ones. */
const iconFor = (kind) => iconNamed(kind) || iconNamed("CustomResourceDefinition");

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

/**
 * `{ skeleton, ties, icons }`: elements for convertToExcalidrawElements(…, { regenerateIds: false }), the arrows to tie with
 * attachArrows(), and the pictures to load as `[{ fileId, src }]` (`src` is an address or a data: URL).
 * `practice` marks the drawing as one from Kube Lab, which is no part of your own manifests.
 */
export function buildKubernetesScene(resources, { practice = false, newId = () => Math.random().toString(36).slice(2, 13), measure = measureText } = {}) {
  const run = newId();
  const links = kubernetesLinks(resources).filter((link) => !link.implied);
  const under = hangUnder(resources, links);
  const namespaces = new Map(resources.filter((resource) => resource.kind === "Namespace").map((resource) => [resource.name, resource]));
  const cards = resources.filter((resource) => resource.kind !== "Namespace");
  const names = [...new Set([...cards.filter((resource) => !CLUSTER_KINDS.has(resource.kind)).map((resource) => resource.namespace || "default"), ...namespaces.keys()])];
  const cardSpec = (resource) => ({
    id: resource.id, column: CLUSTER_KINDS.has(resource.kind) ? 0 : columnOf(resource.kind), under: under.get(resource.id),
    height: isMain(resource.kind) && !under.has(resource.id) ? CARD_HEIGHT : SMALL_HEIGHT,
  });
  const boxes = names.map((name) => ({ id: name, header: BOX_HEADER, cards: cards.filter((resource) => !CLUSTER_KINDS.has(resource.kind) && (resource.namespace || "default") === name).map(cardSpec) }));
  const clusterWide = cards.filter((resource) => CLUSTER_KINDS.has(resource.kind));
  if (clusterWide.length) {
    // Often many roles without much to connect them: more columns instead of one endless one, the connected ones first.
    const linked = new Set(links.flatMap((link) => [link.from.id, link.to.id]));
    const own = clusterWide.map(cardSpec).sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)));
    own.filter((card) => !card.under).forEach((card, index) => { card.column = Math.floor(index / CLUSTER_ROWS); });
    boxes.push({ id: "\0cluster", side: true, header: BOX_HEADER - 32, cards: own });
  }
  const plan = layoutDiagram(boxes, links.map((link) => ({ from: link.from.id, to: link.to.id })), { left: 80, top: 80 });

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
    skeleton.push(image(rect.x + BOX_PADDING, rect.y + 24, 40, iconFor(box.side ? "Node" : "Namespace").src, { customData }));
    skeleton.push(textPart(rect.x + BOX_PADDING + 54, rect.y + 16, fitText(title, 26, rect.width - 150, measure), 26, INK, part("name")));
    skeleton.push(textPart(rect.x + BOX_PADDING + 54, rect.y + 48, `${box.side ? "Shared by all namespaces" : "Namespace"} · ${plural(box.cards.length, "resource")}`, 14, MUTED, { customData }));
    if (box.side) return;
    const used = new Map();
    box.cards.forEach((card) => used.set(plan.cards.get(card.id).column, card.under ? used.get(plan.cards.get(card.id).column) ?? null : card.column));
    used.forEach((column, index) => {
      if (column === null || column === undefined) return;
      skeleton.push(textPart(plan.columns[index] + 2, rect.y + BOX_HEADER - 30, headingOf(column, box.cards), 15, MUTED, { customData: drawing }));
    });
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
    const icon = iconFor(resource.kind);
    const customData = { ...drawing, diagramIcon: true, iconId: icon.id, iconName: resource.kind, iconCategory: icon.category, iconSource: "kubernetes", ...dataFor(resource) };
    const extra = { groupIds: [`k8s-import-${run}-${resource.id}`], customData };
    const part = (name) => ({ ...extra, customData: { ...customData, kubernetesPart: name, ...(small ? { kubernetesSmall: true } : {}) } });
    const size = small ? 38 : 46;
    const textX = rect.x + 14 + size + 12;
    const product = small ? null : productIcon(describeKubernetesResource(resource).images[0]);
    const room = rect.x + rect.width - 12 - textX - (product ? 38 : 0);
    const words = kubernetesCardWords(resource, { small, width: room, detailsWidth: rect.x + rect.width - 12 - textX, measure });
    skeleton.push(cardPart(rect, tone, { ...extra, id: elementIds.get(resource.id) }));
    skeleton.push(image(rect.x + 14, rect.y + (small ? (rect.height - size) / 2 : 14), size, icon.src, extra));
    skeleton.push(textPart(textX, rect.y + (small ? 9 : 10), words.kind, small ? 13 : 14, line, part("kind")));
    skeleton.push(textPart(textX, rect.y + (small ? 28 : 29), words.name, small ? 17 : 20, INK, part("name")));
    if (words.details) skeleton.push(textPart(textX, rect.y + 60, words.details, 14, MUTED, part("details")));
    if (product) skeleton.push(image(rect.x + rect.width - 44, rect.y + 14, 30, product.url, { ...extra, customData: { ...customData, iconName: product.name, kubernetesPart: "logo" } }));
  });
  return { skeleton, ties, icons: [...icons].map(([src, fileId]) => ({ src, fileId })) };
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
    : kubernetesCardWords(resource, { small, width: inner - (logoId && !small ? 38 : 0), detailsWidth: inner, measure })[part];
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
