import { useEffect, useState } from "react";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import "./CanvasContextMenu.css";

const STAYS = new Set(["Tab", "Enter", " ", "Shift", "Control", "Alt", "Meta", "ArrowUp", "ArrowDown", "Escape", "ContextMenu", "F10"]);

/** The editor's right-click menu: Escape and the arrow keys work in it, and what floats over the drawing makes way (see the CSS). */
export default function CanvasContextMenu({ api, canvasRootRef }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const unsubscribe = api?.onChange?.((_elements, state) => setOpen(Boolean(state?.contextMenu)));
    return () => { unsubscribe?.(); setOpen(false); };
  }, [api]);
  useEffect(() => {
    if (!open) return undefined;
    const page = document.documentElement;
    const close = () => api.updateScene({ appState: { contextMenu: null } });
    const onKey = (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const rows = [...(canvasRootRef.current?.querySelectorAll(".context-menu button") || [])].filter((row) => row.offsetParent);
        if (!rows.length) return;
        event.preventDefault(); event.stopImmediatePropagation();
        const at = rows.indexOf(document.activeElement), down = event.key === "ArrowDown";
        rows[at < 0 ? (down ? 0 : rows.length - 1) : (at + (down ? 1 : -1) + rows.length) % rows.length].focus();
      } else if ((event.key === "Enter" || event.key === " ") && document.activeElement?.closest(".context-menu")) {
        event.preventDefault(); event.stopImmediatePropagation(); // the editor would open the shape's text as well
        document.activeElement.click();
      }
    };
    // A shortcut does its work and the menu does not stay behind. On release: the app's own shortcuts keep the press to themselves.
    const onKeyUp = (event) => { if (!STAYS.has(event.key)) close(); };
    page.setAttribute("data-canvas-menu", "");
    const forget = closeOnEscape(close);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => { page.removeAttribute("data-canvas-menu"); forget(); window.removeEventListener("keydown", onKey, true); window.removeEventListener("keyup", onKeyUp, true); };
  }, [open, api, canvasRootRef]);
  return null;
}
