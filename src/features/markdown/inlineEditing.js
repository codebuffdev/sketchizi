// DOM helpers for the Notion-style Markdown editor. A text block is one contentEditable element whose content is
// the rendered form of its inline Markdown (<strong>, <em>, <a> ...). domToMarkdown() is the reverse mapping, so the
// stored text is always plain Markdown. Every function guards `document`/`window` so importing this in Node is safe.

import { parseInlineNodes, sanitizeUrl } from "./markdownDocModel.js";

const ZWSP = "\u200b";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ------------------------------------------------------------------ markdown -> html */

function nodesToHtml(nodes) {
  return nodes.map((n) => {
    switch (n.t) {
      case "text": return esc(n.text).replace(/\n/g, "<br>");
      case "br": return "<br>";
      case "code": return `<code>${esc(n.text)}</code>`;
      case "strong": return `<strong>${nodesToHtml(n.children)}</strong>`;
      case "em": return `<em>${nodesToHtml(n.children)}</em>`;
      case "del": return `<del>${nodesToHtml(n.children)}</del>`;
      case "link": {
        const href = sanitizeUrl(n.href);
        return href ? `<a href="${esc(href)}"${n.title ? ` title="${esc(n.title)}"` : ""}>${nodesToHtml(n.children)}</a>` : nodesToHtml(n.children);
      }
      case "image": {
        const src = sanitizeUrl(n.src, { image: true });
        return src
          ? `<img src="${esc(src)}" alt="${esc(n.alt)}" contenteditable="false" draggable="false" referrerpolicy="no-referrer">`
          : esc(`![${n.alt}](${n.src})`);
      }
      default: return "";
    }
  }).join("");
}
export const inlineToHtml = (md) => nodesToHtml(parseInlineNodes(md));

/* ------------------------------------------------------------------ html -> markdown */

const isFormatting = (n) => n.t === "strong" || n.t === "em" || n.t === "del" || n.t === "code" || n.t === "image"
  || (n.t === "link" && n.children[0]?.text !== n.href);

/** Literal text that would be re-read as formatting gets its markers escaped; ordinary text is left alone. */
function escapeLiteral(text) {
  if (!/[*_~`[\]]/.test(text)) return text;
  return parseInlineNodes(text).some(isFormatting) ? text.replace(/([\\*_~`[\]])/g, "\\$1") : text;
}

function wrapMark(mark, inner) {
  const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : inner;
}

function walk(node) {
  if (node.nodeType === 3) return escapeLiteral(node.data.replace(/\u200b/g, "").replace(/\u00a0/g, " "));
  if (node.nodeType !== 1) return "";
  const tag = node.tagName;
  if (tag === "BR") return "\n";
  if (tag === "IMG") return `![${node.getAttribute("alt") || ""}](${node.getAttribute("src") || ""})`;
  if (tag === "CODE") {
    const text = node.textContent.replace(/\u200b/g, "");
    if (!text) return "";
    const fence = text.includes("`") ? "``" : "`";
    return `${fence}${text}${fence}`;
  }
  const inner = Array.from(node.childNodes).map((c) => walk(c)).join("");
  switch (tag) {
    case "B": case "STRONG": return wrapMark("**", inner);
    case "I": case "EM": return wrapMark("*", inner);
    case "S": case "STRIKE": case "DEL": return wrapMark("~~", inner);
    case "A": {
      const href = node.getAttribute("href");
      return href && inner.trim() ? `[${inner}](${href})` : inner;
    }
    case "DIV": case "P": return inner; // stray wrappers from paste are flattened
    default: return inner;
  }
}

/** Reads an editable element back into inline Markdown. */
export function domToMarkdown(el) {
  const kids = Array.from(el.childNodes);
  const last = kids[kids.length - 1];
  let out = "";
  kids.forEach((child) => {
    // The trailing placeholder <br> of an editable block is not content.
    if (child === last && child.nodeType === 1 && child.tagName === "BR") return;
    out += walk(child);
  });
  return out;
}

/* ------------------------------------------------------------------ caret helpers */

export const textLength = (el) => (el.value !== undefined ? el.value.length : el.textContent.length);

export function setCaret(el, pos) {
  if (!el) return;
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    el.focus();
    const n = pos === "start" ? 0 : pos === "end" || pos === undefined ? el.value.length : Math.min(Number(pos), el.value.length);
    el.setSelectionRange(n, n);
    return;
  }
  el.focus();
  if (el.getAttribute("contenteditable") !== "true") return;
  const sel = window.getSelection();
  const range = document.createRange();
  const total = el.textContent.length;
  const n = pos === "start" ? 0 : pos === "end" || pos === undefined ? total : Math.min(Number(pos), total);
  if (n <= 0) { range.setStart(el, 0); range.collapse(true); }
  else if (n >= total) { range.selectNodeContents(el); range.collapse(false); }
  else {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = n;
    let placed = false;
    while (walker.nextNode()) {
      const t = walker.currentNode;
      if (left <= t.data.length) { range.setStart(t, left); range.collapse(true); placed = true; break; }
      left -= t.data.length;
    }
    if (!placed) { range.selectNodeContents(el); range.collapse(false); }
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

function currentRange(el) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  return el.contains(range.startContainer) && el.contains(range.endContainer) ? range : null;
}

const hasContent = (frag) => frag.textContent.replace(/\u200b/g, "") !== "" || Boolean(frag.querySelector && frag.querySelector("img"));

/** { collapsed, atStart, atEnd } for the caret in `el`, or null when the selection is elsewhere. */
export function caretInfo(el) {
  const range = currentRange(el);
  if (!range) return null;
  const pre = document.createRange();
  pre.selectNodeContents(el);
  pre.setEnd(range.startContainer, range.startOffset);
  const post = document.createRange();
  post.selectNodeContents(el);
  post.setStart(range.endContainer, range.endOffset);
  return { collapsed: range.collapsed, atStart: !hasContent(pre.cloneContents()), atEnd: !hasContent(post.cloneContents()) };
}

const fragmentToMarkdown = (frag) => {
  const holder = document.createElement("div");
  holder.appendChild(frag);
  return domToMarkdown(holder);
};

/** Markdown on each side of the caret (or of the selection, which Enter/paste replaces). */
export function splitMdAtCaret(el) {
  const range = currentRange(el);
  if (!range) return { before: domToMarkdown(el), after: "" };
  const pre = document.createRange();
  pre.selectNodeContents(el);
  pre.setEnd(range.startContainer, range.startOffset);
  const post = document.createRange();
  post.selectNodeContents(el);
  post.setStart(range.endContainer, range.endOffset);
  return { before: fragmentToMarkdown(pre.cloneContents()), after: fragmentToMarkdown(post.cloneContents()) };
}

/** Markdown before / after an arbitrary boundary inside `el` (used by cross-block delete). */
export function mdBeforePoint(el, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.setEnd(node, offset);
  return { md: fragmentToMarkdown(r.cloneContents()), length: r.toString().length };
}
export function mdAfterPoint(el, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.setStart(node, offset);
  return fragmentToMarkdown(r.cloneContents());
}

/** True when the caret sits on the first (dir<0) or last (dir>0) visual line of `el`. */
export function caretOnEdgeLine(el, dir) {
  const range = currentRange(el);
  if (!range) return true;
  const box = el.getBoundingClientRect();
  const probe = range.cloneRange();
  probe.collapse(dir < 0);
  const rect = probe.getClientRects()[0] || (range.startContainer.nodeType === 1 && range.startContainer !== el ? range.startContainer.getBoundingClientRect() : null);
  if (!rect || (!rect.height && !rect.width)) return true;
  const line = rect.height || parseFloat(getComputedStyle(el).lineHeight) || 24;
  return dir < 0 ? rect.top - box.top < line * 0.9 : box.bottom - rect.bottom < line * 0.9;
}

/* ------------------------------------------------------------------ live inline shortcuts */

const RULES = [
  { re: /(^|[^*\\])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, tag: "strong" },
  { re: /(^|[^~\\])~~([^~\s](?:[^~]*[^~\s])?)~~$/, tag: "del" },
  { re: /(^|[^`\\])`([^`]+)`$/, tag: "code" },
  { re: /(^|[^*\w\\])\*([^*\s](?:[^*]*[^*\s])?)\*$/, tag: "em" },
  { re: /(^|[^\w\\_])_([^_\s](?:[^_]*[^_\s])?)_$/, tag: "em" },
  { re: /(^|[^!\\])\[([^\]\n]+)\]\(([^)\s]+)\)$/, tag: "a" },
];

/**
 * When the caret sits right after a just-typed closing delimiter (`**bold**`, `*it*`, `~~x~~`, `` `c` ``, `[t](u)`),
 * replaces the markers with the formatted element. Returns true when it changed the DOM.
 */
export function tryInlineShortcut(el) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
  const node = sel.anchorNode;
  if (!node || node.nodeType !== 3 || !el.contains(node)) return false;
  if (node.parentElement && node.parentElement.closest("code")) return false;
  const offset = sel.anchorOffset;
  const before = node.data.slice(0, offset);
  if (!"*_~`)".includes(before[before.length - 1])) return false;
  for (const rule of RULES) {
    const m = before.match(rule.re);
    if (!m) continue;
    if (rule.tag === "a" && !sanitizeUrl(m[3])) continue;
    const start = m.index + m[1].length;
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, offset);
    range.deleteContents();
    const made = document.createElement(rule.tag);
    made.textContent = m[2];
    if (rule.tag === "a") made.setAttribute("href", sanitizeUrl(m[3]));
    range.insertNode(made);
    // The caret lands after the element in a zero-width text node so typing continues OUTSIDE the formatting.
    const gap = document.createTextNode(ZWSP);
    made.after(gap);
    const caret = document.createRange();
    caret.setStart(gap, 1);
    caret.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caret);
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ toolbar formatting */

const notifyInput = (el) => el.dispatchEvent(new Event("input", { bubbles: true }));

/** Applies bold/italic/strike/code/link to the selection inside an editable element. Returns true if handled. */
export function applyInlineFormat(kind, el, ask = () => null) {
  if (!el) return false;
  try { document.execCommand("styleWithCSS", false, false); } catch { /* old engines */ }
  if (kind === "bold") return document.execCommand("bold");
  if (kind === "italic") return document.execCommand("italic");
  if (kind === "strike") return document.execCommand("strikeThrough");
  const range = currentRange(el);
  if (!range) return false;
  if (kind === "code") {
    const inside = (range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest("code");
    if (inside && el.contains(inside)) {
      inside.replaceWith(document.createTextNode(inside.textContent));
    } else if (!range.collapsed) {
      const code = document.createElement("code");
      code.textContent = range.toString();
      range.deleteContents();
      range.insertNode(code);
      const sel = window.getSelection();
      const r = document.createRange();
      r.selectNodeContents(code);
      sel.removeAllRanges();
      sel.addRange(r);
    } else return false;
    notifyInput(el);
    return true;
  }
  if (kind === "link") {
    const anchor = (range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest("a");
    if (anchor && el.contains(anchor)) { document.execCommand("unlink"); return true; }
    const url = ask();
    const safe = url && sanitizeUrl(url);
    if (!safe) return false;
    if (range.collapsed) document.execCommand("insertHTML", false, `<a href="${esc(safe)}">${esc(url)}</a>`);
    else document.execCommand("createLink", false, safe);
    return true;
  }
  return false;
}
