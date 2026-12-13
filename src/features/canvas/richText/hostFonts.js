// Host-provided font for the text dock. Excalidraw ships no JetBrains Mono, so, like Kalam (id 4), it is registered on
// the shared FONT_FAMILY enum under an id Excalidraw does not use (21) and loaded from Google Fonts (see the @import in
// styles.css). Until it has loaded the browser draws the CSS fallback monospace.

import { FONT_FAMILY } from "@excalidraw/excalidraw";

export const HOST_FONTS = Object.freeze([["JetBrains Mono", 21]]);

export function registerHostFonts() {
  for (const [name, id] of HOST_FONTS) if (FONT_FAMILY[name] === undefined) FONT_FAMILY[name] = id;
  if (typeof document !== "undefined") {
    for (const [name] of HOST_FONTS) document.fonts?.load(`16px "${name}"`, "Aa").catch(() => {});
  }
}
