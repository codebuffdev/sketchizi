import { useLayoutEffect, useRef } from "react";

/**
 * One panel at a time. Every panel and tool menu says here when it is open; the one that opens closes the one that was,
 * however it was opened: by its button, by a key or from another panel. A panel that stays (a pinned icon library, the AI
 * chat) is left open, but it closes the others too when it opens.
 */
const openPanels = new Map(); // id -> { current: { close, stays } }

/** Closes what is open, but for `except` and the panels that stay. Picking a tool does it as well. */
export function closeOpenPanels(except = null) {
  for (const [id, panel] of [...openPanels]) if (id !== except && !panel.current.stays) panel.current.close();
}

/** Says that the panel is open; returns the function that says it is not any more. */
export function announcePanel(id, panel) {
  closeOpenPanels(id);
  openPanels.set(id, panel);
  return () => { if (openPanels.get(id) === panel) openPanels.delete(id); };
}

export default function useOnePanel(id, open, close, stays = false) {
  const panel = useRef(null);
  panel.current = { close, stays };
  useLayoutEffect(() => (open ? announcePanel(id, panel) : undefined), [id, open]);
}
