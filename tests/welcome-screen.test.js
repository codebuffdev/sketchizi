import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEVOPS_STUDIOS } from "../src/features/devops/devopsStudio.js";
import { STUDIO_FILES, studioForFiles, studioForText } from "../src/features/devops/studioForFile.js";
import { WELCOME_CHOICES as CHOICES } from "../src/features/workspace/welcomeChoices.js";
import {
  WELCOME_GROUPS, filterWelcomeGroups, matchesWelcomeQuery, normalizeWelcomeQuery,
} from "../src/features/workspace/welcomeCatalog.js";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/features/workspace/WelcomePage.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles/startup-canvas-chooser.css", import.meta.url), "utf8");

const FILES = DEVOPS_STUDIOS.map(([mode]) => mode);
const modes = (groups) => groups.flatMap((entry) => entry.choices.map((choice) => choice.mode));

test("welcome catalog lays out the blank canvases, Infinity first, then what starts from a file", () => {
  assert.deepEqual(WELCOME_GROUPS.map((group) => group.id), ["brainstorm", "architecture", "planning", "writing", "files"]);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES)), ["infinite", "thinking", "system-design", "network", "todo", "markdown", ...FILES]);
  assert.equal(new Set(WELCOME_GROUPS.flatMap((group) => group.modes)).size, CHOICES.length, "every canvas appears exactly once");
});

test("search matches the placeholder's examples and drops empty sections", () => {
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { query: "mindmap" })), ["thinking"]);
  assert.ok(modes(filterWelcomeGroups(CHOICES, { query: "flowchart" })).includes("system-design"));
  assert.ok(modes(filterWelcomeGroups(CHOICES, { query: "notes" })).includes("markdown"));
  for (const [query, mode] of [["docker", "docker"], ["k8s", "kubernetes"], ["helm", "kubernetes"], ["erd", "sql"], ["tf files", "terraform"], ["pipeline", "actions"]]) assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { query })), [mode], query);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { query: "  STORY  " })), ["infinite"]); // slides are on any canvas
  assert.deepEqual(filterWelcomeGroups(CHOICES, { query: "zzzz-nothing" }), []);
  assert.deepEqual(modes(filterWelcomeGroups(CHOICES, { query: "readme" })), ["markdown"]);
  assert.equal(normalizeWelcomeQuery("  Mind   Map "), "mind map");
  assert.equal(matchesWelcomeQuery(CHOICES[0], WELCOME_GROUPS[0], "freeform canvas"), true);
  assert.equal(matchesWelcomeQuery(CHOICES[0], WELCOME_GROUPS[0], "freeform tasks"), false, "every word must match");
});

test("welcome top bar hosts the sign-in control without duplicating the header's dialog", () => {
  assert.match(app, /import AuthenticationControl from "\.\/features\/auth\/AuthenticationControl\.jsx"/);
  assert.match(app, /account=\{<AuthenticationControl handlesAuthRequired=\{false\}/);
  assert.match(page, /className="startup-canvas-auth">\{account\}/);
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

test("every choice has an icon, words for its button and an example that stays inside its frame", () => {
  for (const choice of CHOICES) {
    assert.ok(choice.label && choice.description && choice.start && choice.example, choice.mode);
    assert.ok(choice.fromFile || choice.icon, choice.mode);
    assert.match(css, new RegExp(`\\[data-canvas="${choice.mode}"\\] \\{ --accent: `), choice.mode);
    const { boxes, texts } = choice.art;
    assert.ok(boxes.length > 3 && texts.length > 3, choice.mode);
    for (const { x, y, w, h } of boxes) assert.ok(x >= 0 && y >= 0 && x + w <= 800 && y + h <= 520, `${choice.mode}: a box leaves the frame`);
    for (const { x, y } of texts) assert.ok(x > 0 && x < 800 && y > 0 && y < 520, `${choice.mode}: a text leaves the frame`);
  }
  assert.deepEqual(Object.keys(STUDIO_FILES), FILES);
});

test("a dropped file finds its studio by its name and, for YAML, by what is in it", async () => {
  for (const [name, text, studio] of [
    ["main.tf", "", "terraform"], ["Schema.SQL", "", "sql"], ["dump.txt", "CREATE TABLE a (id int);", "sql"], ["notes.txt", "create a table", ""],
    ["docker-compose.yml", "version: '3'\nservices:\n  web:\n    image: a\n", "docker"], ["x.yaml", "apiVersion: apps/v1\nkind: Deployment\n", "kubernetes"],
    ["Chart.yaml", "", "kubernetes"], ["chart.zip", "", "kubernetes"], ["ci.yml", "name: CI\non:\n  push:\njobs:\n  a:\n", "actions"], ["ci.yaml", "'on': push\njobs:\n", "actions"],
    ["other.yaml", "a: 1", ""], ["photo.png", "", ""],
  ]) assert.equal(studioForText(name, text), studio, name);
  const several = await studioForFiles([new File(["x"], "readme.md"), new File([""], "a.tf"), new File([""], "b.tf"), new File([""], "c.sql")]);
  assert.equal(several.studio, "terraform");
  assert.deepEqual(several.files.map((file) => file.name), ["a.tf", "b.tf"]);
  assert.deepEqual(await studioForFiles([new File(["x"], "a.png")]), { studio: "", files: [] });
});
