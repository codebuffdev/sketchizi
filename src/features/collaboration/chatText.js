const PARTS = /```\n?([\s\S]+?)\n?```|`([^`\n]+)`|((?:https?:\/\/|www\.)[^\s<>"'`]+)/gi;

/** A chat message as pieces to show: plain text, links and code. Nothing in it is ever treated as HTML. */
export function chatParts(text) {
  const parts = [];
  const addText = (value) => {
    if (!value) return;
    if (parts.at(-1)?.type === "text") parts.at(-1).text += value;
    else parts.push({ type: "text", text: value });
  };
  let from = 0;
  for (const match of String(text || "").matchAll(PARTS)) {
    addText(text.slice(from, match.index));
    from = match.index + match[0].length;
    if (match[1]) parts.push({ type: "block", text: match[1] });
    else if (match[2]) parts.push({ type: "code", text: match[2] });
    else {
      // Punctuation after a link belongs to the sentence; a closing bracket only when the link did not open one.
      let link = match[3].replace(/[.,;:!?]+$/, "");
      while (link.endsWith(")") && link.split("(").length < link.split(")").length) link = link.slice(0, -1).replace(/[.,;:!?]+$/, "");
      const href = /^www\./i.test(link) ? `https://${link}` : link;
      if (URL.canParse?.(href) ?? true) parts.push({ type: "link", text: link.replace(/^https?:\/\//i, ""), href });
      else addText(link);
      addText(match[3].slice(link.length));
    }
  }
  addText(String(text || "").slice(from));
  return parts;
}
