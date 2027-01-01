import { DOCK_SLOTS } from "../../components/app/primaryDockModel.js";
import { SHORTCUT_DEFINITIONS } from "./keyboardShortcutRegistry.js";
import { keysOf, redoCombo } from "./keyNames.js";

const row = (name, ...combos) => ({ name, combos });

/** The keys of the tools come from the registry, so the list and the dock can not differ. */
const TOOLS = DOCK_SLOTS.flatMap((slot) => slot.tools);
/** P is the pen used last. */
const nameOf = (tool, scope) => (scope === "primary" && tool.id === "pen" ? "Pen" : tool.short || tool.label);
const toolRows = (scope, combo) => TOOLS.flatMap((tool) => SHORTCUT_DEFINITIONS
  .filter((definition) => definition.scope === scope && definition.toolId === tool.id)
  .map((definition) => row(nameOf(tool, scope), combo(definition))));

/** What the keyboard can do, in the columns of the window. `mac` picks the keys that differ on a Mac. */
export function shortcutColumns(mac) {
  const tools = toolRows("primary", ({ key }) => key);
  tools.splice(1, 0, { name: "Lasso, then Select again", combos: ["V", "V"], join: "then" });
  return [
    [
      { title: "Everywhere", rows: [
        row("Search", "Ctrl+K"),
        row("Search, second key", "Ctrl+Shift+P"),
        row("Find on the canvas", "Ctrl+F"),
        row("Link to…", "Ctrl+Shift+K"),
        row("Save", "Ctrl+S"),
        row("Undo", "Ctrl+Z"),
        row("Redo", redoCombo(mac)),
        row("Close what is open", "Esc"),
        row("This list", "?"),
      ] },
      { title: "View", rows: [
        row("Fit the drawing", "F"),
        row("Fit the drawing, map open", "1"),
        row("Zoom in", "Ctrl++"),
        row("Zoom out", "Ctrl+-"),
        row("Back to 100%", "Ctrl+0"),
        row("Map", "M"),
        row("Background on or off", "G"),
        row("Light or dark", "Shift+D"),
        row("Focus mode", "Alt+Z"),
      ] },
    ],
    [{ title: "Tools", rows: [...tools, row("Hide or show the tools", "\\"), row("Pin a tool from a menu", "Right-click")] }],
    [
      { title: "Tabs", inApp: true, rows: [
        row("Next tab", "Control+Tab"),
        row("Tab before", "Control+Shift+Tab"),
        row("Next tab, in a browser", "Control+]"),
        row("Tab before, in a browser", "Control+["),
        row("Close tab", "Ctrl+W"),
        row("Open closed tab", "Ctrl+Shift+T"),
        row("Pin, rename, save", "Right-click"),
      ] },
      { title: "Panels", rows: [
        row("Icon library", "/"),
        row("Style of the selection", "Shift+P"),
        row("Export", "Ctrl+Shift+E"),
        row("Ask AI", "Alt+A"),
      ] },
      { title: "On a selected shape", rows: [
        row("Write in it", "Enter"),
        row("Connected shape beside it", "Ctrl+Arrow"),
        row("Copy beside it", "Ctrl+D"),
        row("Lock or unlock", "Ctrl+Shift+L"),
        row("Paste line by line", "Ctrl+Shift+V"),
      ] },
      { title: "While you draw an arrow", rows: [
        row("Finish it", "Enter", "Double-click"),
        row("Turn freely", "Alt"),
        row("Remove a bend", "Alt+Click"),
      ] },
      { title: "Notebook", rows: [row("Last used colour", "Ctrl+Shift+H")] },
    ],
  ];
}

/** The second key of every tool, also of those without a letter of their own. */
export const everyTool = () => ({ title: "Every tool, with Alt and Shift", rows: toolRows("sub", ({ key }) => `Alt+Shift+${key}`) });

/** The groups with only the rows that hold every word of `query`, in the name, the group or the keys. */
export function findShortcuts(groups, query, mac) {
  const words = query.toLowerCase().split(/[\s+]+/).filter(Boolean);
  if (!words.length) return groups;
  return groups.map((group) => ({ ...group, rows: group.rows.filter(({ name, combos }) => {
    const text = `${group.title} ${name}`.toLowerCase(), keys = combos.flatMap((combo) => [...keysOf(combo, mac), ...combo.split("+")]).map((key) => key.toLowerCase());
    return words.every((word) => keys.includes(word) || (word.length > 1 && text.includes(word)));
  }) })).filter((group) => group.rows.length);
}
