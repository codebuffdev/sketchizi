/**
 * Keeps the Mermaid engine out of the first download.
 *
 * Excalidraw loads its Mermaid converter on demand in every place but one: a single static import in
 * dist/prod/index.js, which is enough to pull the whole engine into the entry bundle. This plugin points that
 * import at src/mermaidLazy.js, which has the same (async) signature and loads the converter on first use.
 * The build fails when the import is not found, so an Excalidraw upgrade cannot silently undo it.
 */
const TARGET = /@excalidraw\/excalidraw\/dist\/prod\/index\.js$/;
const STATIC_IMPORT = 'from"@excalidraw/mermaid-to-excalidraw"';
const LAZY_IMPORT = 'from"/src/mermaidLazy.js"';

/** Pure: source of Excalidraw's bundle -> the same source with the static import made lazy. */
export function replaceMermaidImport(code) {
  if (code.split(STATIC_IMPORT).length !== 2) {
    throw new Error("Expected exactly one static mermaid-to-excalidraw import in Excalidraw. Check scripts/vite-lazy-mermaid-plugin.mjs after the upgrade.");
  }
  return code.replace(STATIC_IMPORT, LAZY_IMPORT);
}

export function lazyMermaidPlugin() {
  let replaced = false;
  return {
    name: "sketchizi-lazy-mermaid",
    apply: "build",
    enforce: "pre",
    buildStart() { replaced = false; },
    transform(code, id) {
      if (!TARGET.test(id.split("?")[0])) return null;
      replaced = true;
      return { code: replaceMermaidImport(code), map: null };
    },
    buildEnd(error) {
      if (!error && !replaced) this.error("Excalidraw's production bundle was not found, so Mermaid could not be made lazy.");
    },
  };
}
