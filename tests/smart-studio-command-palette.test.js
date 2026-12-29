import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { getCommandPaletteShortcut, isCommandPaletteShortcut, isMacPlatform } from "../src/features/commands/platformShortcut.js";
import { getInfrastructureInsertTargets } from "../src/features/commands/engineeringCommandCatalog.js";
import { bestMatches, rankCommands } from "../src/features/commands/commandPaletteSearch.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("shortcut hint is platform aware and Ctrl/Cmd+K is recognised", () => {
  assert.equal(getCommandPaletteShortcut({ platform: "MacIntel" }).label, "⌘K");
  assert.equal(getCommandPaletteShortcut({ userAgentData: { platform: "macOS" } }).label, "⌘K");
  assert.equal(getCommandPaletteShortcut({ platform: "Win32" }).label, "Ctrl+K");
  assert.equal(getCommandPaletteShortcut({ platform: "Linux x86_64" }).label, "Ctrl+K");
  assert.equal(isMacPlatform({ platform: "", userAgent: "Mozilla/5.0 (Macintosh)" }), true);
  assert.equal(isCommandPaletteShortcut({ ctrlKey: true, key: "k" }), true);
  assert.equal(isCommandPaletteShortcut({ metaKey: true, key: "K" }), true);
  assert.equal(isCommandPaletteShortcut({ ctrlKey: true, shiftKey: true, key: "k" }), false);
  assert.equal(isCommandPaletteShortcut({ key: "k" }), false);
});

test("engineering insert targets cover AWS, Kubernetes and Networking with real catalog icons", () => {
  const targets = getInfrastructureInsertTargets();
  const ids = new Set(targets.map((target) => target.id));
  for (const id of ["ec2", "s3", "rds", "vpc", "eks", "lambda"]) assert.ok(ids.has(`insert.aws.${id}`), id);
  for (const id of ["pod", "deployment", "service", "ingress", "configmap"]) assert.ok(ids.has(`insert.kubernetes.${id}`), id);
  assert.ok(targets.some((target) => target.provider === "networking"));
  assert.equal(ids.size, targets.length, "command ids are unique");
  for (const target of targets) assert.ok(target.icon?.id && target.icon?.name, target.id);
});

test("fuzzy search finds engineering commands by service name", () => {
  const commands = getInfrastructureInsertTargets().map((target) => ({ id: target.id, label: target.label, description: target.description, keywords: target.keywords, category: "Insert Cloud & Infra" }));
  assert.equal(rankCommands(commands, "ec2")[0].id, "insert.aws.ec2");
  assert.equal(rankCommands(commands, "ingress")[0].id, "insert.kubernetes.ingress");
  assert.ok(rankCommands(commands, "lmbd").some((command) => command.id === "insert.aws.lambda"));
  assert.ok(rankCommands(commands, "k8s pod").some((command) => command.id === "insert.kubernetes.pod"));
});

test("command palette opens on Ctrl/Cmd+K and exposes the platform hint", async () => {
  const hook = await read("src/features/navigation/useCommandPalette.js");
  const palette = await read("src/components/app/CommandPalette.jsx");
  const header = await read("src/components/app/DesktopAppHeader.jsx");
  assert.match(hook, /isCommandPaletteShortcut\(event\)/);
  assert.match(hook, /monaco-editor, \.cm-editor/);
  assert.match(palette, /COMMAND_PALETTE_ENTER_MS = 200/);
  assert.match(palette, /COMMAND_PALETTE_EXIT_MS = 130/);
  assert.match(palette, /ArrowDown[\s\S]*ArrowUp[\s\S]*Enter[\s\S]*Escape/);
  // The visible header pill was replaced by the Workspace icon button; the
  // global shortcut and the menu / rail "Search" entries remain.
  assert.doesNotMatch(header, /desktop-app-command-trigger/);
  assert.match(header, /paletteShortcut\.label/);
  assert.match(header, /Search Commands/);
  assert.doesNotMatch(header, />Ctrl\+K<\/kbd>/);
});

test("command palette motion styling and removed Validate Arch entries", async () => {
  const css = await read("src/styles/smart-studio.css");
  assert.match(css, /sk-palette-in 200ms/);
  assert.match(css, /sk-palette-out 130ms/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /rgba\(255, 255, 255, 0\.1\)/);
  assert.match(css, /rgba\(15, 23, 42, 0\.08\)/);
  assert.doesNotMatch(css, /smart-studio-pill|smart-studio-popover/);
  const header = await read("src/components/app/DesktopAppHeader.jsx");
  assert.doesNotMatch(header, /SmartStudioPill|Validate Arch|onRunArchitectureValidation|onOpenKubernetesStudio|onOpenDockerComposeStudio|onOpenSystemDesignReview/);
});

test("command registry groups engineering actions", async () => {
  const registry = await read("src/features/commands/commandRegistry.js");
  assert.ok(registry.includes('id: "templates.design-catalog"'));
  // Studios are reachable from Ctrl/Cmd+K; validation and design review stay removed.
  for (const id of ["studios.kubernetes", "studios.docker-compose"])
    assert.ok(registry.includes(`id: "${id}"`), id);
  for (const id of ["review.architecture", "studios.system-design-review"])
    assert.ok(!registry.includes(`id: "${id}"`), id);
  assert.match(registry, /TEMPLATES\.map/);
  assert.match(registry, /getInfrastructureInsertTargets\(\)\.map/);
  assert.doesNotMatch(registry, /Export Diagram \/ YAML \/ PNG|export\.diagram-yaml-png/);
});

test("header Workspace icon button toggles a quick popover instead of navigating away", async () => {
  const header = await read("src/components/app/DesktopAppHeader.jsx");
  const popover = await read("src/components/app/WorkspaceQuickPopover.jsx");
  const app = await read("src/App.jsx");
  const css = await read("src/styles/header-redesign.css");
  assert.match(header, /className=\{`desktop-app-workspace-button/);
  assert.match(header, /"Open Postgres DB Files" : "Open Saved Files"/);
  assert.match(header, /"Saved Files \(Synced\)" : "Saved Files"/);
  assert.match(header, /setIsWorkspacePopoverOpen\(\(open\) => !open\)/);
  // Explicit inline cloud/database icon (saved state swaps in a check): no icon-font / import dependency.
  assert.match(header, /\{isWorkspacePopoverOpen \? <WorkspaceOpenIcon \/> : <WorkspaceClosedIcon \/>\}/);
  // Popover: Escape + outside click, Full View, project pills, chapter rows, quick create.
  assert.match(popover, /closeOnEscape\(\(\) => \{/);
  assert.match(popover, /pointerdown/);
  assert.match(popover, /aria-label="Open Dashboard"/);
  assert.match(popover, /Switch files without leaving the editor/);
  assert.match(popover, /\+ New file in \{project\?\.name\}/);
  assert.doesNotMatch(popover, /formatChapterLabel/);
  // The Dashboard opens as an in-app overlay owned by the header; chapters open in the editor.
  assert.match(header, /onOpenDashboard=\{\(\) => \{ void openDashboardOverlay\(\); \}\}/);
  assert.match(app, /onOpenWorkspaceDiagram=\{openWorkspaceDiagram\}/);
  assert.match(app, /onCreateWorkspaceChapter=\{createWorkspaceChapter\}/);
  assert.match(css, /\.workspace-popover \{[\s\S]*?border-radius: 1[46]px;/);
  assert.match(css, /#10b981/);
});

test("the Saved Files panel opens on the files used last and can create every kind of file", async () => {
  const popover = await read("src/components/app/WorkspaceQuickPopover.jsx");
  const tabs = await read("src/hooks/useWorkspaceTabs.js");
  const list = (source, name) => source.match(new RegExp(`${name} = Object\\.freeze\\(([\\s\\S]*?)\\);`))[1];
  const labels = list(await read("src/features/workspace/filePreview.js"), "FILE_KIND_LABELS").match(/\w+(?=\]?: ")/g).filter((kind) => kind !== "frames");
  const kinds = list(await read("src/features/workspace/newFileDocument.js"), "NEW_FILE_KINDS").match(/\w+/g);
  const plain = { SYSTEM_DESIGN_TAB_MODE: "system-design", THINKING_TAB_MODE: "thinking", MARKDOWN_TAB_MODE: "markdown", NETWORK_TAB_MODE: "network" };
  assert.match(popover, /useState\(RECENT\)/);
  assert.match(popover, /recentFiles\(projects, chaptersByProject, recent \? RECENT_COUNT : Infinity\)/);
  // The panel offers the kinds by their labels: they must be the ones a new file can be.
  assert.match(popover, /Object\.entries\(NEW_FILE_LABELS\)/);
  assert.equal(kinds.length, 5);
  assert.deepEqual(labels.map((kind) => plain[kind] || kind).sort(), kinds.map((kind) => plain[kind] || kind).sort());
  assert.match(popover, /onCreateChapter\?\.\(project, name, newKind\)/);
  assert.match(tabs, /document: newFileDocument\(kind, chapterName\)/);
  // Lists kept on this device have no documents, so the kind is stored with them.
  assert.match(popover, /withKinds\(readDiagramRows\(result\)\)/);
  const css = await read("src/styles/header-redesign.css");
  assert.ok(Number(css.match(/\.workspace-popover \{[\s\S]*?z-index: (\d+)/)[1]) > 10040, "not under the tool sidebar");
});

test("the search puts the best match first and shows at most nine", () => {
  const command = (id, label, keywords = []) => ({ id, label, keywords });
  const all = [command("a", "Toggle Minimap", ["chart"]), command("b", "Group chat"), command("templates.open.chat-app", "Template: Chat app"),
    ...Array.from({ length: 12 }, (_, index) => command(`x${index}`, `Zoom ${index}`))];
  assert.deepEqual(bestMatches(all, "cha").best.map((item) => item.id), ["templates.open.chat-app", "b", "a"]);
  const zoom = bestMatches(all, "zoom");
  assert.equal(zoom.best.length, 9);
  assert.equal(zoom.more, 3);
  assert.deepEqual(bestMatches(all, "qqq"), { best: [], more: 0 });
});
