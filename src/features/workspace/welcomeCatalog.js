// Welcome screen catalog: categories, intent chips, card groups and search. Pure (no React) so it is unit-tested.
// The cards themselves (labels, descriptions, art) live in App.jsx's STARTUP_CANVAS_CHOICES; this module only
// decides which of them to show and in which group.

export const WELCOME_CATEGORIES = Object.freeze([
  { id: "all", label: "All" },
  { id: "brainstorm", label: "Brainstorming", emoji: "🧠" },
  { id: "planning", label: "Planning & Tasks", emoji: "📋" },
  { id: "architecture", label: "Architecture & Design", emoji: "⚙️" },
  { id: "writing", label: "Writing & Docs", emoji: "📝" },
  { id: "files", label: "From a file" },
]);

/** "What are you working on today?" chips: each one is a shortcut to a category. */
export const WELCOME_INTENTS = Object.freeze([
  { category: "brainstorm", label: "Brainstorm" },
  { category: "planning", label: "Plan Project" },
  { category: "architecture", label: "Architect Systems" },
  { category: "writing", label: "Document & Write" },
]);

/** Sections in display order; Infinity stays the very first card. */
export const WELCOME_GROUPS = Object.freeze([
  { id: "brainstorm", title: "Brainstorm & Ideate", modes: ["infinite", "thinking"] },
  { id: "architecture", title: "Design & Architecture", modes: ["system-design", "network", "storyboards"] },
  { id: "planning", title: "Planning & Tasks", modes: ["todo"] },
  { id: "writing", title: "Writing & Documentation", modes: ["pages", "markdown"] },
  { id: "learning", title: "Learn", modes: ["ai-lab"] },
  { id: "files", title: "Diagram from a file", modes: ["docker", "kubernetes", "sql", "terraform", "actions"] },
]);

/** Extra words people type for each canvas (goals and templates, not only names). */
export const WELCOME_KEYWORDS = Object.freeze({
  infinite: "freeform whiteboard sketch draw drawing canvas diagram flowchart flow chart wireframe doodle infinite",
  thinking: "mindmap mind map brainstorm ideas idea notes thoughts connect cluster",
  "system-design": "architecture system design cloud aws infrastructure diagram flowchart services database load stack microservices",
  network: "network networking router routing switch vlan subnet subnetting supernetting vlsm cidr ip address dhcp ping cisco packet tracer lan wan cable topology",
  "ai-lab": "ai artificial intelligence machine learning deep neural network neuron weights activation gradient backpropagation training loss learn lab tokens tokenizer bpe embedding embeddings vector words language model llm attention transformer heads",
  storyboards: "storyboard frames slides walkthrough presentation sequence steps tutorial deck",
  docker: "docker compose yaml yml containers services devops studio infrastructure compare import",
  kubernetes: "kubernetes k8s helm kustomize yaml yml manifest containers cluster devops studio infrastructure compare import",
  sql: "sql database schema tables erd er diagram postgres mysql sqlite ddl studio compare import",
  terraform: "terraform tf hcl cloud aws azure gcp devops studio infrastructure compare import",
  actions: "github actions workflow yaml yml ci cd pipeline jobs devops studio compare import",
  todo: "tasks todo to-do kanban checklist plan project roadmap board track",
  pages: "pages document notes structured multi page pdf book",
  markdown: "markdown md docs documentation notes writing write readme text",
});

export const normalizeWelcomeQuery = (query) => String(query || "").toLowerCase().replace(/\s+/g, " ").trim();

function haystack(choice, group) {
  return normalizeWelcomeQuery([
    choice.label, choice.description, choice.tag, group?.title, WELCOME_KEYWORDS[choice.mode],
  ].filter(Boolean).join(" "));
}

/** Every word of the query must appear somewhere in the card's text or keywords. */
export function matchesWelcomeQuery(choice, group, query) {
  const words = normalizeWelcomeQuery(query).split(" ").filter(Boolean);
  if (!words.length) return true;
  const text = haystack(choice, group);
  return words.every((word) => text.includes(word));
}

/**
 * The groups to show, each with its visible cards, for a category and a search query. Empty groups are left out,
 * so a filter never shows an empty section heading.
 */
export function filterWelcomeGroups(choices, { category = "all", query = "" } = {}) {
  const byMode = new Map((choices || []).map((choice) => [choice.mode, choice]));
  return WELCOME_GROUPS
    .filter((group) => category === "all" || group.id === category)
    .map((group) => ({
      group,
      choices: group.modes.map((mode) => byMode.get(mode)).filter((choice) => choice && matchesWelcomeQuery(choice, group, query)),
    }))
    .filter((entry) => entry.choices.length > 0);
}
