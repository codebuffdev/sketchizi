// Which lines of a text belong to one thing in it. Lines count from 0 here, and from 1 in what is shown.

/**
 * The last line of the block that starts at `line`: everything further in, and the bracket that closes it. With
 * `documents` a block is a whole YAML document, up to the next `---`.
 */
export function blockEnd(text, line, { documents = false } = {}) {
  const lines = text.split("\n");
  const indentOf = (words) => words.match(/^\s*/)[0].length;
  const own = indentOf(lines[line] ?? "");
  let end = line;
  for (let at = line + 1; at < lines.length; at += 1) {
    const words = lines[at];
    if (documents ? /^(?:---|\.\.\.)(?:\s|$)/.test(words) : words.trim() && indentOf(words) <= own) {
      if (!documents && /^\s*[)\]}]/.test(words) && /[({[]\s*(?:--.*|#.*)?$/.test(lines[line])) end = at;
      break;
    }
    if (words.trim()) end = at;
  }
  return end;
}

/** "orders, lines 32 to 38" */
export const linesInWords = (name, from, to) => `${name ? `${name}, l` : "L"}ine${to > from ? `s ${from + 1} to ${to + 1}` : ` ${from + 1}`}`;
