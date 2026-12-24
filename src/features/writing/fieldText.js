// Reads the text of an editor and finds places in it again as Ranges. A <textarea> cannot be underlined, so its text
// is laid out once more in an invisible copy exactly on top of it, and the underline is drawn on that.

/** Same length, so places stay right: a non-breaking space is a space. */
const plain = (text) => text.replace(/\u00a0/g, " ");

/** The text of an editable element: `{ text, rangeOf(start, end) }`; no range for text in inline code. */
export function readEditable(root) {
  const nodes = [];
  let text = "";
  (function walk(parent, code) {
    for (const child of parent.childNodes) {
      if (child.nodeType === 3) { nodes.push({ node: child, start: text.length, code }); text += child.data; }
      else if (child.nodeName === "BR") text += "\n";
      else if (child.nodeType === 1) {
        if (child.getAttribute("contenteditable") === "false") text += " ";
        else walk(child, code || child.nodeName === "CODE" || (child.dataset.skFlags || "").includes("c"));
      }
    }
  })(root, false);
  return {
    text: plain(text),
    rangeOf(start, end) {
      const last = (entry) => entry.start + entry.node.length;
      const from = nodes.find((entry) => start >= entry.start && start < last(entry));
      const to = nodes.find((entry) => end > entry.start && end <= last(entry));
      if (!from || !to || from.code || to.code) return null;
      const range = document.createRange();
      range.setStart(from.node, start - from.start);
      range.setEnd(to.node, end - to.start);
      return range;
    },
  };
}

const COPIED = [
  "fontFamily", "fontSize", "fontWeight", "fontStyle", "fontStretch", "fontVariantLigatures", "fontFeatureSettings", "lineHeight", "letterSpacing", "wordSpacing", "textAlign", "textIndent",
  "textTransform", "whiteSpace", "wordBreak", "overflowWrap", "tabSize", "direction", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "transform", "transformOrigin",
];

/** The invisible copy of a <textarea>, right after it in the page. */
export function createMirror(field) {
  const box = document.createElement("div");
  box.className = "sk-writing-mirror";
  box.setAttribute("aria-hidden", "true");
  const node = document.createTextNode("");
  box.append(node);
  const scroll = () => { box.scrollTop = field.scrollTop; box.scrollLeft = field.scrollLeft; };
  const sync = () => {
    if (!field.isConnected) return;
    if (box.previousSibling !== field) field.after(box);
    const style = getComputedStyle(field);
    for (const name of COPIED) box.style[name] = style[name];
    Object.assign(box.style, { left: `${field.offsetLeft + field.clientLeft}px`, top: `${field.offsetTop + field.clientTop}px`, width: `${field.clientWidth}px`, height: `${field.clientHeight}px`, zIndex: style.zIndex });
    if (node.data !== field.value) node.data = field.value;
    scroll();
  };
  const watcher = new MutationObserver(sync);
  watcher.observe(field, { attributes: true, attributeFilter: ["style", "class"] });
  const resized = new ResizeObserver(sync);
  resized.observe(field);
  field.addEventListener("scroll", scroll, { passive: true });
  field.addEventListener("input", sync);
  sync();
  return {
    read() {
      sync();
      return {
        text: plain(field.value),
        rangeOf(start, end) {
          if (end > node.length) return null;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, end);
          return range;
        },
      };
    },
    remove() {
      watcher.disconnect();
      resized.disconnect();
      field.removeEventListener("scroll", scroll);
      field.removeEventListener("input", sync);
      box.remove();
    },
  };
}

/** Where the caret is, in the same count as `readEditable`; -1 when it is not in the field or text is selected. */
export function caretOf(field) {
  if (field.nodeName === "TEXTAREA") return field.selectionStart === field.selectionEnd ? field.selectionStart : -1;
  const selection = window.getSelection();
  if (!selection?.isCollapsed || !field.contains(selection.anchorNode)) return -1;
  const before = document.createRange();
  before.selectNodeContents(field);
  before.setEnd(selection.anchorNode, selection.anchorOffset);
  const part = document.createElement("div");
  part.append(before.cloneContents());
  return readEditable(part).text.length;
}

/** Makes the fix as if it was typed, so the editor saves it and Undo takes it back. */
export function applyFix(field, issue, fix) {
  field.focus({ preventScroll: true });
  const from = fix.type === "insert" ? issue.end : issue.start;
  if (field.nodeName === "TEXTAREA") field.setSelectionRange(from, issue.end);
  else {
    const range = issue.range.cloneRange();
    if (fix.type === "insert") range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  }
  return fix.type === "remove" || !fix.text ? document.execCommand("delete") : document.execCommand("insertText", false, fix.text);
}
