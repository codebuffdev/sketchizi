// Watches the places where text is written and underlines grammar mistakes in them. The underline is painted with the
// CSS Custom Highlight API: the document itself, and so what is saved, is never touched.
import { checkLines, stopGrammarEngine } from "./grammarEngine.js";
import { issueKey, linesToCheck, usefulIssues } from "./grammarRules.js";
import { caretOf, createMirror, readEditable } from "./fieldText.js";
import { getWritingSettings, subscribeWritingSettings } from "./writingSettings.js";

const HIGHLIGHT = "sk-grammar";
const PAUSE_MS = 500;
const MIN_WORDS = 3; // the checker is only fetched once there is a sentence to check

/** Text on a canvas (Infinity, Pages, Storyboards), a Markdown box on it, the Markdown tab and its source. */
const FIELDS = [
  ".excalidraw .sketchizi-rich-editor", ".excalidraw-textEditorContainer textarea:not([data-sk-rich-editor])",
  ".sk-md-live:not(.sk-md-live--code)", ".mdt-root [contenteditable='true']", ".mdt-source",
].join(",");
const MARKDOWN = ".sk-md-live, .mdt-source";

export const isWritingCheckSupported = () => typeof window !== "undefined" && Boolean(window.CSS?.highlights) && typeof window.Highlight !== "undefined" && typeof Worker !== "undefined";

/** `onHide()` is called when what a card shows may be gone. */
export function createWritingChecker({ onHide }) {
  const fields = new Map(); // field -> { mirror, issues }
  let scope = null, timer = 0, run = 0, started = false;

  const paint = () => {
    const ranges = [];
    fields.forEach(({ issues }) => issues.forEach((issue) => ranges.push(issue.range)));
    if (ranges.length) CSS.highlights.set(HIGHLIGHT, new Highlight(...ranges)); else CSS.highlights.delete(HIGHLIGHT);
  };
  const drop = (field) => { fields.get(field)?.mirror?.remove(); fields.delete(field); };
  const watcher = new MutationObserver((changes) => {
    if (changes.every((change) => change.target.classList?.contains("sk-writing-mirror") || [...change.addedNodes, ...change.removedNodes].some((node) => node.className === "sk-writing-mirror"))) return;
    if (!scope?.isConnected) leave(); else later();
  });

  function leave() {
    run += 1;
    clearTimeout(timer);
    watcher.disconnect();
    [...fields.keys()].forEach(drop);
    scope = null;
    paint();
    onHide();
  }
  /** A Markdown tab is checked as a whole; on a canvas there is only the text that is open. */
  function enter(field) {
    const next = field.closest(".mdt-root") || field;
    if (next === scope) return;
    leave();
    scope = next;
    watcher.observe(scope, { childList: true, characterData: true, subtree: true });
    if (scope.parentNode) watcher.observe(scope.parentNode, { childList: true });
  }
  function later(delay = PAUSE_MS) { clearTimeout(timer); timer = setTimeout(check, delay); }

  async function checkField(field, current) {
    let entry = fields.get(field);
    if (!entry) fields.set(field, entry = { mirror: field.nodeName === "TEXTAREA" ? createMirror(field) : null, issues: [] });
    const source = field.matches(MARKDOWN);
    const lines = linesToCheck((entry.mirror?.read() || readEditable(field)).text, source);
    const found = await checkLines(lines.map((line) => line.text), source ? "markdown" : "plaintext");
    if (current !== run || !field.isConnected) return;
    // Read again: the page may have drawn the same text anew while the checker was busy.
    const now = entry.mirror?.read() || readEditable(field);
    const caret = document.activeElement === field ? caretOf(field) : -1;
    const { ignored } = getWritingSettings();
    entry.issues = lines.flatMap((line, index) => (now.text.startsWith(line.text, line.start) ? usefulIssues(line.text, found[index], line.previous) : []).map((lint) => {
      const start = line.start + lint.start, end = line.start + lint.end;
      const issue = { field, start, end, words: now.text.slice(start, end), message: lint.message, fixes: lint.fixes.slice(0, 3), range: now.rangeOf(start, end) };
      const typing = end === caret && end === now.text.trimEnd().length; // the word is not finished yet
      return issue.range && !typing && !ignored.has(issueKey(issue)) ? issue : null;
    })).filter(Boolean);
  }

  async function check() {
    if (!scope?.isConnected) { leave(); return; }
    const current = ++run;
    const list = scope.matches(FIELDS) ? [scope] : [...scope.querySelectorAll(FIELDS)];
    const active = list.indexOf(document.activeElement);
    if (active > 0) list.unshift(...list.splice(active, 1)); // where you write comes first
    if (!started) {
      const words = (field) => (field.value ?? field.textContent).trim().split(/\s+/).length;
      if (!list.some((field) => words(field) >= MIN_WORDS)) return;
      started = true;
    }
    [...fields.keys()].filter((field) => !list.includes(field)).forEach(drop);
    try {
      for (const field of list) {
        await checkField(field, current);
        if (current !== run) return;
        if (field === list[0]) paint();
      }
      paint();
    } catch { /* the engine reported why; the next pause in writing tries again */ }
  }

  const fieldOf = (event) => (event.target instanceof Element ? event.target.closest(FIELDS) : null);
  const onInput = (event) => {
    const field = fieldOf(event);
    if (!field) return;
    onHide();
    enter(field);
    const entry = fields.get(field);
    if (entry) {
      // An underline must not stay on words that were changed; the ones before and after move along.
      if (entry.mirror) entry.issues = []; else entry.issues = entry.issues.filter((issue) => issue.range.toString().replace(/\u00a0/g, " ") === issue.words);
      paint();
    }
    later();
  };
  const onFocus = (event) => { const field = started && fieldOf(event); if (field) { enter(field); later(); } };

  function start() {
    document.addEventListener("input", onInput, true);
    document.addEventListener("focusin", onFocus, true);
    const field = document.activeElement?.closest?.(FIELDS);
    if (field) { enter(field); later(0); }
  }
  function stop() {
    document.removeEventListener("input", onInput, true);
    document.removeEventListener("focusin", onFocus, true);
    leave();
    started = false;
    stopGrammarEngine();
  }

  let { enabled, ignored } = getWritingSettings();
  if (enabled) start();
  const unsubscribe = subscribeWritingSettings(() => {
    const next = getWritingSettings();
    if (next.enabled !== enabled) { enabled = next.enabled; if (enabled) start(); else stop(); }
    if (next.ignored !== ignored) { ignored = next.ignored; if (scope) later(0); }
  });

  return {
    /** The issue drawn at a point of the window, if the pointer is over a checked field. */
    issueAt(target, x, y) {
      const field = target instanceof Element ? target.closest(FIELDS) : null;
      return fields.get(field)?.issues.find((issue) => [...issue.range.getClientRects()].some((rect) => x >= rect.left - 1 && x <= rect.right + 1 && y >= rect.top - 2 && y <= rect.bottom + 5)) || null;
    },
    /** The next issue in the field with the caret: the one after `issue`, or the first from the caret on. */
    nextIssue(issue) {
      const field = document.activeElement;
      const issues = fields.get(field)?.issues || [];
      if (issue) return issues[(issues.indexOf(issue) + 1) % issues.length] || null;
      const caret = caretOf(field);
      return issues.find((item) => item.end >= caret) || issues[0] || null;
    },
    recheck: () => later(0),
    destroy() { unsubscribe(); stop(); },
  };
}
