// Host-provided fonts for the text dock. Excalidraw has no serif face and no Inter / JetBrains Mono, so, like Kalam
// (id 4), they are registered on the shared FONT_FAMILY enum under ids Excalidraw does not use (20+) and loaded
// from Google Fonts (see the @import in styles.css). Until a face has loaded the browser draws the CSS fallback.

import { FONT_FAMILY } from "@excalidraw/excalidraw";

export const HOST_FONTS = Object.freeze([["Inter", 20], ["JetBrains Mono", 21], ["Instrument Serif", 22]]);

export function registerHostFonts() {
  for (const [name, id] of HOST_FONTS) if (FONT_FAMILY[name] === undefined) FONT_FAMILY[name] = id;
  if (typeof document !== "undefined") {
    for (const [name] of HOST_FONTS) document.fonts?.load(`16px "${name}"`, "Aa").catch(() => {});
  }
}
