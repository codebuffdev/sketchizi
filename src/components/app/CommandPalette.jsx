import { ICON_LIBRARY_MARK } from "../../features/icon-library/iconLibraryMark.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { focusVisibleCanvas } from "../../features/canvas/presetShapeInsertion.js";
import { createPortal } from "react-dom";
import { bestMatches, describeCommand } from "../../features/commands/commandPaletteSearch.js";
import { canvasTexts, findTexts, showText } from "../../features/canvas/canvasText.js";
import { useDrawerPresence } from "../../features/navigation/useDrawerPresence.js";

// Palette motion: 200ms scale-blur enter, 130ms exit (see styles/smart-studio.css).
export const COMMAND_PALETTE_ENTER_MS = 200;
export const COMMAND_PALETTE_EXIT_MS = 130;

const RECENT_STORAGE_KEY = "sketchizi.command-palette.recent.v1";
const MAX_RECENT_COMMANDS = 5;
const OFTEN = 6;
const RECENT_FILES = 4;
const ROWS = 9; // what fits without scrolling
/** What the list offers until it knows what this person uses. */
const USED_OFTEN = ["view.fit-canvas", "export.image", "tools.text-to-diagram", "templates.design-catalog", "tools.icon-library", "application.shortcuts"];

const BOXES = "M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4";
const TILES = "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14a3 3 0 1 0 .01 0";
const ICONS = [
  [/^templates\.open|^studios\.system-design|^insert\./, BOXES],
  [/^studios\./, "M5 6c0-1.7 3-3 7-3s7 1.3 7 3-3 3-7 3-7-1.3-7-3v12c0 1.7 3 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3 3 7 3s7-1.3 7-3"],
  [/icon-library/, ICON_LIBRARY_MARK],
  [/^templates\.|^notes\./, TILES],
  [/^tools\./, "M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z"],
  [/^export\.|save/, "M12 4v11M7 10.5l5 5 5-5M5 20h14"],
  [/zoom-in|files\.new/, "M12 5v14M5 12h14"], [/zoom-out/, "M6 12h12"],
  [/fit-canvas|reset-zoom/, "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"],
  [/present|tour/, "M4 6h16v12H4zM10.5 9.5v5l4-2.5z"],
  [/grid|minimap/, "M8 3v18M16 3v18M3 8h18M3 16h18"],
  [/grammar/, "M5 12.5l4.5 4.5L19 7.5"],
  [/^collaboration/, "M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M3 20c0-4 2.500-6 6-6s6 2 6 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3 2.700 3 5.500"],
  [/^files/, "M3 6h6l2 2.5h10V19H3z"],
  [/^links/, "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.200 1.200M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.200-1.200"],
  [/./, "M4 7h16M4 12h16M4 17h16"],
];
const iconFor = (command) => command.path || ICONS.find(([test]) => test.test(command.id))[1];
const isContextual = (command) => {
  try { return (typeof command.contextual === "function" ? command.contextual() : command.contextual) === true; } catch { return false; }
};

/** Finds files, tools, templates and what is written on the canvas (`find`: only that). `files`: [{ id, name, kind, path, mode, isOpen, open }], the open tabs first, then the newest. */
function CommandPalette({ open, onClose, commands, files = [], find = false, canvasApi = null, onExecute }) {
  const inputRef = useRef(null);
  const resultsRef = useRef(null);
  const { present, phase } = useDrawerPresence(open, COMMAND_PALETTE_EXIT_MS);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentCommandIds, setRecentCommandIds] = useState([]);

  useEffect(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem(RECENT_STORAGE_KEY) || "[]");
      if (Array.isArray(stored)) setRecentCommandIds(stored.filter((id) => typeof id === "string").slice(0, MAX_RECENT_COMMANDS));
    } catch {
      setRecentCommandIds([]);
    }
  }, []);

  const availableCommands = useMemo(() => commands.filter((command) => {
    try { return command.available?.() !== false; } catch { return false; }
  }), [commands]);

  const fileRows = useMemo(() => files.map((file) => ({ ...file, id: `file:${file.id}`, label: file.name, execute: file.open })), [files]);
  const textRows = useMemo(() => (open && canvasApi ? canvasTexts(canvasApi.getSceneElements()) : [])
    .map((row) => ({ ...row, id: `text:${row.id}`, label: row.name, kind: `${row.kind} on this canvas`, execute: () => showText(canvasApi, row.target) })), [canvasApi, open]);
  const { sections, more } = useMemo(() => {
    if (find) {
      const { best, more: left } = findTexts(textRows, query);
      return { sections: best.length ? [{ category: "On this canvas", commands: best.map((row) => ({ ...row, kind: row.kind.split(" ")[0] })) }] : [], more: left };
    }
    if (query.trim()) {
      const { best, more: left } = bestMatches([...fileRows, ...availableCommands, ...findTexts(textRows, query, Infinity).best], query);
      return { sections: best.length ? [{ category: "Best matches", commands: best }] : [], more: left };
    }
    const byId = new Map(availableCommands.map((command) => [command.id, command]));
    const now = availableCommands.filter(isContextual).slice(0, 3);
    const often = [...new Set([...recentCommandIds, ...USED_OFTEN])].map((id) => byId.get(id)).filter((command) => command && !now.includes(command));
    const here = fileRows.filter((file) => file.isOpen).slice(0, RECENT_FILES);
    const recent = fileRows.filter((file) => !file.isOpen).slice(0, RECENT_FILES);
    const room = Math.max(3, Math.min(OFTEN, ROWS - now.length - here.length - recent.length));
    return { sections: [
      { category: "Open now", commands: here },
      { category: "Relevant now", commands: now },
      { category: "Recent files", commands: recent },
      { category: "Used often", commands: often.slice(0, room) },
    ].filter((section) => section.commands.length), more: 0 };
  }, [availableCommands, fileRows, find, query, recentCommandIds, textRows]);

  const displayedCommands = useMemo(
    () => sections.flatMap((section) => section.commands),
    [sections],
  );

  // Emptied once it is gone, not on opening: someone who types straight after Ctrl+K would add to the last search.
  // A layout effect, so that it is empty in the same moment as it goes.
  useLayoutEffect(() => {
    if (present) return;
    setQuery("");
    setSelectedIndex(0);
  }, [present]);

  // Before the first paint: a letter typed straight after Ctrl+K belongs here, not to the canvas (D and O pick tools there).
  useLayoutEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // The canvas takes the keyboard back, or Ctrl+Z would do nothing after a command. Not when the command opened something of its own.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    const closed = wasOpenRef.current && !open;
    wasOpenRef.current = open;
    if (!closed) return undefined;
    const timer = window.setTimeout(() => { if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest(".sketchizi-command-palette-overlay")) focusVisibleCanvas(); }, 60);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setSelectedIndex((current) => Math.min(current, Math.max(displayedCommands.length - 1, 0)));
  }, [displayedCommands.length]);

  // Keep the keyboard-selected row visible while arrowing through long lists.
  useEffect(() => {
    if (!open) return;
    resultsRef.current?.querySelector(".sketchizi-command-item.selected")?.scrollIntoView?.({ block: "nearest" });
  }, [open, selectedIndex, sections]);

  if (!present || typeof document === "undefined") return null;

  const executeSelected = (command) => {
    if (!command) return;
    if (/^(file|text):/.test(command.id)) { onClose(); onExecute(command); return; }
    const nextRecentIds = [command.id, ...recentCommandIds.filter((id) => id !== command.id)]
      .slice(0, MAX_RECENT_COMMANDS);
    setRecentCommandIds(nextRecentIds);
    try {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(nextRecentIds));
    } catch {
      // Recent commands are a convenience; execution must still work if storage is unavailable.
    }
    onClose();
    onExecute(command);
  };

  let flattenedIndex = 0;
  const palette = (
    <div className="sketchizi-command-palette-overlay" role="presentation" data-motion={open ? phase : "exit"} onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section
        className="sketchizi-command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Sketchizi command palette"
      >
        <div className="sketchizi-command-head">
        <label className="sketchizi-command-search-wrap">
          <span className="sketchizi-command-search-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" />
            </svg>
          </span>
          <input
            ref={inputRef}
            className="sketchizi-command-search"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setSelectedIndex(0); }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setSelectedIndex((current) => displayedCommands.length ? (current + 1) % displayedCommands.length : 0);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setSelectedIndex((current) => displayedCommands.length ? (current - 1 + displayedCommands.length) % displayedCommands.length : 0);
              } else if (event.key === "Enter") {
                event.preventDefault();
                executeSelected(displayedCommands[selectedIndex]);
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                onClose();
              }
            }}
            type="search"
            placeholder={find ? "Find on this canvas" : "Search files, tools and templates"}
            aria-label="Search commands"
            autoComplete="off"
            spellCheck="false"
          />
        </label>
        <button type="button" className="sketchizi-command-close" onClick={onClose} aria-label="Close command palette">Esc <span>closes</span></button>
        </div>

        <div className="sketchizi-command-results" role="listbox" aria-label="Commands" ref={resultsRef}>
          {sections.length === 0 ? (
            <p className="sketchizi-command-empty" role="status">{!find ? "Nothing matches. Try “template”, “zoom” or “kubernetes”." : query.trim() ? "Nothing on this canvas says that." : "Nothing is written on this canvas yet."}</p>
          ) : sections.map((group) => (
            <div className="sketchizi-command-group" key={group.category} data-category={group.category} role="group" aria-label={group.category}>
              <div className="sketchizi-command-group-title" aria-hidden="true">{group.category}</div>
              {group.commands.map((command) => {
                const index = flattenedIndex++;
                const selected = index === selectedIndex;
                const { name, kind } = /^(file|text):/.test(command.id) ? command : describeCommand(command);
                return (
                  <button
                    key={command.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    aria-label={[command.label, kind].filter(Boolean).join(", ")}
                    title={command.description}
                    className={selected ? "sketchizi-command-item selected" : "sketchizi-command-item"}
                    onMouseMove={() => setSelectedIndex(index)}
                    onClick={() => executeSelected(command)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" data-canvas={command.mode}><path d={iconFor(command)} /></svg>
                    <strong>{name}</strong>
                    {kind && <small>{kind}</small>}
                    {command.shortcut && <kbd>{command.shortcut.replace(/\+(?=.)/g, " ")}</kbd>}
                  </button>
                );
              })}
            </div>
          ))}
          {more > 0 && <p className="sketchizi-command-more">{more} more. Type more of the name to find {more === 1 ? "it" : "them"}.</p>}
        </div>

      </section>
    </div>
  );

  return createPortal(palette, document.body);
}

export default CommandPalette;
