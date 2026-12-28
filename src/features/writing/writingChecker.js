// Watches the places where text is written and underlines grammar mistakes in them. The underline is painted with the
// CSS Custom Highlight API: the document itself, and so what is saved, is never touched.
import { checkLines, stopGrammarEngine } from "./grammarEngine.js";
import { issueKey, issuesOf, linesToCheck } from "./grammarRules.js";
import { caretOf, createMirror, readEditable } from "./fieldText.js";
import { carryOver, piecesFor } from "./aiFindings.js";
import { SPELLING } from "./spelling.js";
import { getWritingSettings, isWritingCheckSupported, subscribeWritingSettings } from "./writingSettings.js";

export { isWritingCheckSupported };
const HIGHLIGHT = "sk-grammar", SPELLING_HIGHLIGHT = "sk-spelling";
const PAUSE_MS = 500;
const MIN_WORDS = 3; // the checker is only fetched once there is a sentence to check

/** Text on a canvas (Infinity, Pages, Storyboards), a Markdown box on it, the Markdown tab and its source. */
const FIELDS = [
  ".excalidraw .sketchizi-rich-editor", ".excalidraw-textEditorContainer textarea:not([data-sk-rich-editor])",
  ".sk-md-live:not(.sk-md-live--code)", ".mdt-root [contenteditable='true']", ".mdt-source",
].join(",");
const MARKDOWN = ".sk-md-live, .mdt-source";
const SPELLED = ".mdt-root *"; // the browser's own spelling check is off here (see useOwnSpelling)

const MAX_REMEMBERED = 400;
const wordsIn = (text) => text.trim().split(/\s+/).filter(Boolean).length;

/** `onHide()` is called when what a card shows may be gone, `onField(field)` with what can be checked with AI (one text, or a whole Markdown tab), or null. */
export function createWritingChecker({ onHide, onField }) {
  const fields = new Map(); // field -> { mirror, issues, text, ai }
  const remembered = new Map(); // text -> what the AI found in it, for a text that is closed and opened again
  let scope = null, timer = 0, run = 0, started = false;
  let last = null; // of a long text: { target, caret, size, to }, how far the AI has read

  const paint = () => {
    const all = [...fields.values()].flatMap(({ issues }) => issues);
    for (const [name, spelling] of [[HIGHLIGHT, false], [SPELLING_HIGHLIGHT, true]]) {
      const ranges = all.filter((issue) => issue.spelling === spelling).map((issue) => issue.range);
      if (ranges.length) CSS.highlights.set(name, new Highlight(...ranges)); else CSS.highlights.delete(name);
    }
  };
  const drop = (field) => { fields.get(field)?.mirror?.remove(); fields.delete(field); };
  const watcher = new MutationObserver((changes) => {
    if (changes.every((change) => change.target.classList?.contains("sk-writing-mirror") || [...change.addedNodes, ...change.removedNodes].some((node) => node.className === "sk-writing-mirror"))) return;
    if (!scope?.isConnected) leave(); else if (started) later();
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

  function entryOf(field) {
    let entry = fields.get(field);
    if (!entry) fields.set(field, entry = { mirror: field.nodeName === "TEXTAREA" ? createMirror(field) : null, issues: [] });
    return entry;
  }
  const hasSentence = (list) => list.some((field) => wordsIn(field.value ?? field.textContent) >= MIN_WORDS);
  const fieldsIn = (target) => (target.matches(FIELDS) ? [target] : [...target.querySelectorAll(FIELDS)]);

  const apart = (issues, others) => issues.filter((issue) => !others.some((other) => issue.start < other.end && issue.end > other.start));
  const inOrder = (issues) => issues.sort((one, two) => one.start - two.start);
  /** Turns findings into issues that can be drawn on the text as it is now. */
  function drawerFor(field, now) {
    const caret = document.activeElement === field ? caretOf(field) : -1;
    const { ignored } = getWritingSettings();
    return (ai) => ({ start, end, kind, message, fixes }) => {
      const issue = { field, ai, spelling: kind === SPELLING, start, end, words: now.text.slice(start, end), message, fixes: fixes.slice(0, 3), range: now.rangeOf(start, end) };
      const typing = !ai && end === caret && end === now.text.trimEnd().length; // the word is not finished yet
      return issue.range && !typing && !ignored.has(issueKey(issue)) ? [issue] : [];
    };
  }
  /** What the AI found is drawn at once: the quick checker is a large download, and may not come at all. */
  function showAi(field) {
    const entry = entryOf(field);
    if (!entry.ai && !remembered.size) return;
    const now = entry.mirror?.read() || readEditable(field);
    const ai = aiFindings(entry, now.text).flatMap(drawerFor(field, now)(true));
    const quick = entry.issues.filter((issue) => !issue.ai && issue.range.toString().replace(/\u00a0/g, " ") === issue.words);
    entry.issues = inOrder([...ai, ...apart(quick, ai)]);
  }

  async function checkField(field, current) {
    const entry = entryOf(field);
    const source = field.matches(MARKDOWN);
    const lines = linesToCheck((entry.mirror?.read() || readEditable(field)).text, source);
    const found = await checkLines(lines.map((line) => line.text), source ? "markdown" : "plaintext", field.matches(SPELLED));
    if (current !== run || !field.isConnected) return;
    // Read again: the page may have drawn the same text anew while the checker was busy.
    const now = entry.mirror?.read() || readEditable(field);
    const drawn = drawerFor(field, now);
    const ai = aiFindings(entry, now.text).flatMap(drawn(true));
    const quick = lines.flatMap((line, index) => (now.text.startsWith(line.text, line.start) ? issuesOf(line.text, found[index], line.previous) : [])
      .flatMap((lint) => drawn(false)({ ...lint, start: line.start + lint.start, end: line.start + lint.end })));
    // The AI saw the whole sentence, so where both found something its advice is shown.
    entry.issues = inOrder([...ai, ...apart(quick, ai)]);
  }

  async function check() {
    if (!scope?.isConnected) { leave(); return; }
    const current = ++run;
    const list = fieldsIn(scope);
    const active = list.indexOf(document.activeElement);
    if (active > 0) list.unshift(...list.splice(active, 1)); // where you write comes first
    if (!started) {
      if (!hasSentence(list)) return;
      started = true;
    }
    [...fields.keys()].filter((field) => !list.includes(field)).forEach(drop);
    onField(hasSentence(list) ? scope : null);
    list.forEach(showAi);
    paint();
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
  /** Until something is written, a click in a text only offers the AI check; the quick checker is not fetched for it. */
  const onFocus = (event) => {
    const field = fieldOf(event);
    if (!field) return;
    enter(field);
    if (started) later(); else onField(hasSentence(fieldsIn(scope)) ? scope : null);
  };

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
      for (const field of fieldsIn(target)) {
        const entry = entryOf(field); // the quick check may not have come this far
        const { text } = entry.mirror?.read() || readEditable(field);
        if (document.activeElement === field && caretOf(field) >= 0) caret = base + caretOf(field);
        parts.push({ field, entry, text, base, lines: linesToCheck(text, field.matches(MARKDOWN)).map((line) => ({ text: line.text, start: base + line.start })) });
        base += text.length + 1;
      }
      const lines = parts.flatMap((part) => part.lines);
      const goesOn = last?.target === target && last.caret === caret && last.size === base;
      const { pieces, partial } = piecesFor(lines, goesOn ? last.to + 1 : caret);
      if (!pieces.length) return { count: 0, partial, left: null };
      const { findings, left } = await ask(pieces);
      const from = pieces[0].start, to = pieces.at(-1).start + pieces.at(-1).text.length;
      const more = lines.some((line) => line.start + line.text.length > to);
      last = partial ? { target, caret, size: base, to: more ? to : -1 } : null;
      started = true;
      for (const part of parts) {
        if (part.base + part.text.length < from || part.base > to) continue; // not read this time
        const own = findings.filter((item) => item.start >= part.base && item.end <= part.base + part.text.length).map((item) => ({ ...item, start: item.start - part.base, end: item.end - part.base }));
        const before = part.entry.ai ? carryOver(part.entry.ai, part.entry.text, part.text) : remembered.get(part.text) || [];
        own.push(...before.filter((item) => item.end + part.base <= from || item.start + part.base >= to)); // from another part of a long text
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
