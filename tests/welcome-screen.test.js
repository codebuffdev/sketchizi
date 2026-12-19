import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  WELCOME_CATEGORIES, WELCOME_INTENTS, WELCOME_GROUPS, filterWelcomeGroups, matchesWelcomeQuery, normalizeWelcomeQuery,
} from "../src/features/workspace/welcomeCatalog.js";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles/startup-canvas-chooser.css", import.meta.url), "utf8");

const CHOICES = [
  { mode: "infinite", label: "Infinity", description: "A freeform canvas with no page boundaries.", tag: "Freeform" },
  { mode: "thinking", label: "Thinking Board", description: "Brainstorm, connect ideas, and map out messy thoughts.", tag: "Brainstorm" },
  { mode: "system-design", label: "System Design", description: "Architect systems, simulate load & export stacks.", tag: "Architecture" },
  { mode: "storyboards", label: "Storyboards", description: "Sequence multi-frame boards & step-by-step walkthroughs.", tag: "Sequential" },
  { mode: "todo", label: "Todo", description: "Plan and track tasks for your canvas.", tag: "Tasks" },
  { mode: "pages", label: "Pages", description: "Organize your work across separate pages.", tag: "Structured" },
  { mode: "markdown", label: "Markdown", description: "Write Markdown with a live, MarkText-style preview.", tag: "Documentation" },
];
const modes = (groups) => groups.flatMap((entry) => entry.choices.map((choice) => choice.mode));

test("welcome catalog lays out the design's four sections, Infinity first", () => {
  assert.deepEqual(WELCOME_GROUPS.map((group) => group.id), ["brainstorm", "architecture", "planning", "writing"]);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES)), ["infinite", "thinking", "system-design", "storyboards", "todo", "pages", "markdown"]);
  assert.equal(new Set(WELCOME_GROUPS.flatMap((group) => group.modes)).size, CHOICES.length, "every canvas appears exactly once");
});

test("category tabs and intent chips cover the same four categories", () => {
  assert.deepEqual(WELCOME_CATEGORIES.map((category) => category.id), ["all", "brainstorm", "planning", "architecture", "writing"]);
  assert.deepEqual(WELCOME_INTENTS.map((intent) => intent.label), ["Brainstorm", "Plan Project", "Architect Systems", "Document & Write"]);
  for (const intent of WELCOME_INTENTS) assert.ok(WELCOME_CATEGORIES.some((category) => category.id === intent.category));
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { category: "writing" })), ["pages", "markdown"]);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { category: "planning" })), ["todo"]);
});

test("search matches the placeholder's examples and drops empty sections", () => {
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { query: "mindmap" })), ["thinking"]);
  assert.ok(modes(filterWelcomeGroups(CHOICES, { query: "flowchart" })).includes("system-design"));
  assert.ok(modes(filterWelcomeGroups(CHOICES, { query: "notes" })).includes("markdown"));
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
  assert.match(app, /Pick a canvas or continue where you left off/);
  assert.match(app, /role="toolbar" aria-label="Canvas categories"/);
  assert.match(app, /aria-pressed=\{/);
  // The quick-starter chips repeated the category switch, so the markup carries the switch only.
  assert.doesNotMatch(app, /What are you working on today\?/);
  assert.match(app, /startup-canvas-empty/);
  assert.match(app, /onClick=\{\(\) => chooseStartupCanvas\(choice\.mode\)\}/);
});

test("welcome styles keep the two-row section grid and are responsive", () => {
  assert.match(css, /\.startup-canvas-groups \{ display: grid; grid-template-columns: repeat\(12, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.startup-canvas-group-planning \{ grid-column: span 4; \}/);
  assert.match(css, /\.startup-canvas-group-writing \{ grid-column: span 8; \}/);
  assert.match(css, /\.startup-canvas-groups\.is-filtered > \.startup-canvas-group \{ grid-column: 1 \/ -1; \}/);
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
