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
// deleted. An address of `static` means the diagram was frozen on purpose: it never updates. A frozen diagram keeps
// the canvas it came from in a `from: <address>` line, so it can be unfrozen (linked to that canvas again) later.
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

// A caption is one more optional `caption: <text>` line. It is kept apart from parse/build above so the picture can be
// refreshed (buildEmbedCode) without touching it: callers re-apply it with withEmbedCaption.
export const MAX_EMBED_CAPTION_CHARS = 300;
const cleanCaption = (text) => String(text ?? "").replace(/[\r\n]+/g, " ").slice(0, MAX_EMBED_CAPTION_CHARS);

/** The caption stored in an embed fence body ("" when there is none). */
export function parseEmbedCaption(code) {
  for (const line of String(code ?? "").split(/\r?\n/).slice(1)) {
    if (/^caption\s*:/.test(line)) return line.slice(line.indexOf(":") + 1).replace(/^ /, "");
  }
  return "";
}

/** The same fence body with its caption set (or removed when blank). The address stays on line 1. */
export function withEmbedCaption(code, caption) {
  const lines = String(code ?? "").split(/\r?\n/);
  const rest = lines.slice(1).filter((line) => !/^caption\s*:/.test(line));
  const text = cleanCaption(caption);
  return [lines[0] || "", ...(text.trim() ? [`caption: ${text}`] : []), ...rest].join("\n");
}

// An embed can also pin its own picture theme (`theme: light` or `theme: dark`), independent of the source canvas.
// Kept apart from parse/build like the caption, so refreshing the picture never drops it: re-apply with withEmbedTheme.
export const EMBED_THEMES = Object.freeze(["light", "dark"]);

/** `"light"`, `"dark"` or `""` (follow the source canvas) from an embed fence body. */
export function parseEmbedTheme(code) {
  for (const line of String(code ?? "").split(/\r?\n/).slice(1)) {
    const match = /^theme\s*:\s*(light|dark)\s*$/i.exec(line);
    if (match) return match[1].toLowerCase();
  }
  return "";
}

/** The same fence body with its theme set (or removed for anything but light/dark). The address stays on line 1. */
export function withEmbedTheme(code, theme) {
  const lines = String(code ?? "").split(/\r?\n/);
  const rest = lines.slice(1).filter((line) => !/^theme\s*:/i.test(line));
  const value = EMBED_THEMES.includes(theme) ? theme : "";
  return [lines[0] || "", ...(value ? [`theme: ${value}`] : []), ...rest].join("\n");
}

// How wide a drawing is shown on the page, in percent of what it would take (`width: 50`). Left out at 100.
/** 25 to 99, or 100 when nothing smaller is asked for. */
export function parseEmbedWidth(code) {
  for (const line of String(code ?? "").split(/\r?\n/).slice(1)) {
    const match = /^width\s*:\s*(\d{1,3})\s*$/.exec(line);
    if (match) return Math.min(100, Math.max(25, Number(match[1])));
  }
  return 100;
}
export function withEmbedWidth(code, width) {
  const lines = String(code ?? "").split(/\r?\n/);
  const rest = lines.slice(1).filter((line) => !/^width\s*:/.test(line));
  return [lines[0] || "", ...(width < 100 ? [`width: ${Math.round(width)}`] : []), ...rest].join("\n");
}

/** True when writing `snapshot` would change what the document already holds. */
export const snapshotChanged = (current, next) => !current || current.svg !== next.svg || (current.name || "") !== (next.name || "");

// Where a frozen diagram came from: `from: sketchizi://tab/...`. Kept apart from parse/build like the caption and the
// theme, so refreshing the picture never drops it. Only meaningful while the address is `static`.

/** The canvas address a frozen diagram was frozen from ("" when unknown, e.g. frozen by an older version). */
export function parseEmbedFrom(code) {
  for (const line of String(code ?? "").split(/\r?\n/).slice(1)) {
    const match = /^from\s*:\s*(sketchizi:\/\/\S+)\s*$/.exec(line);
    if (match) return match[1];
  }
  return "";
}

/** The same fence body with its origin set (or removed when blank). The address stays on line 1. */
export function withEmbedFrom(code, from) {
  const lines = String(code ?? "").split(/\r?\n/);
  const rest = lines.slice(1).filter((line) => !/^from\s*:/.test(line));
  const value = /^sketchizi:\/\/\S+$/.test(String(from || "").trim()) ? String(from).trim() : "";
  return [lines[0] || "", ...(value ? [`from: ${value}`] : []), ...rest].join("\n");
}
