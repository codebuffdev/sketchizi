// DOM helpers for the Notion-style Markdown editor. A text block is one contentEditable element whose content is
// the rendered form of its inline Markdown (<strong>, <em>, <a> ...). domToMarkdown() is the reverse mapping, so the
// stored text is always plain Markdown. Every function guards `document`/`window` so importing this in Node is safe.

import { fontCss, isColorId, isCustomColor, isFontId, parseInlineNodes, sanitizeUrl } from "./markdownDocModel.js";
import { imageWidthFromTitle } from "./markdownImages.js";

const ZWSP = "\u200b";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ------------------------------------------------------------------ markdown -> html */

function nodesToHtml(nodes) {
  return nodes.map((n) => {
    switch (n.t) {
      case "text": return esc(n.text).replace(/\n/g, "<br>");
      case "br": return "<br>";
      case "code": return `<code spellcheck="false">${esc(n.text)}</code>`;
      case "strong": return `<strong>${nodesToHtml(n.children)}</strong>`;
      case "em": return `<em>${nodesToHtml(n.children)}</em>`;
      case "del": return `<del>${nodesToHtml(n.children)}</del>`;
      case "u": return `<u>${nodesToHtml(n.children)}</u>`;
      case "link": {
        const href = sanitizeUrl(n.href);
        return href ? `<a href="${esc(href)}"${n.title ? ` title="${esc(n.title)}"` : ""}>${nodesToHtml(n.children)}</a>` : nodesToHtml(n.children);
      }
      case "image": {
        const src = sanitizeUrl(n.src, { image: true });
        const width = imageWidthFromTitle(n.title);
        return src
          ? `<img src="${esc(src)}" alt="${esc(n.alt)}"${width ? ` style="width:${width}%"` : ""} contenteditable="false" draggable="false" referrerpolicy="no-referrer">`
          : esc(`![${n.alt}](${n.src})`);
      }
      case "color": {
        const attrs = `${n.tc ? ` data-tc="${n.tc}"` : ""}${n.bg ? ` data-bg="${n.bg}"` : ""}${n.ff ? ` data-ff="${n.ff}"` : ""}`;
        // Named colours are styled by markdown-tab.css; custom #rrggbb values carry their own inline style.
        const style = [isCustomColor(n.tc) && `color:${n.tc}`, isCustomColor(n.bg) && `background-color:${n.bg}`, n.ff && fontCss(n.ff) && `font-family:${fontCss(n.ff).replace(/"/g, "'")}`].filter(Boolean).join(";");
        return `<span${attrs}${style ? ` style="${style}"` : ""}>${nodesToHtml(n.children)}</span>`;
      }
      default: return "";
    }
  }).join("");
}
export const inlineToHtml = (md) => nodesToHtml(parseInlineNodes(md));

/* ------------------------------------------------------------------ html -> markdown */

const isFormatting = (n) => n.t === "strong" || n.t === "em" || n.t === "del" || n.t === "u" || n.t === "code" || n.t === "image" || n.t === "color"
  || (n.t === "link" && n.children[0]?.text !== n.href);

/** Literal text that would be re-read as formatting gets its markers escaped; ordinary text is left alone. */
function escapeLiteral(text) {
  if (!/[*_~`[\]]/.test(text)) return text;
  return parseInlineNodes(text).some(isFormatting) ? text.replace(/([\\*_~`[\]])/g, "\\$1") : text;
}

function wrapMark(mark, inner, closeMark = mark) {
  const m = inner.match(/^(\s*)([\s\S]*?)(\s*)$/);
  return m[2] ? `${m[1]}${mark}${m[2]}${closeMark}${m[3]}` : inner;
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
    case "U": return wrapMark("<u>", inner, "</u>");
    case "A": {
      const href = node.getAttribute("href");
      return href && inner.trim() ? `[${inner}](${href})` : inner;
    }
    case "SPAN": {
      const tc = node.getAttribute("data-tc");
      const bg = node.getAttribute("data-bg");
      const ff = node.getAttribute("data-ff");
      const attrs = `${tc && isColorId(tc) ? ` data-tc="${tc}"` : ""}${bg && isColorId(bg) ? ` data-bg="${bg}"` : ""}${ff && isFontId(ff) ? ` data-ff="${ff}"` : ""}`;
      return attrs && inner ? `<span${attrs}>${inner}</span>` : inner;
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

const TYPED = { STRONG: "**", B: "**", EM: "*", I: "*", DEL: "~~", S: "~~", CODE: "`" };
/** The text as it was typed: formatting made from typed marks is spelled out again, and nothing is escaped. */
export function typedText(node) {
  if (node.nodeType === 3) return node.data;
  if (node.tagName === "BR") return node.nextSibling || node.previousSibling?.nodeName === "BR" ? "\n" : "";
  const mark = TYPED[node.tagName] || "";
  return mark + Array.from(node.childNodes).map(typedText).join("") + mark;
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
    if (rule.tag === "code") made.spellcheck = false;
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

/** Applies bold/italic/underline/strike/code/link to the selection inside an editable element. Returns true if handled. */
export function applyInlineFormat(kind, el, ask = () => null) {
  if (!el) return false;
  try { document.execCommand("styleWithCSS", false, false); } catch { /* old engines */ }
  if (kind === "bold") return document.execCommand("bold");
  if (kind === "italic") return document.execCommand("italic");
  if (kind === "strike") return document.execCommand("strikeThrough");
  if (kind === "underline") return document.execCommand("underline");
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

/* ------------------------------------------------------------------ colour */

const isColorSpan = (n) => n.nodeType === 1 && n.tagName === "SPAN" && (n.hasAttribute("data-tc") || n.hasAttribute("data-bg") || n.hasAttribute("data-ff"));

/** Keeps a run's inline style in step with its colour attributes: custom `#rrggbb` values are painted inline, named ones by CSS. */
function syncColorStyle(span) {
  const tc = span.getAttribute("data-tc");
  const bg = span.getAttribute("data-bg");
  const color = isCustomColor(tc) ? tc : "";
  const fill = isCustomColor(bg) ? bg : "";
  const family = fontCss(span.getAttribute("data-ff")) || "";
  if (color || span.style.color) span.style.color = color;
  if (fill || span.style.backgroundColor) span.style.backgroundColor = fill;
  if (family || span.style.fontFamily) span.style.fontFamily = family;
  if (!span.getAttribute("style")) span.removeAttribute("style");
}

/** Drops inline elements an edit left empty, and merges the text nodes it split. */
function tidy(el) {
  el.querySelectorAll("span[data-tc], span[data-bg], span[data-ff]").forEach(syncColorStyle);
  el.querySelectorAll("span, strong, em, del, b, i, s, u, code, a").forEach((n) => {
    if (!n.textContent.replace(/\u200b/g, "") && !n.querySelector("img")) n.remove();
  });
  el.normalize();
}

/**
 * A selection can begin at the very end of one text node, or finish at the very start of another, while visibly covering
 * only the text between. Move such boundaries inward so "which run is this inside?" gets the answer the eye gives.
 */
function snapToText(el, range) {
  const texts = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) texts.push(walker.currentNode);
  const { startContainer: sc, startOffset: so, endContainer: ec, endOffset: eo } = range;
  if (sc.nodeType === 3 && so === sc.data.length) {
    const next = texts[texts.indexOf(sc) + 1];
    if (next) range.setStart(next, 0);
  }
  if (ec.nodeType === 3 && eo === 0) {
    const prev = texts[texts.indexOf(ec) - 1];
    if (prev) range.setEnd(prev, prev.data.length);
  }
  if (range.collapsed && !(sc === ec && so === eo)) { range.setStart(sc, so); range.setEnd(ec, eo); } // never turn a real selection into a caret
}

/**
 * Colours the selection inside `el` (the whole block when nothing is selected, as Notion does).
 * `tc` / `bg` / `ff`: a colour (or font) id, "default" (explicitly un-coloured) or undefined (leave that part alone).
 * Re-colouring an existing run edits it in place instead of nesting spans. Returns true when it changed the DOM.
 */
export function applyInlineColor(el, { tc, bg, ff } = {}) {
  if (!el || (tc === undefined && bg === undefined && ff === undefined)) return false;
  const sel = window.getSelection();
  let range = currentRange(el);
  if (!range || range.collapsed) {
    if (!el.textContent.replace(/\u200b/g, "")) return false;
    range = document.createRange();
    range.selectNodeContents(el);
  }
  snapToText(el, range);
  const wanted = { "data-tc": tc, "data-bg": bg, "data-ff": ff };
  const elementOf = (node) => (node.nodeType === 1 ? node : node.parentElement);

  /** Sets / removes the colour attributes on `span`. "default" only needs writing when an outer run would otherwise show through. */
  const paint = (span, context) => {
    Object.entries(wanted).forEach(([attr, value]) => {
      if (value === undefined) return;
      const outer = value === "default" ? context?.closest(`span[${attr}]`) : null;
      const inherits = Boolean(outer && el.contains(outer) && outer.getAttribute(attr) !== "default");
      if (value === "default" && !inherits) span.removeAttribute(attr); else span.setAttribute(attr, value);
    });
    return isColorSpan(span);
  };
  const finish = (first, last) => {
    tidy(el);
    if (first && last && el.contains(first) && el.contains(last)) {
      const keep = document.createRange();
      if (first === last && first.nodeType === 1) keep.selectNodeContents(first);
      else { keep.setStartBefore(first); keep.setEndAfter(last); }
      sel.removeAllRanges();
      sel.addRange(keep);
    }
    notifyInput(el);
    return true;
  };
  const unwrap = (span) => {
    const kids = Array.from(span.childNodes);
    span.replaceWith(...kids);
    return kids;
  };

  // (a) The selection covers a whole existing run: change that run.
  const host = elementOf(range.commonAncestorContainer)?.closest("span[data-tc], span[data-bg], span[data-ff]");
  if (host && el.contains(host)) {
    // "Covers the whole run" is judged on its text, so a selection that starts / ends inside the first / last text node still counts.
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    let firstText = null;
    let lastText = null;
    while (walker.nextNode()) { firstText = firstText || walker.currentNode; lastText = walker.currentNode; }
    const whole = document.createRange();
    if (firstText) { whole.setStart(firstText, 0); whole.setEnd(lastText, lastText.data.length); } else whole.selectNodeContents(host);
    if (range.compareBoundaryPoints(0, whole) <= 0 && range.compareBoundaryPoints(2, whole) >= 0) {
      if (paint(host, host.parentElement)) return finish(host, host);
      const kids = unwrap(host);
      return finish(kids[0], kids[kids.length - 1]);
    }
  }

  const frag = range.extractContents();
  // Inside the cut piece, colour runs lose the attribute being replaced; runs left with nothing are unwrapped.
  frag.querySelectorAll("span[data-tc], span[data-bg], span[data-ff]").forEach((span) => {
    if (tc !== undefined) span.removeAttribute("data-tc");
    if (bg !== undefined) span.removeAttribute("data-bg");
    if (ff !== undefined) span.removeAttribute("data-ff");
    if (!isColorSpan(span)) span.replaceWith(...Array.from(span.childNodes));
  });
  const around = elementOf(range.startContainer);

  // (b) The cut piece is exactly one run: re-colour it rather than wrapping it a second time.
  const pieces = Array.from(frag.childNodes).filter((n) => n.nodeType !== 3 || n.data);
  const only = pieces.length === 1 && isColorSpan(pieces[0]) ? pieces[0] : null;
  if (only) {
    range.insertNode(frag);
    if (paint(only, around)) return finish(only, only);
    const kids = unwrap(only);
    return finish(kids[0], kids[kids.length - 1]);
  }

  // (c) Otherwise wrap the cut piece in a new run (or just put it back when "default" had nothing to override).
  const span = document.createElement("span");
  const colored = paint(span, around);
  if (colored) {
    span.appendChild(frag);
    range.insertNode(span);
    return finish(span, span);
  }
  const kids = Array.from(frag.childNodes);
  range.insertNode(frag);
  return finish(kids[0], kids[kids.length - 1]);
}

/**
 * "Typing font": when a font has been chosen for the page, the first character typed into an EMPTY block is wrapped in
 * that font's run and the caret stays inside it, so the rest of the line (and every new line) continues in it.
 * Typing into existing text never changes: it keeps following the text around the caret.
 * `ff` is the chosen font id (null / "default" = no typing font). Returns true when it wrapped.
 */
export function applyTypingFont(el, ff, nativeEvent) {
  if (!el || !ff || ff === "default" || !isFontId(ff) || !fontCss(ff)) return false;
  if (!nativeEvent || nativeEvent.isComposing || nativeEvent.inputType !== "insertText" || !nativeEvent.data) return false;
  const typed = nativeEvent.data;
  const text = el.textContent.replace(/\u200b/g, "");
  if (text !== typed || el.querySelector("span[data-ff], img, code")) return false;
  const sel = window.getSelection();
  const node = sel?.anchorNode;
  if (!node || node.nodeType !== 3 || !el.contains(node)) return false;
  const span = document.createElement("span");
  span.setAttribute("data-ff", ff);
  span.style.fontFamily = fontCss(ff);
  node.parentNode.insertBefore(span, node);
  span.appendChild(node);
  sel.collapse(node, node.data.length);
  return true;
}

/** Characters between the start of `el` and the caret, in the same units setCaret() takes. */
export function caretOffset(el) {
  const range = currentRange(el);
  if (!range) return "end";
  const pre = document.createRange();
  pre.selectNodeContents(el);
  pre.setEnd(range.startContainer, range.startOffset);
  return pre.toString().length;
}

/**
 * Puts a link at the caret or over the selection. A selection becomes the link text; at a bare caret `label` is inserted.
 * Used by the "Link to…" picker, which already knows the address, so nothing is asked.
 */
export function applyInlineLink(el, href, label = "") {
  if (!el) return false;
  const safe = sanitizeUrl(href);
  if (!safe) return false;
  const range = currentRange(el);
  if (!range) return false;
  if (range.collapsed) {
    const text = String(label || href).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    document.execCommand("insertHTML", false, `<a href="${esc(safe)}">${text}</a>`);
  } else document.execCommand("createLink", false, safe);
  notifyInput(el);
  return true;
}
