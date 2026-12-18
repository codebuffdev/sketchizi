// Editing helpers for code blocks (a plain <textarea>): keep indentation on Enter, indent / outdent lines,
// step back on a closing bracket, and a two-step Ctrl+A (current line, then the whole block).
// Pure functions over (value, selectionStart, selectionEnd): each returns { value, start, end } or null (not handled).

const OPENERS = { "{": "}", "(": ")", "[": "]" };

/** The indent unit a block uses: a tab, 4 spaces or 2 spaces (2 when nothing is indented yet). */
export function indentUnit(code) {
  const lines = String(code ?? "").split("\n");
  if (lines.some((l) => l.startsWith("\t"))) return "\t";
  let smallest = Infinity;
  for (const l of lines) {
    const m = /^( +)\S/.exec(l);
    if (m) smallest = Math.min(smallest, m[1].length);
  }
  return smallest === 4 || smallest === 8 ? "    " : "  ";
}

const lineStartAt = (value, pos) => value.lastIndexOf("\n", pos - 1) + 1;
const lineEndAt = (value, pos) => { const i = value.indexOf("\n", pos); return i === -1 ? value.length : i; };
const leadingSpace = (line) => /^[ \t]*/.exec(line)[0];

/**
 * Enter: a new line at the same indent. After an opening bracket (or a line ending in ":", as in Python) the new line
 * goes one level deeper; between a bracket pair ({|}) the closing one moves to its own line below.
 */
export function enterWithIndent(value, start, end, unit = indentUnit(value)) {
  const from = lineStartAt(value, start);
  const before = value.slice(from, start);
  const indent = leadingSpace(value.slice(from, lineEndAt(value, start)));
  const lastChar = before.trimEnd().slice(-1);
  const next = value.slice(end, end + 1);
  const opens = Boolean(OPENERS[lastChar]) || (lastChar === ":" && !/\/\/|#/.test(before));
  if (opens && OPENERS[lastChar] && next === OPENERS[lastChar]) {
    const inner = `\n${indent}${unit}`;
    const insert = `${inner}\n${indent}`;
    const out = value.slice(0, start) + insert + value.slice(end);
    const caret = start + inner.length;
    return { value: out, start: caret, end: caret };
  }
  const insert = `\n${indent}${opens ? unit : ""}`;
  const out = value.slice(0, start) + insert + value.slice(end);
  const caret = start + insert.length;
  return { value: out, start: caret, end: caret };
}

/** Typing a closing bracket on a line that is only indentation steps that line back one level. */
export function closeBracket(value, start, end, char, unit = indentUnit(value)) {
  if (!/^[}\])]$/.test(char) || start !== end) return null;
  const from = lineStartAt(value, start);
  const before = value.slice(from, start);
  if (!before.length || before.trim() !== "") return null;
  const outdented = before.endsWith(unit) ? before.slice(0, -unit.length) : before.replace(/[ \t]{1,4}$/, "");
  const out = value.slice(0, from) + outdented + char + value.slice(end);
  const caret = from + outdented.length + 1;
  return { value: out, start: caret, end: caret };
}

/** Tab / Shift+Tab: with a multi-line selection, indent or outdent every selected line; Shift+Tab also outdents one line. */
export function indentLines(value, start, end, outdent, unit = indentUnit(value)) {
  const multiLine = value.slice(start, end).includes("\n");
  if (!outdent && !multiLine) {
    const out = value.slice(0, start) + unit + value.slice(end);
    return { value: out, start: start + unit.length, end: start + unit.length };
  }
  const from = lineStartAt(value, start);
  const to = end > start && value[end - 1] === "\n" ? end - 1 : lineEndAt(value, end);
  const lines = value.slice(from, to).split("\n");
  let firstDelta = 0;
  let total = 0;
  const changed = lines.map((line, i) => {
    if (!outdent) {
      if (!line.length && multiLine) return line; // keep empty lines empty
      if (i === 0) firstDelta = unit.length;
      total += unit.length;
      return unit + line;
    }
    const remove = line.startsWith(unit) ? unit.length : line.startsWith("\t") ? 1 : /^ {1,4}/.exec(line)?.[0].length ?? 0;
    if (i === 0) firstDelta = -remove;
    total -= remove;
    return line.slice(remove);
  });
  const out = value.slice(0, from) + changed.join("\n") + value.slice(to);
  const newStart = Math.max(from, start + firstDelta);
  const newEnd = multiLine ? end + total : Math.max(from, end + firstDelta);
  return { value: out, start: newStart, end: Math.max(newStart, newEnd) };
}

/**
 * Ctrl+A in a code block: the first press selects the current line (without its indentation), the next press the
 * whole block. An empty line, or a selection that already covers the line, goes straight to the whole block.
 */
export function selectLineThenBlock(value, start, end) {
  const from = lineStartAt(value, start);
  const to = lineEndAt(value, start);
  const lineText = value.slice(from, to);
  const textFrom = from + leadingSpace(lineText).length;
  const lineSelected = (start === textFrom || start === from) && end === to;
  const multiLine = value.slice(start, end).includes("\n");
  if (!lineText.trim() || lineSelected || multiLine || (start === 0 && end === value.length)) {
    return { value, start: 0, end: value.length, scope: "block" };
  }
  return { value, start: textFrom, end: to, scope: "line" };
}

/* ------------------------------------------------------------------ file names */

const EXTENSION_LANGS = {
  js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "jsx", ts: "typescript", tsx: "tsx", java: "java", kt: "kotlin",
  py: "python", rb: "ruby", go: "go", rs: "rust", c: "c", h: "c", cpp: "cpp", cc: "cpp", hpp: "cpp", cs: "csharp", php: "php",
  swift: "swift", scala: "scala", sh: "bash", bash: "bash", zsh: "bash", ps1: "powershell", sql: "sql", html: "html", htm: "html",
  css: "css", scss: "scss", less: "less", json: "json", yml: "yaml", yaml: "yaml", xml: "xml", md: "markdown", toml: "toml",
  gradle: "groovy", groovy: "groovy", dart: "dart", lua: "lua", r: "r", vue: "vue", svelte: "svelte", graphql: "graphql", ini: "ini",
};
const NAME_LANGS = { dockerfile: "dockerfile", makefile: "makefile", "pom.xml": "xml", ".env": "bash", ".gitignore": "bash" };

/** The language a file name suggests ("Test.java" -> "java", "Dockerfile" -> "dockerfile"), or "". */
export function languageForFileName(name) {
  const n = String(name || "").trim().toLowerCase();
  if (!n) return "";
  if (NAME_LANGS[n]) return NAME_LANGS[n];
  const dot = n.lastIndexOf(".");
  return dot >= 0 ? EXTENSION_LANGS[n.slice(dot + 1)] || "" : "";
}

/** A file name that is safe on the fence line: one line, no quotes or backticks, at most 120 characters. */
export function cleanFileName(name) {
  return String(name || "").replace(/[\r\n"`]/g, "").trim().slice(0, 120);
}
