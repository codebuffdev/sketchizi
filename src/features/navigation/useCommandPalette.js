import { isDialogOpen } from "../hud/openDialog.js";
import { useCallback, useEffect, useState } from "react";
import { isCommandPaletteShortcut, isFindShortcut } from "../commands/platformShortcut.js";

export function useCommandPalette({ closeNativeMenu, canFindRef }) {
  const [finding, setFinding] = useState(false); // opened with Ctrl+F: only what is written on the canvas
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  const openCommandPalette = useCallback((how) => {
    closeNativeMenu?.();
    setFinding(how === "find");
    setCommandPaletteOpen(true);
  }, [closeNativeMenu]);

  const closeCommandPalette = useCallback(() => setCommandPaletteOpen(false), []);
  const toggleCommandPalette = useCallback(() => {
    if (commandPaletteOpen) closeCommandPalette();
    else openCommandPalette();
  }, [commandPaletteOpen, closeCommandPalette, openCommandPalette]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (isFindShortcut(event) && canFindRef?.current) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        if (!isDialogOpen(window, ".sketchizi-command-palette")) openCommandPalette("find");
        return;
      }
      const isLegacyShortcut = !event.altKey
        && event.shiftKey
        && (event.ctrlKey || event.metaKey)
        && event.key.toLowerCase() === "p";
      let isShortcut = isLegacyShortcut;
      if (!isShortcut && isCommandPaletteShortcut(event)) {
        // Code editors (Monaco / CodeMirror in the studios) use Ctrl+K as a
        // chord prefix; leave it to them. Everywhere else Ctrl/Cmd+K opens
        // the palette, including over Excalidraw's own Ctrl+K link shortcut.
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest(".monaco-editor, .cm-editor")) return;
        if (event.repeat) {
          event.preventDefault();
          return;
        }
        isShortcut = true;
      }
      if (!isShortcut) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      toggleCommandPalette();
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [canFindRef, openCommandPalette, toggleCommandPalette]);

  return { commandPaletteOpen, finding, openCommandPalette, closeCommandPalette, toggleCommandPalette };
}
