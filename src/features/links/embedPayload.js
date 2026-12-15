// What a `sketchizi-diagram` fence holds. Line 1 is always the address (so older versions and the link index keep
// working); optional `key: value` lines after it carry a copy of the picture, so the document is self-contained:
//
//   ```sketchizi-diagram
//   sketchizi://tab/canvas-9
//   name: Auth flow
//   at: 1767000000000
//   svg: PHN2ZyB4bWxucz0i...        (base64 of the SVG)
//   ```
//
// The picture then travels with the document (file, cloud, another device) and survives the source canvas being
// deleted. An address of `static` means the diagram was frozen on purpose: it has no source and never updates.
// Pure, so it runs in Node tests.

export const STATIC_ADDRESS = "static";
export const MAX_EMBED_SVG_CHARS = 600_000; // SVG text including its embedded scene; base64 adds a third

const toBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromBase64 = (b64) => {
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** `{ address, snapshot: { svg, name, at } | null }`. Tolerates the old one-line form and damaged payloads. */
export function parseEmbedCode(code) {
  const lines = String(code ?? "").split(/\r?\n/);
  const address = (lines[0] || "").trim();
  const fields = {};
  for (const line of lines.slice(1)) {
    const at = line.indexOf(":");
    if (at > 0) fields[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  let svg = "";
  if (fields.svg) { try { svg = fromBase64(fields.svg); } catch { svg = ""; } }
  const snapshot = svg.startsWith("<svg") ? { svg, name: fields.name || "", at: Number(fields.at) || 0 } : null;
  return { address, snapshot };
}

/** Builds the fence body. A missing or oversized snapshot is left out, never truncated. */
export function buildEmbedCode(address, snapshot = null) {
  const lines = [String(address || "").trim()];
  if (snapshot && typeof snapshot.svg === "string" && snapshot.svg.startsWith("<svg") && snapshot.svg.length <= MAX_EMBED_SVG_CHARS) {
    if (snapshot.name) lines.push(`name: ${String(snapshot.name).replace(/[\r\n]+/g, " ")}`);
    if (snapshot.at) lines.push(`at: ${Math.trunc(snapshot.at)}`);
    lines.push(`svg: ${toBase64(snapshot.svg)}`);
  }
  return lines.join("\n");
}

/** True when writing `snapshot` would change what the document already holds. */
export const snapshotChanged = (current, next) => !current || current.svg !== next.svg || (current.name || "") !== (next.name || "");
