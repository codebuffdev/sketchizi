export const NATIVE_RICH_TEXT_HTML_KEY = "sketchiziRichTextHtml";
export const NATIVE_RICH_TEXT_COLOR_KEY = "sketchiziRichTextColor";

const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "EM", "U", "S", "CODE", "MARK", "BR", "P", "DIV", "H1", "H2", "H3", "UL", "OL", "LI", "BLOCKQUOTE", "SPAN"]);
const escapeHtml = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function sanitizeNativeRichTextHtml(value) {
  const html = String(value ?? "");
  if (typeof DOMParser === "undefined") return escapeHtml(html);
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const clean = (node) => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.COMMENT_NODE) { child.remove(); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      if (!ALLOWED_TAGS.has(child.tagName)) {
        child.replaceWith(...child.childNodes);
        continue;
      }
      for (const attribute of [...child.attributes]) {
        if (child.tagName === "OL" && attribute.name === "start" && /^\d+$/.test(attribute.value)) continue;
        if (attribute.name === "style" && child.tagName === "SPAN") {
          const color = child.style.color;
          child.removeAttribute("style");
          if (/^(#[0-9a-f]{3,8}|rgba?\([\d.,% ]+\))$/i.test(color)) child.style.color = color;
        } else if (attribute.name === "style" && ["P", "DIV", "H1", "H2", "H3"].includes(child.tagName)) {
          const align = child.style.textAlign;
          child.removeAttribute("style");
          if (["left", "center", "right", "justify"].includes(align)) child.style.textAlign = align;
        } else child.removeAttribute(attribute.name);
      }
      clean(child);
    }
  };
  clean(parsed.body);
  return parsed.body.innerHTML;
}

export function normalizeNativeRichTextDom(root) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll("h1,h2,h3,p,div,li,ul,ol").forEach((block) => {
    if (block.tagName === "DIV" && block.querySelector("h1,h2,h3,p,div,ul,ol,li")) return;
    if (block.tagName === "LI") {
      const nestedList = [...block.children].find((child) => child.tagName === "UL" || child.tagName === "OL");
      if (nestedList) {
        const previous = nestedList.previousSibling;
        if (previous && previous.nodeName !== "BR") block.insertBefore(root.ownerDocument.createElement("br"), nestedList);
      } else if (block.nextElementSibling?.tagName === "LI" && block.lastChild && block.lastChild.nodeName !== "BR") {
        block.appendChild(root.ownerDocument.createElement("br"));
      }
      return;
    }
    if (["UL", "OL"].includes(block.tagName)) {
      if (block.nextSibling && block.nextSibling.nodeName !== "BR" && block.lastChild) block.appendChild(root.ownerDocument.createElement("br"));
      return;
    }
    if (block.nextSibling && block.nextSibling.nodeName !== "BR" && block.lastChild && block.lastChild.nodeName !== "BR") {
      block.appendChild(root.ownerDocument.createElement("br"));
    }
  });
}

export function plainTextFromRichHtml(value) {
  if (typeof document === "undefined") return String(value ?? "").replace(/<[^>]*>/g, "");
  const node = document.createElement("div");
  node.innerHTML = sanitizeNativeRichTextHtml(value);
  normalizeNativeRichTextDom(node);
  const read = (parent) => [...parent.childNodes].map((child) => {
    if (child.nodeType === Node.TEXT_NODE) return child.nodeValue || "";
    if (child.nodeType !== Node.ELEMENT_NODE) return "";
    if (child.tagName === "BR") return "\n";
    return read(child);
  }).join("");
  return read(node).replace(/\r/g, "").replace(/\u00a0/g, " ");
}
