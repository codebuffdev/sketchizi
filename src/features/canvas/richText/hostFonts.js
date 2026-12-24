// Host-provided fonts for the text dock. Excalidraw ships no JetBrains Mono or Zed Mono, so, like Kalam (id 4), they are
// registered on the shared FONT_FAMILY enum under ids Excalidraw does not use (21, 22); main.jsx bundles the files. Until they have loaded the browser draws the CSS fallback monospace.

import { FONT_FAMILY } from "@excalidraw/excalidraw";

export const HOST_FONTS = Object.freeze([["JetBrains Mono", 21], ["Zed Mono", 22]]);

export function registerHostFonts() {
  for (const [name, id] of HOST_FONTS) if (FONT_FAMILY[name] === undefined) FONT_FAMILY[name] = id;
  if (typeof document !== "undefined") {
    for (const [name] of HOST_FONTS) document.fonts?.load(`16px "${name}"`, "Aa").catch(() => {});
  }
}
