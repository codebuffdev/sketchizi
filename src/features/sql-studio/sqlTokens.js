// Cuts SQL into words, names, texts, numbers, signs and comments. Works for PostgreSQL, MySQL, SQLite and SQL Server,
// and never throws: a text that is still being typed simply ends where the file does.

const WORD = /[\p{L}_@#$][\p{L}\p{N}_$@#]*/uy;
const NUMBER = /\d+(?:\.\d+)?/y;

/** `[{ kind, value, start, end, line, first }]`; `line` counts from 0, `first` is true for the first one on its line. */
export function tokenizeSql(sql) {
  const text = String(sql ?? "");
  const tokens = [];
  let at = 0;
  let line = 0;
  let first = true;
  const push = (kind, end, value = text.slice(at, end)) => {
    tokens.push({ kind, value, start: at, end, line, first });
    for (let i = at; i < end; i += 1) if (text[i] === "\n") line += 1;
    if (kind !== "comment") first = false;
    at = end;
  };
  /** The end of a quoted part whose closing sign is doubled to write it inside. */
  const closing = (sign, backslash = false) => {
    let end = at + 1;
    while (end < text.length) {
      // MySQL writes 'it\'s'; elsewhere the backslash is an ordinary sign, as in 'C:\'.
      if (backslash && text[end] === "\\" && !(text[end + 1] === sign && /^(?:[,;)\s]|$)/.test(text.slice(end + 2, end + 3)))) end += 2;
      else if (text[end] !== sign) end += 1;
      else if (text[end + 1] === sign) end += 2;
      else return end + 1;
    }
    return text.length;
  };
  const to = (sign, from) => { const found = text.indexOf(sign, from); return found < 0 ? text.length : found; };
  while (at < text.length) {
    const c = text[at];
    if (c === "\n") { line += 1; at += 1; first = true; continue; }
    if (/\s/.test(c)) { at += 1; continue; }
    if (text.startsWith("--", at)) { push("comment", to("\n", at)); continue; }
    if (text.startsWith("/*", at)) { push("comment", Math.min(text.length, to("*/", at + 2) + 2)); continue; }
    if (c === "#" && first) { push("comment", to("\n", at)); continue; }
    if (c === "\\" && first) { push("comment", to("\n", at)); continue; } // psql commands, and the end of COPY data
    if (c === "'") { const end = closing("'", true); push("text", end, text.slice(at + 1, end - 1)); continue; }
    if (c === "\"" || c === "`") { const end = closing(c); push("name", end, text.slice(at + 1, end - 1).replaceAll(c + c, c)); continue; }
    if (c === "[" && /[\p{L}_]/u.test(text[at + 1] || "")) { const end = closing("]"); push("name", end, text.slice(at + 1, end - 1).replaceAll("]]", "]")); continue; }
    if (c === "$") {
      const tag = /\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$/uy;
      tag.lastIndex = at;
      const found = tag.exec(text);
      if (found) { push("text", Math.min(text.length, to(found[0], at + found[0].length) + found[0].length)); continue; }
    }
    WORD.lastIndex = at;
    if (WORD.test(text)) { push("word", WORD.lastIndex); continue; }
    NUMBER.lastIndex = at;
    if (NUMBER.test(text)) { push("number", NUMBER.lastIndex); continue; }
    push("sign", at + 1);
    // The rows after "COPY … FROM stdin;" are data, up to a line with \.
    if (c === ";" && /\bfrom\s+stdin\b[^;]*;$/i.test(text.slice(Math.max(0, at - 200), at))) push("comment", to("\n\\.", at));
  }
  return tokens;
}
