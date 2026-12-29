// Welcome page catalog: the order of what it offers, and its search. Pure (no React) so it is unit-tested.
// The choices themselves (names, descriptions, examples) are in welcomeChoices.js.

/** Sections in display order; Infinity stays the very first card. */
export const WELCOME_GROUPS = Object.freeze([
  { id: "brainstorm", title: "Brainstorm & Ideate", modes: ["infinite", "thinking"] },
  { id: "architecture", title: "Design & Architecture", modes: ["system-design", "network"] },
  { id: "planning", title: "Planning & Tasks", modes: ["todo"] },
  { id: "writing", title: "Writing & Documentation", modes: ["markdown"] },
  { id: "files", title: "Diagram from a file", modes: ["docker", "kubernetes", "sql", "terraform", "actions"] },
]);

/** Extra words people type for each canvas (goals and templates, not only names). */
export const WELCOME_KEYWORDS = Object.freeze({
  infinite: "freeform whiteboard sketch draw drawing canvas diagram flowchart flow chart wireframe doodle infinite storyboard frames slides walkthrough presentation present sequence steps tutorial deck",
  thinking: "thinking board mindmap mind map brainstorm ideas idea notes thoughts connect cluster",
  "system-design": "architecture system design cloud aws infrastructure diagram flowchart services database load stack microservices",
  network: "network networking router routing switch vlan subnet subnetting supernetting vlsm cidr ip address dhcp ping cisco packet tracer lan wan cable topology",
  docker: "docker compose yaml yml containers services devops studio infrastructure compare import",
  kubernetes: "kubernetes k8s helm kustomize yaml yml manifest containers cluster devops studio infrastructure compare import",
  sql: "sql database schema tables erd er diagram postgres mysql sqlite ddl studio compare import",
  terraform: "terraform tf hcl cloud aws azure gcp devops studio infrastructure compare import",
  actions: "github actions workflow yaml yml ci cd pipeline jobs devops studio compare import",
  todo: "tasks todo to-do kanban checklist plan project roadmap board track",
  markdown: "notebook notepad page markdown md docs documentation notes writing write readme text",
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
 * The groups to show, each with its visible cards, for a search query. Empty groups are left out.
 */
export function filterWelcomeGroups(choices, { query = "" } = {}) {
  const byMode = new Map((choices || []).map((choice) => [choice.mode, choice]));
  return WELCOME_GROUPS
    .map((group) => ({
      group,
      choices: group.modes.map((mode) => byMode.get(mode)).filter((choice) => choice && matchesWelcomeQuery(choice, group, query)),
    }))
    .filter((entry) => entry.choices.length > 0);
}
