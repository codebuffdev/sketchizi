// Greedy word wrap for fixed-width text nodes. Only ever turns the space at a break into "\n" (dropping the
// spaces that followed it) or splits a too-long word; it never changes any other character, which is what
// keeps per-character runs mappable (see mapWrappedToOriginal in textRuns / layout.js).

export function wrapTextToWidth(text, maxWidth, measure) {
  const width = Math.max(1, maxWidth);
  return String(text).split("\n").map((paragraph) => wrapParagraph(paragraph, width, measure)).join("\n");
}

function wrapParagraph(paragraph, width, measure) {
  if (!paragraph || measure(paragraph) <= width) return paragraph;
  const lines = [];
  let line = "";
  const words = paragraph.split(/( +)/); // keep separators so spacing survives
  for (let i = 0; i < words.length; i++) {
    const token = words[i];
    if (token === "") continue;
    if (/^ +$/.test(token)) { line += token; continue; }
    const candidate = line + token;
    if (measure(candidate.trimEnd()) <= width || !line.trim()) {
      if (measure(token) > width && !line.trim()) {
        // a single word wider than the box: split by characters
        let chunk = line;
        for (const ch of token) {
          if (chunk && measure(chunk + ch) > width) { lines.push(chunk); chunk = ""; }
          chunk += ch;
        }
        line = chunk;
      } else line = candidate;
    } else {
      lines.push(line.replace(/ +$/, ""));
      line = token;
    }
  }
  lines.push(line);
  return lines.join("\n");
}

export const MIN_FIXED_WIDTH = 48;
