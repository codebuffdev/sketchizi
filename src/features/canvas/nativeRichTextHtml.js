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
        if (child.tagName === "SPAN" && attribute.name === "style") {
          const color = child.style.color;
          child.removeAttribute("style");
          if (/^(#[0-9a-f]{3,8}|rgba?\([\d.,% ]+\))$/i.test(color)) child.style.color = color;
        } else child.removeAttribute(attribute.name);
      }
      clean(child);
    }
  };
  clean(parsed.body);
  return parsed.body.innerHTML;
}

export function plainTextFromRichHtml(value) {
  if (typeof document === "undefined") return String(value ?? "").replace(/<[^>]*>/g, "");
  const node = document.createElement("div");
  node.innerHTML = sanitizeNativeRichTextHtml(value);
  return (node.innerText || node.textContent || "").replace(/\r/g, "").replace(/\u00a0/g, " ");
}
