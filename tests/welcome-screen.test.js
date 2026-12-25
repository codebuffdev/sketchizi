import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEVOPS_STUDIOS } from "../src/features/devops/devopsStudio.js";
import {
  WELCOME_CATEGORIES, WELCOME_INTENTS, WELCOME_GROUPS, filterWelcomeGroups, matchesWelcomeQuery, normalizeWelcomeQuery,
} from "../src/features/workspace/welcomeCatalog.js";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles/startup-canvas-chooser.css", import.meta.url), "utf8");

const CHOICES = [
  { mode: "infinite", label: "Infinity", description: "A freeform canvas with no page boundaries.", tag: "Freeform" },
  { mode: "thinking", label: "Thinking Board", description: "Brainstorm, connect and sort out ideas.", tag: "Brainstorm" },
  { mode: "system-design", label: "System Design", description: "Architect systems, simulate load & export stacks.", tag: "Architecture" },
  { mode: "network", label: "Network", description: "Connect routers and PCs, then test the routes.", tag: "Routing" },
  { mode: "storyboards", label: "Storyboards", description: "Frame-by-frame boards and walkthroughs.", tag: "Sequential" },
  { mode: "todo", label: "Todo", description: "Plan and track tasks for your canvas.", tag: "Tasks" },
  { mode: "pages", label: "Pages", description: "Organize your work across separate pages.", tag: "Structured" },
  { mode: "markdown", label: "Markdown", description: "Write Markdown with a live, MarkText-style preview.", tag: "Documentation" },
  { mode: "ai-lab", label: "AI Lab", description: "Learn how neural networks work by changing them.", tag: "Learning" },
  ...DEVOPS_STUDIOS.map(([mode, label, description]) => ({ mode, label, description })),
];
const FILES = DEVOPS_STUDIOS.map(([mode]) => mode);
const modes = (groups) => groups.flatMap((entry) => entry.choices.map((choice) => choice.mode));

test("welcome catalog lays out the blank canvases, Infinity first, then what starts from a file", () => {
  assert.deepEqual(WELCOME_GROUPS.map((group) => group.id), ["brainstorm", "architecture", "planning", "writing", "learning", "files"]);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES)), ["infinite", "thinking", "system-design", "network", "storyboards", "todo", "pages", "markdown", "ai-lab", ...FILES]);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { category: "files" })), FILES);
  assert.equal(new Set(WELCOME_GROUPS.flatMap((group) => group.modes)).size, CHOICES.length, "every canvas appears exactly once");
});

test("category tabs and intent chips cover the same categories", () => {
  assert.deepEqual(WELCOME_CATEGORIES.map((category) => category.id), ["all", "brainstorm", "planning", "architecture", "writing", "files"]);
  assert.deepEqual(WELCOME_INTENTS.map((intent) => intent.label), ["Brainstorm", "Plan Project", "Architect Systems", "Document & Write"]);
  for (const intent of WELCOME_INTENTS) assert.ok(WELCOME_CATEGORIES.some((category) => category.id === intent.category));
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { category: "writing" })), ["pages", "markdown"]);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { category: "planning" })), ["todo"]);
});

test("search matches the placeholder's examples and drops empty sections", () => {
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { query: "mindmap" })), ["thinking"]);
  assert.ok(modes(filterWelcomeGroups(CHOICES, { query: "flowchart" })).includes("system-design"));
  assert.ok(modes(filterWelcomeGroups(CHOICES, { query: "notes" })).includes("markdown"));
  for (const [query, mode] of [["docker", "docker"], ["k8s", "kubernetes"], ["helm", "kubernetes"], ["erd", "sql"], ["tf files", "terraform"], ["pipeline", "actions"]]) assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { query })), [mode], query);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { query: "  STORY  " })), ["storyboards"]);
  assert.deepEqual(filterWelcomeGroups(CHOICES, { query: "zzzz-nothing" }), []);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { category: "writing", query: "pages" })), ["pages"]);
  assert.equal(normalizeWelcomeQuery("  Mind   Map "), "mind map");
  assert.equal(matchesWelcomeQuery(CHOICES[0], WELCOME_GROUPS[0], "freeform canvas"), true);
  assert.equal(matchesWelcomeQuery(CHOICES[0], WELCOME_GROUPS[0], "freeform tasks"), false, "every word must match");
});

test("welcome markup wires search, filters, intents and the empty state", () => {
  assert.match(app, /className="startup-canvas-search"/);
  assert.match(app, /type="search"/);
  assert.match(app, /Search canvas types, templates, or goals… \(e\.g\., mindmap, flowchart, notes\)/);
  assert.match(app, /getCommandPaletteShortcut\(\)\.label/);
  assert.match(app, /What would you like to create today\?/);
  assert.match(app, /Start on a blank canvas, or turn a file into a diagram/);
  assert.match(app, /role="toolbar" aria-label="Canvas categories"/);
  assert.match(app, /aria-pressed=\{/);
  // The quick-starter chips repeated the category switch, so the markup carries the switch only.
  assert.doesNotMatch(app, /What are you working on today\?/);
  assert.match(app, /startup-canvas-empty/);
  assert.match(app, /onClick=\{\(\) => chooseStartupCanvas\(choice\.mode\)\}/);
});

test("welcome layout: a Continue rail beside one flat canvas grid, responsive", () => {
  // Rail (drafts, open file, storage) + main pane; the canvases are one grid, not per-section blocks.
  assert.match(app, /className="startup-canvas-layout"/);
  assert.match(app, /<aside className="startup-canvas-rail"/);
  assert.match(app, /className="startup-canvas-options startup-canvas-options-canvases"/);
  assert.ok(app.indexOf('className="startup-canvas-rail"') < app.indexOf('className="startup-canvas-body"'), "the rail comes first in reading order");
  assert.doesNotMatch(app, /startup-canvas-group-title/, "section headings repeated the category switch");
  // Drafts sit in the rail above the storage foot; the two open-file buttons are square icons beside the heading.
  assert.ok(app.indexOf('aria-label="Local drafts · recently closed"') < app.indexOf('className="startup-canvas-devbar"'));
  assert.doesNotMatch(app, /Open a file<\/h3>/);
  assert.ok(app.indexOf('className="startup-canvas-open-actions"') > app.indexOf('id="startup-canvas-title"'));
  assert.ok(app.indexOf('className="startup-canvas-open-actions"') < app.indexOf('className="startup-canvas-filters"'));
  assert.match(css, /\.startup-canvas-open-btn\.startup-canvas-option-wide \{[^}]*width: 44px; height: 44px/);
  assert.match(css, /\.startup-canvas-layout \{[^}]*grid-template-columns: 296px minmax\(0, 1fr\)/);
  assert.match(css, /\.startup-canvas-options-canvases \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  // Eight cards fill 4 x 2; in three columns Infinity takes two places.
  assert.match(css, /\.startup-canvas-groups:not\(\.is-filtered\) \.startup-canvas-option-infinity \{ grid-column: span 2; \}/);
  assert.match(css, /max-width: 1179px/);
  assert.match(css, /max-width: 1023px/);
  assert.match(css, /\.startup-canvas-search:focus-within/);
  assert.match(css, /\.startup-canvas-chooser \.startup-canvas-devbar-sep/);
});

test("welcome top bar hosts the sign-in control without duplicating the header's dialog", () => {
  assert.match(app, /import AuthenticationControl from "\.\/features\/auth\/AuthenticationControl\.jsx"/);
  assert.match(app, /className="startup-canvas-auth"[\s\S]{0,200}<AuthenticationControl handlesAuthRequired=\{false\}/);
  // The control sits after the search pill, as in the design mock-up.
  assert.ok(app.indexOf('className="startup-canvas-search"') < app.indexOf('className="startup-canvas-auth"'));
  // The sign-in dialog lives in <body>; the welcome Tab-trap must not steal focus from it.
  assert.match(app, /target\.closest\("\.auth-dialog-backdrop"\)/);
  assert.match(css, /\.startup-canvas-auth \.auth-control-root \{ position: static;/);
});

test("welcome screen hides the Saved Files buttons from the title bar and rail", () => {
  assert.match(css, /\.app\[data-welcome-open="true"\] \.desktop-app-workspace-trigger,/);
  assert.match(css, /\.app\[data-welcome-open="true"\] \.desktop-app-rail-workspace \{/);
  // Same rule block as the other hidden canvas chrome (display: none !important).
  const block = css.slice(css.indexOf('.app[data-welcome-open="true"] .sketchizi-tool-sidebar'));
  assert.ok(block.indexOf("desktop-app-workspace-trigger") < block.indexOf("display: none !important"));
});

test("the filter for files shows full cards, each with its own drawing", () => {
  const cards = readFileSync(new URL("../src/features/workspace/fileCards.jsx", import.meta.url), "utf8");
  for (const mode of WELCOME_GROUPS.find((group) => group.id === "files").modes) assert.match(cards, new RegExp(`\\n  ${mode}: \\{\\n    tag: "[^"]+", about: "[^"]+",\\n    art: `), mode);
  assert.match(app, /!choices\.length \? <div className="startup-canvas-options startup-canvas-options-files">/);
});
