// Colours for YAML in the text editor, line by line, blocks of script included.
const LITERAL = /^(?:true|false|null|~)$/i;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
const piece = (text, className) => ({ text, className: className && `docker-yaml-${className}` });

function valuePieces(value) {
  const comment = value.match(/\s#.*$/)?.index ?? value.length;
  const [text, rest] = /^\s*["']/.test(value) ? [value, ""] : [value.slice(0, comment), value.slice(comment)];
  const bare = text.trim();
  const kind = LITERAL.test(bare) ? "literal" : NUMBER.test(bare) ? "number" : /^(["']).*\1$/.test(bare) ? "string" : "value";
  return [piece(text, kind), ...(rest ? [piece(rest, "comment")] : [])];
}

export function colourYaml(source) {
  let script = -1; // how far in the key stands whose block of text this is
  return source.split("\n").map((line) => {
    const indent = line.search(/\S/);
    if (indent < 0) return line ? [piece(line, "")] : [];
    if (script >= 0 && indent > script) return [piece(line, "string")];
    script = -1;
    const text = line.slice(indent);
    const pieces = indent ? [piece(line.slice(0, indent), "")] : [];
    if (text.startsWith("#")) return [...pieces, piece(text, "comment")];
    const [, dash, key, colon, value] = text.match(/^((?:-\s+)*)([^\s:#"'][^:]*|"[^"]*"|'[^']*')(:(?=\s|$))(.*)$/) || [];
    if (key === undefined) { const [mark] = text.match(/^(?:-\s+)*/); return [...pieces, ...(mark ? [piece(mark, "punctuation")] : []), ...valuePieces(text.slice(mark.length))]; }
    if (/^\s*[|>][+-]?\d?\s*(?:#.*)?$/.test(value)) script = indent + dash.length;
    return [...pieces, ...(dash ? [piece(dash, "punctuation")] : []), piece(key, "key"), piece(colon, "punctuation"), ...(value ? valuePieces(value) : [])];
  });
}
