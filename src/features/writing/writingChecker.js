// Watches the places where text is written and underlines grammar mistakes in them. The underline is painted with the
// CSS Custom Highlight API: the document itself, and so what is saved, is never touched.
import { checkLines, stopGrammarEngine } from "./grammarEngine.js";
import { issueKey, linesToCheck, usefulIssues } from "./grammarRules.js";
import { caretOf, createMirror, readEditable } from "./fieldText.js";
import { carryOver, piecesFor } from "./aiFindings.js";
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

const MAX_REMEMBERED = 400;
const wordsIn = (text) => text.trim().split(/\s+/).filter(Boolean).length;

/** `onHide()` is called when what a card shows may be gone, `onField(field)` with what can be checked with AI (one text, or a whole Markdown tab), or null. */
export function createWritingChecker({ onHide, onField }) {
  const fields = new Map(); // field -> { mirror, issues, text, ai }
  const remembered = new Map(); // text -> what the AI found in it, for a text that is closed and opened again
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
    onField(null);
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

  function remember(text, findings) {
    remembered.delete(text);
    if (findings.length) remembered.set(text, findings);
    if (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value);
  }
  /** What the AI found, moved along to where it is in the text now. */
  function aiFindings(entry, text) {
    entry.ai = entry.ai ? carryOver(entry.ai, entry.text, text) : remembered.get(text) || null;
    entry.text = text;
    if (entry.ai) remember(text, entry.ai);
    return entry.ai || [];
  }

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
    const drawn = ({ start, end, message, fixes }) => {
      const issue = { field, start, end, words: now.text.slice(start, end), message, fixes: fixes.slice(0, 3), range: now.rangeOf(start, end) };
      const typing = end === caret && end === now.text.trimEnd().length; // the word is not finished yet
      return issue.range && !typing && !ignored.has(issueKey(issue)) ? [issue] : [];
    };
    const ai = aiFindings(entry, now.text).flatMap(drawn);
    const quick = lines.flatMap((line, index) => (now.text.startsWith(line.text, line.start) ? usefulIssues(line.text, found[index], line.previous) : [])
      .flatMap((lint) => drawn({ ...lint, start: line.start + lint.start, end: line.start + lint.end })));
    // The AI saw the whole sentence, so where both found something its advice is shown.
    entry.issues = [...ai, ...quick.filter((issue) => !ai.some((other) => issue.start < other.end && issue.end > other.start))].sort((one, two) => one.start - two.start);
  }

  async function check() {
    if (!scope?.isConnected) { leave(); return; }
    const current = ++run;
    const list = scope.matches(FIELDS) ? [scope] : [...scope.querySelectorAll(FIELDS)];
    const active = list.indexOf(document.activeElement);
    if (active > 0) list.unshift(...list.splice(active, 1)); // where you write comes first
    if (!started) {
      if (!list.some((field) => wordsIn(field.value ?? field.textContent) >= MIN_WORDS)) return;
      started = true;
    }
    [...fields.keys()].filter((field) => !list.includes(field)).forEach(drop);
    onField(list.some((field) => wordsIn(field.value ?? field.textContent) >= MIN_WORDS) ? scope : null);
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
    /** Asks `ask(pieces)` once about all the text in `target` and underlines what it found: `{ count, partial, left }`. */
    async checkWithAi(target, ask) {
      const parts = []; // the texts, as if they were one below the other
      let base = 0, caret = -1;
      for (const field of target.matches(FIELDS) ? [target] : target.querySelectorAll(FIELDS)) {
        const entry = fields.get(field);
        if (!entry) continue;
        const { text } = entry.mirror?.read() || readEditable(field);
        if (document.activeElement === field && caretOf(field) >= 0) caret = base + caretOf(field);
        parts.push({ field, entry, text, base, lines: linesToCheck(text, field.matches(MARKDOWN)).map((line) => ({ text: line.text, start: base + line.start })) });
        base += text.length + 1;
      }
      const { pieces, partial } = piecesFor(parts.flatMap((part) => part.lines), caret);
      if (!pieces.length) return { count: 0, partial, left: null };
      const { findings, left } = await ask(pieces);
      const from = pieces[0].start, to = pieces.at(-1).start + pieces.at(-1).text.length;
      for (const part of parts) {
        if (part.base + part.text.length < from || part.base > to) continue; // not read this time
        const own = findings.filter((item) => item.start >= part.base && item.end <= part.base + part.text.length).map((item) => ({ ...item, start: item.start - part.base, end: item.end - part.base }));
        remember(part.text, own);
        // Written on while the AI was reading: the findings move along in the next check.
        if (fields.get(part.field) === part.entry) Object.assign(part.entry, { ai: own, text: part.text });
      }
      later(0);
      return { count: findings.length, partial, left };
    },
    destroy() { unsubscribe(); stop(); },
  };
}
