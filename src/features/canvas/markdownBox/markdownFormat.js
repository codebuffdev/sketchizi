/**
 * Toolbar formatting on Markdown SOURCE (the textarea value). Pure: takes { value, selectionStart, selectionEnd }
 * and returns the next value + selection, so the caret survives every action. Each toggle is symmetric:
 * applying it twice returns the original text.
 */
const lineBounds = (value, caret) => {
  const start = value.lastIndexOf("\n", caret - 1) + 1;
  const next = value.indexOf("\n", caret);
  return { start, end: next === -1 ? value.length : next };
};

const PREFIX = /^(?:#{1,6}\s+|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|>\s?)/;

function replaceLine(value, s, e, transform) {
  const { start, end } = lineBounds(value, s);
  const line = value.slice(start, end);
  const next = transform(line);
  const delta = next.length - line.length;
  return { value: value.slice(0, start) + next + value.slice(end), selectionStart: Math.max(start, s + delta), selectionEnd: Math.max(start, e + delta) };
}

/** Wrap / unwrap the selection (or the word placeholder) with symmetric marks. */
export function toggleWrap({ value, selectionStart: s, selectionEnd: e }, open, close = open, placeholder = "text") {
  const before = value.slice(Math.max(0, s - open.length), s);
  const after = value.slice(e, e + close.length);
  if (s !== e || before === open) {
    if (before === open && after === close) {
      return { value: value.slice(0, s - open.length) + value.slice(s, e) + value.slice(e + close.length), selectionStart: s - open.length, selectionEnd: e - open.length };
    }
    const sel = value.slice(s, e);
    if (sel.startsWith(open) && sel.endsWith(close) && sel.length >= open.length + close.length) {
      const inner = sel.slice(open.length, sel.length - close.length);
      return { value: value.slice(0, s) + inner + value.slice(e), selectionStart: s, selectionEnd: s + inner.length };
    }
  }
  const sel = value.slice(s, e) || placeholder;
  const out = value.slice(0, s) + open + sel + close + value.slice(e);
  return { value: out, selectionStart: s + open.length, selectionEnd: s + open.length + sel.length };
}

const headingToggle = (prefix) => (state) => replaceLine(state.value, state.selectionStart, state.selectionEnd, (line) => {
  const had = /^#{1,6}\s+/.exec(line);
  const bare = line.replace(PREFIX, "");
  return had && had[0] === prefix ? bare : `${prefix}${bare}`;
});

/** Bullet toggle on the caret line: none <-> bullet (a checklist item becomes a plain bullet). */
export function toggleBullet(state) {
  return replaceLine(state.value, state.selectionStart, state.selectionEnd, (line) => {
    const indent = /^\s*/.exec(line)[0];
    const body = line.slice(indent.length);
    if (/^[-*+]\s+\[[ xX]\]\s+/.test(body)) return `${indent}- ${body.replace(/^[-*+]\s+\[[ xX]\]\s+/, "")}`;
    if (/^[-*+]\s+/.test(body)) return indent + body.replace(/^[-*+]\s+/, "");
    return `${indent}- ${body.replace(PREFIX, "")}`;
  });
}

/** Checklist toggle on the caret line: none/bullet <-> "- [ ] ". */
export function toggleChecklist(state) {
  return replaceLine(state.value, state.selectionStart, state.selectionEnd, (line) => {
    const indent = /^\s*/.exec(line)[0];
    const body = line.slice(indent.length);
    if (/^[-*+]\s+\[[ xX]\]\s+/.test(body)) return indent + body.replace(/^[-*+]\s+\[[ xX]\]\s+/, "");
    return `${indent}- [ ] ${body.replace(PREFIX, "")}`;
  });
}

export const MARKDOWN_FORMAT_ACTIONS = Object.freeze(["h1", "h2", "body", "bold", "italic", "code", "list", "checklist", "underline", "strike"]);

export function applyMarkdownFormat(id, state) {
  switch (id) {
    case "h1": return headingToggle("# ")(state);
    case "h2": return headingToggle("## ")(state);
    case "body": return replaceLine(state.value, state.selectionStart, state.selectionEnd, (line) => line.replace(PREFIX, ""));
    case "bold": return toggleWrap(state, "**", "**", "bold text");
    case "italic": return toggleWrap(state, "*", "*", "italic text");
    case "code": return toggleWrap(state, "`", "`", "code");
    case "underline": return toggleWrap(state, "<u>", "</u>", "text");
    case "strike": return toggleWrap(state, "~~", "~~", "text");
    case "list": return toggleBullet(state);
    case "checklist": return toggleChecklist(state);
    default: return null;
  }
}

/** Which marks apply at the caret line (drives pressed state in the toolbar). */
export function activeMarkdownFormats({ value, selectionStart }) {
  const { start, end } = lineBounds(value, selectionStart);
  const line = value.slice(start, end);
  return {
    h1: /^#\s/.test(line), h2: /^##\s/.test(line),
    list: /^\s*[-*+]\s/.test(line) && !/^\s*[-*+]\s+\[[ xX]\]/.test(line),
    checklist: /^\s*[-*+]\s+\[[ xX]\]/.test(line),
    bold: /\*\*[^*]+\*\*/.test(line), italic: /(^|[^*])\*[^*]+\*(?!\*)/.test(line), code: /`[^`]+`/.test(line),
  };
}

/* ------------------------------------------------------------------ whole-note formatting */

const FENCE = /^\s*(```|~~~)/;
const PREFIX_RE = /^(?:#{1,6}\s+|\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|>\s?)?/;
const INLINE_MARKS = Object.freeze({ bold: ["**", "**"], italic: ["*", "*"], code: ["`", "`"], underline: ["<u>", "</u>"], strike: ["~~", "~~"] });
const BLOCK_HAS = Object.freeze({
  h1: (l) => /^#\s/.test(l),
  h2: (l) => /^##\s/.test(l),
  list: (l) => /^\s*[-*+]\s+(?!\[[ xX]\])/.test(l),
  checklist: (l) => /^\s*[-*+]\s+\[[ xX]\]\s/.test(l),
  body: () => false,
});

/**
 * Format a whole note that is selected but not being edited (no caret). Block actions apply to every non-empty
 * line; inline marks wrap each line's text after any heading/list prefix. Fenced code is left alone.
 * Toggle semantics: when every target line already has the format it is removed from all of them.
 */
export function formatWholeSource(id, source) {
  const lines = String(source ?? "").split("\n");
  let fenced = false;
  const targets = [];
  lines.forEach((line, index) => {
    if (FENCE.test(line)) { fenced = !fenced; return; }
    if (!fenced && line.trim()) targets.push(index);
  });
  if (!targets.length) return String(source ?? "");

  if (INLINE_MARKS[id]) {
    const [open, close] = INLINE_MARKS[id];
    const split = (line) => { const prefix = PREFIX_RE.exec(line)[0]; return { prefix, body: line.slice(prefix.length) }; };
    const isWrapped = (body) => body.length >= open.length + close.length && body.startsWith(open) && body.endsWith(close);
    const allWrapped = targets.every((i) => isWrapped(split(lines[i]).body));
    for (const i of targets) {
      const { prefix, body } = split(lines[i]);
      lines[i] = prefix + (allWrapped ? body.slice(open.length, body.length - close.length) : isWrapped(body) ? body : `${open}${body}${close}`);
    }
    return lines.join("\n");
  }

  const has = BLOCK_HAS[id];
  if (!has) return lines.join("\n");
  const allHave = targets.every((i) => has(lines[i]));
  for (const i of targets) {
    if (id === "body" || allHave || !has(lines[i])) lines[i] = applyMarkdownFormat(id, { value: lines[i], selectionStart: 0, selectionEnd: 0 }).value;
  }
  return lines.join("\n");
}
