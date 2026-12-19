// Icon sources: one small definition per collection. This is the only place that knows which collections exist,
// how they are grouped, and where their artwork comes from. The collections' own catalog modules
// (eraserLibrary, awsArchitectureLibrary, kubernetesArchitectureLibrary, ...) are not changed: entries are read as
// they are and only described here, so adding a collection means adding one entry below.
//
// kind:
//   "general"     — part of All Icons by default.
//   "specialized" — its own collection; joins All Icons search only when the user includes it.
// Pure (no DOM, no React) so it runs in Node tests.

export const ICON_SOURCE_DEFINITIONS = Object.freeze([
  {
    id: "eraser",
    label: "Essentials",
    shortLabel: "Essentials",
    kind: "general",
    origin: "remote",
    attribution: "Eraser canvas icons",
    license: "Provided by Eraser (eraser.io); loaded from Eraser's public icon storage.",
    homepage: "https://docs.eraser.io/icons",
  },
  {
    id: "sketch",
    label: "Sketch",
    shortLabel: "Sketch",
    kind: "general",
    origin: "bundled",
    attribution: "Sketchizi hand-drawn glyphs",
    license: "Original Sketchizi artwork.",
  },
  {
    id: "uml",
    label: "UML",
    shortLabel: "UML",
    kind: "general",
    origin: "bundled",
    attribution: "Sketchizi UML shapes",
    license: "Original Sketchizi artwork.",
  },
  {
    id: "mindmaps",
    label: "Mind Maps",
    shortLabel: "Mind Map",
    kind: "general",
    origin: "bundled",
    attribution: "Sketchizi mind-map shapes",
    license: "Original Sketchizi artwork.",
  },
  {
    id: "networking",
    label: "Networking",
    shortLabel: "Network",
    kind: "general",
    origin: "bundled",
    attribution: "Sketchizi networking resources",
    license: "Original Sketchizi artwork.",
  },
  {
    id: "system-design",
    label: "System Design",
    shortLabel: "System Design",
    kind: "specialized",
    origin: "bundled",
    attribution: "Sketchizi system-design components",
    license: "Original Sketchizi artwork.",
  },
  {
    id: "aws",
    label: "AWS Architecture",
    shortLabel: "AWS",
    kind: "specialized",
    origin: "bundled",
    attribution: "AWS Architecture Icons",
    license: "Official AWS Architecture Icons from Amazon Web Services, used unmodified under the terms published with the icon package.",
    homepage: "https://aws.amazon.com/architecture/icons/",
  },
  {
    id: "kubernetes",
    label: "Kubernetes",
    shortLabel: "K8s",
    kind: "specialized",
    origin: "bundled",
    attribution: "Kubernetes Community Icons",
    license: "Kubernetes community icon set from the kubernetes/community repository, used unmodified; see that repository for its license.",
    homepage: "https://github.com/kubernetes/community/tree/master/icons",
  },
]);

const BY_ID = new Map(ICON_SOURCE_DEFINITIONS.map((source) => [source.id, source]));

// Older entries describe their collection in different fields; map every spelling to one source id.
const SOURCE_ALIASES = new Map([
  ["eraser", "eraser"], ["eraser icons", "eraser"], ["essentials", "eraser"],
  ["sketch", "sketch"],
  ["uml", "uml"], ["uml diagrams", "uml"],
  ["mindmap", "mindmaps"], ["mindmaps", "mindmaps"], ["mind maps", "mindmaps"], ["mind-map", "mindmaps"],
  ["networking", "networking"],
  ["system-design", "system-design"], ["system design", "system-design"],
  ["aws", "aws"], ["aws-architecture", "aws"], ["aws architecture", "aws"],
  ["kubernetes", "kubernetes"], ["k8s", "kubernetes"], ["kubernetes-architecture", "kubernetes"],
]);

export function getIconSource(id) {
  return BY_ID.get(id) || null;
}

/** The source id of a library entry (from its source, catalog or category), or null. */
export function sourceIdOf(icon) {
  for (const value of [icon?.source, icon?.catalog, icon?.category]) {
    const key = String(value ?? "").trim().toLowerCase();
    if (key && SOURCE_ALIASES.has(key)) return SOURCE_ALIASES.get(key);
  }
  if (String(icon?.subtitle || "").toLowerCase() === "eraser") return "eraser";
  return null;
}

export const GENERAL_SOURCE_IDS = Object.freeze(ICON_SOURCE_DEFINITIONS.filter((s) => s.kind === "general").map((s) => s.id));
export const SPECIALIZED_SOURCE_IDS = Object.freeze(ICON_SOURCE_DEFINITIONS.filter((s) => s.kind === "specialized").map((s) => s.id));

/** Sources searched by All Icons: every general source, plus the specialized ones the user included. */
export function allIconsSourceIds(included = []) {
  const extra = SPECIALIZED_SOURCE_IDS.filter((id) => included.includes(id));
  return [...GENERAL_SOURCE_IDS, ...extra];
}
