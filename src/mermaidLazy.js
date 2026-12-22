// Same signature as the converter's own export. scripts/vite-lazy-mermaid-plugin.mjs points Excalidraw's one static import here.
export async function parseMermaidToExcalidraw(...args) {
  const converter = await import("@excalidraw/mermaid-to-excalidraw");
  return converter.parseMermaidToExcalidraw(...args);
}
