// Reads HCL, the language of .tf files: blocks, attributes, and what an expression refers to. Never throws: a text that
// is still being typed gives errors with a line and everything that could be read. No DOM.

const WORD = /[\p{L}_][\p{L}\p{N}_-]*/uy;
const NUMBER = /\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y;

/** Where a "…" that starts at `at` ends, counting the quotes inside ${ … } as its own. */
function stringEnd(text, at) {
  let i = at + 1;
  while (i < text.length) {
    if (text[i] === "\\") { i += 2; continue; }
    if (text[i] === "\"") return i + 1;
    if (text[i] === "\n") return i;
    if ((text[i] === "$" || text[i] === "%") && text[i + 1] === "{") {
      if (text[i - 1] === text[i]) { i += 2; continue; } // $${ is a plain ${
      let depth = 1;
      i += 2;
      while (i < text.length && depth) {
        if (text[i] === "\"") { i = stringEnd(text, i); continue; }
        if (text[i] === "\n") return i;
        if (text[i] === "{") depth += 1;
        if (text[i] === "}") depth -= 1;
        i += 1;
      }
      continue;
    }
    i += 1;
  }
  return text.length;
}

/** `[{ kind, start, end, line }]`; kinds: comment, text, heredoc, number, word, sign, newline. `line` counts from 0. */
export function tokenizeHcl(source) {
  const text = String(source ?? "");
  const tokens = [];
  let at = 0;
  let line = 0;
  const push = (kind, end) => {
    tokens.push({ kind, start: at, end, line });
    for (let i = at; i < end; i += 1) if (text[i] === "\n") line += 1;
    at = end;
  };
  while (at < text.length) {
    const c = text[at];
    if (c === "\n") { push("newline", at + 1); continue; }
    if (/\s|\uFEFF/.test(c)) { at += 1; continue; }
    if (c === "#" || text.startsWith("//", at)) { const end = text.indexOf("\n", at); push("comment", end < 0 ? text.length : end); continue; }
    if (text.startsWith("/*", at)) { const end = text.indexOf("*/", at + 2); push("comment", end < 0 ? text.length : end + 2); continue; }
    if (c === "\"") { push("text", stringEnd(text, at)); continue; }
    if (text.startsWith("<<", at)) {
      const open = /^<<-?([\p{L}_][\p{L}\p{N}_-]*)[ \t\r]*\n/u.exec(text.slice(at, at + 200));
      if (open) {
        const close = new RegExp(`^[ \\t]*${open[1]}[ \\t\\r]*$`, "m");
        const from = at + open[0].length;
        const found = close.exec(text.slice(from));
        push("heredoc", found ? from + found.index + found[0].trimEnd().length : text.length);
        continue;
      }
    }
    WORD.lastIndex = at;
    if (WORD.test(text)) { push("word", WORD.lastIndex); continue; }
    NUMBER.lastIndex = at;
    if (NUMBER.test(text)) { push("number", NUMBER.lastIndex); continue; }
    push("sign", at + 1);
  }
  return tokens;
}

/** The parts of a string or heredoc: `[{ text }]` and `[{ code }]` for ${ … } and %{ … }. */
function templateParts(raw) {
  const parts = [];
  let plain = "";
  let i = 0;
  while (i < raw.length) {
    if ((raw[i] === "$" || raw[i] === "%") && raw[i + 1] === raw[i] && raw[i + 2] === "{") { plain += `${raw[i]}{`; i += 3; continue; }
    if ((raw[i] !== "$" && raw[i] !== "%") || raw[i + 1] !== "{") {
      if (raw[i] === "\\" && i + 1 < raw.length) { plain += { n: "\n", t: "\t", r: "\r" }[raw[i + 1]] ?? raw[i + 1]; i += 2; continue; }
      plain += raw[i];
      i += 1;
      continue;
    }
    const from = i + 2;
    let depth = 1;
    i = from;
    while (i < raw.length && depth) {
      if (raw[i] === "\"") { i = stringEnd(raw, i); continue; }
      if (raw[i] === "{") depth += 1;
      if (raw[i] === "}") depth -= 1;
      i += 1;
    }
    if (plain) parts.push({ text: plain });
    plain = "";
    parts.push({ code: raw.slice(from, depth ? raw.length : i - 1) });
  }
  if (plain) parts.push({ text: plain });
  return parts;
}
const inside = (token, text) => {
  const raw = text.slice(token.start, token.end);
  if (token.kind === "heredoc") return raw.slice(raw.indexOf("\n") + 1).replace(/\n?[^\n]*$/, "");
  return raw.endsWith("\"") && raw.length > 1 ? raw.slice(1, -1) : raw.slice(1);
};

/** The dotted names in an expression: "aws_lb.main.arn" → [["aws_lb", "main", "arn"]]; an index such as [0] or .* is left out. */
export function namesIn(text) {
  const names = [];
  const tokens = tokenizeHcl(text).filter((token) => token.kind !== "comment");
  const is = (token, sign) => token?.kind === "sign" && text[token.start] === sign;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind === "text" || token.kind === "heredoc") { templateParts(inside(token, text)).forEach((part) => { if (part.code) names.push(...namesIn(part.code)); }); continue; }
    if (token.kind !== "word" || is(tokens[i - 1], ".")) continue;
    const name = [text.slice(token.start, token.end)];
    let j = i + 1;
    for (;;) {
      if (is(tokens[j], ".") && tokens[j + 1]?.kind === "word") { name.push(text.slice(tokens[j + 1].start, tokens[j + 1].end)); j += 2; }
      else if (is(tokens[j], ".") && (is(tokens[j + 1], "*") || tokens[j + 1]?.kind === "number")) j += 2;
      else if (is(tokens[j], "[")) {
        let depth = 0;
        const from = j;
        do { if (is(tokens[j], "[")) depth += 1; if (is(tokens[j], "]")) depth -= 1; j += 1; } while (j < tokens.length && depth);
        // aws_subnet.public[each.key]: what the index itself refers to counts too.
        if (tokens[j - 1]) names.push(...namesIn(text.slice(tokens[from].end, tokens[j - 1].start)));
      } else break;
    }
    if (name.length > 1) names.push(name);
    i = j - 1;
  }
  return names;
}

/**
 * The value of a simple expression: text, number, true/false, null, or a list of these. `lookup(name)` gives the value of a name
 * such as ["var", "size"]. Undefined when it takes Terraform to know.
 */
export function valueOf(text, lookup = () => undefined) {
  const tokens = tokenizeHcl(text).filter((token) => token.kind !== "comment" && token.kind !== "newline");
  if (!tokens.length) return undefined;
  const raw = (token) => text.slice(token.start, token.end);
  if (tokens.length === 1) {
    const [token] = tokens;
    if (token.kind === "number") return Number(raw(token));
    if (token.kind === "word") return { true: true, false: false, null: null }[raw(token)];
    if (token.kind !== "text" && token.kind !== "heredoc") return undefined;
    const parts = templateParts(inside(token, text)).map((part) => (part.code === undefined ? part.text : valueOf(part.code, lookup)));
    return parts.some((part) => part === undefined || part === null || typeof part === "object") ? undefined : parts.join("");
  }
  if (raw(tokens[0]) === "-" && tokens.length === 2 && tokens[1].kind === "number") return -Number(raw(tokens[1]));
  if (raw(tokens[0]) === "[" && raw(tokens[tokens.length - 1]) === "]") {
    const items = [];
    let depth = 0;
    let from = tokens[0].end;
    for (const token of tokens) {
      const sign = token.kind === "sign" ? raw(token) : "";
      if ("([{".includes(sign) && sign) depth += 1;
      if (")]}".includes(sign) && sign) depth -= 1;
      if ((sign === "," && depth === 1) || (sign === "]" && depth === 0)) {
        const item = text.slice(from, token.start);
        if (item.trim()) items.push(valueOf(item, lookup));
        from = token.end;
        if (depth === 0 && token !== tokens[tokens.length - 1]) return undefined;
      }
    }
    return items;
  }
  const [name] = namesIn(text);
  return name && tokens.every((token) => token.kind === "word" || raw(token) === ".") ? lookup(name) : undefined;
}

/**
 * `{ blocks, attributes, errors }`. A block is `{ type, labels, line, attributes, blocks }`, an attribute `{ name, text, line }`
 * with the text of its expression; errors are `{ line, message }`.
 */
export function parseHcl(source) {
  const text = String(source ?? "");
  const tokens = tokenizeHcl(text).filter((token) => token.kind !== "comment");
  const errors = [];
  let at = 0;
  const raw = (token) => (token ? text.slice(token.start, token.end) : "");
  const sign = (value) => tokens[at]?.kind === "sign" && raw(tokens[at]) === value;
  const nextLine = () => { while (at < tokens.length && tokens[at].kind !== "newline") at += 1; };

  const expression = () => {
    const from = tokens[at];
    let last = null;
    const open = [];
    while (at < tokens.length) {
      const token = tokens[at];
      const value = token.kind === "sign" ? raw(token) : "";
      if (token.kind === "newline" && !open.length) break;
      if ("([{".includes(value) && value) open.push(token);
      if (")]}".includes(value) && value) { if (!open.length) break; open.pop(); }
      if (token.kind !== "newline") last = token;
      at += 1;
    }
    if (open.length) errors.push({ line: open[0].line, message: "This bracket is never closed." });
    return last ? { text: text.slice(from.start, last.end), last } : null;
  };

  const body = (opened) => {
    const result = { attributes: [], blocks: [] };
    while (at < tokens.length) {
      const token = tokens[at];
      if (token.kind === "newline" || sign(",")) { at += 1; continue; }
      if (sign("}")) {
        if (opened) { at += 1; return result; }
        errors.push({ line: token.line, message: "This } closes nothing." });
        at += 1;
        continue;
      }
      if (token.kind !== "word" && token.kind !== "text") { errors.push({ line: token.line, message: `Unexpected ${raw(token).slice(0, 20)}` }); nextLine(); continue; }
      const name = token.kind === "text" ? inside(token, text) : raw(token);
      at += 1;
      if (sign("=") && raw(tokens[at + 1]) !== "=") {
        at += 1;
        const value = expression();
        if (!value) errors.push({ line: token.line, message: `${name} has no value.` });
        else {
          result.attributes.push({ name, text: value.text, line: token.line });
          if (value.last.kind === "text" && raw(value.last).slice(-1) !== "\"") errors.push({ line: value.last.line, message: "This text has no closing quote." });
        }
        continue;
      }
      const labels = [];
      while (tokens[at]?.kind === "text" || tokens[at]?.kind === "word") { labels.push(tokens[at].kind === "text" ? inside(tokens[at], text) : raw(tokens[at])); at += 1; }
      if (!sign("{")) { errors.push({ line: token.line, message: `${name} needs a value (=) or a block ({).` }); nextLine(); continue; }
      at += 1;
      const block = { type: name, labels, line: token.line, ...body(token) };
      result.blocks.push(block);
    }
    if (opened) errors.push({ line: opened.line, message: `The block ${raw(opened)} is never closed.` });
    return result;
  };
  return { ...body(null), errors: errors.sort((a, b) => a.line - b.line) };
}
