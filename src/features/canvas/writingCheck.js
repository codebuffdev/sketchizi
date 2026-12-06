// Offline writing check for canvas text: typos, missing apostrophes, repeated words, spacing, capitalisation,
// wordy phrases, long sentences and a readability grade. Everything is deterministic and pure (no network, no
// DOM), so it is instant, free, private and unit-testable.
//
// Two kinds of finding:
//   "fix"   - a mechanical error with one right answer; carries `replacement` and is safe for "Fix all".
//   "style" - advice. Wordy phrases carry a replacement; fillers, passive voice and long sentences do not.
//
// Canvas text is often a diagram label ("api gateway", "GET,POST", "v1.Beta"), so the fixers are
// conservative: they skip anything that looks like an identifier, URL, path or number.

export const ISSUE_KINDS = Object.freeze({
  typo: "Spelling",
  contraction: "Missing apostrophe",
  repeat: "Repeated word",
  spacing: "Spacing",
  capital: "Capitalisation",
  pronoun: "Capitalisation",
  wordy: "Wordy",
  filler: "Weak word",
  passive: "Passive voice",
  long: "Long sentence",
});

export const LONG_SENTENCE_WORDS = 25;

const TYPOS = Object.freeze({
  teh: "the", adn: "and", taht: "that", thier: "their", recieve: "receive", recieved: "received", wich: "which",
  seperate: "separate", seperately: "separately", definately: "definitely", definatly: "definitely",
  occured: "occurred", occurence: "occurrence", untill: "until", adress: "address", begining: "beginning",
  beleive: "believe", calender: "calendar", collegue: "colleague", comming: "coming", concious: "conscious",
  enviroment: "environment", existance: "existence", foriegn: "foreign", goverment: "government",
  immediatly: "immediately", independant: "independent", knowlege: "knowledge", libary: "library",
  neccessary: "necessary", necesary: "necessary", noticable: "noticeable", occassion: "occasion",
  persistant: "persistent", posible: "possible", prefered: "preferred", realy: "really", refered: "referred",
  relevent: "relevant", responsability: "responsibility", succesful: "successful", sucess: "success",
  suprise: "surprise", tommorow: "tomorrow", truely: "truly", wierd: "weird", writting: "writing",
  alot: "a lot", accomodate: "accommodate", acheive: "achieve", agressive: "aggressive", apparant: "apparent",
  arguement: "argument", basicly: "basically", buisness: "business", catagory: "category", dependancy: "dependency",
  excersize: "exercise", greatful: "grateful", harrass: "harass", happend: "happened", intresting: "interesting",
  mispell: "misspell", oppurtunity: "opportunity", paralel: "parallel", priviledge: "privilege", reccomend: "recommend",
  seige: "siege", shedule: "schedule", tendancy: "tendency", usefull: "useful", wether: "whether",
});

const CONTRACTIONS = Object.freeze({
  dont: "don't", cant: "can't", wont: "won't", isnt: "isn't", arent: "aren't", wasnt: "wasn't", werent: "weren't",
  doesnt: "doesn't", didnt: "didn't", couldnt: "couldn't", shouldnt: "shouldn't", wouldnt: "wouldn't",
  havent: "haven't", hasnt: "hasn't", hadnt: "hadn't", im: "I'm", ive: "I've", youre: "you're", theyre: "they're",
  thats: "that's", whats: "what's", lets: "let's",
});
// Real words in their own right ("lets", "wont"), so they are never flagged.
const REAL_WORDS = new Set(["wont", "lets"]);

const WORDY = Object.freeze([
  ["in order to", "to"], ["due to the fact that", "because"], ["at this point in time", "now"],
  ["in the event that", "if"], ["prior to", "before"], ["subsequent to", "after"], ["with regard to", "about"],
  ["with respect to", "about"], ["for the purpose of", "for"], ["in spite of the fact that", "although"],
  ["a large number of", "many"], ["the majority of", "most"], ["is able to", "can"], ["has the ability to", "can"],
  ["in close proximity to", "near"], ["each and every", "every"], ["first and foremost", "first"],
  ["utilize", "use"], ["utilise", "use"], ["commence", "start"],
]);

const FILLERS = Object.freeze(["very", "really", "just", "actually", "basically", "literally", "quite", "simply", "totally", "extremely"]);
const IRREGULAR_PARTICIPLES = "written|taken|given|made|done|seen|known|shown|built|chosen|broken|driven|held|kept|sent|set|found|lost|paid|told|understood";
const PASSIVE = new RegExp(`\\b(?:is|are|was|were|been|being|be)\\s+(?:\\w{2,}ed|${IRREGULAR_PARTICIPLES})\\b`, "gi");
// Words ending in -ed that are not participles, so "is need" / "is hundred" never reads as passive.
const NOT_PARTICIPLES = new Set(["need", "speed", "seed", "feed", "bleed", "breed", "proceed", "succeed", "exceed", "indeed", "hundred", "naked", "wicked", "sacred", "shed", "sled", "bed", "red"]);

const isLetter = (c) => /\p{L}/u.test(c || "");
const isLower = (c) => isLetter(c) && c === c.toLowerCase() && c !== c.toUpperCase();

/**
 * Lighter guard for the "missing space after , ; . ! ?" rules: a dot or comma between two words is the very
 * thing they look for, so only skip tokens that are clearly URLs, paths, versions, snake_case or camelCase.
 */
function unsafeForPunctuationSpacing(token) {
  return /[\d_/\\@#:]/.test(token) || /[a-z][A-Z]/.test(token) || /^https?|^www\./i.test(token);
}

/** Identifier-ish tokens are never auto-corrected: snake_case, camelCase, paths, URLs, versions, digits. */
export function looksLikeIdentifier(token) {
  return /[\d_/\\@#:]/.test(token) || /[a-z][A-Z]/.test(token) || /\.\w/.test(token) || /^https?|^www\./i.test(token);
}

function matchCase(source, replacement) {
  if (source.length > 1 && source === source.toUpperCase() && /[A-Z]/.test(source)) return replacement.toUpperCase();
  if (source[0] !== source[0].toLowerCase()) return replacement[0].toUpperCase() + replacement.slice(1);
  return replacement;
}

/** Tokens with their offsets, split on whitespace (so "node.js," stays one token for identifier checks). */
function tokenAt(text, index) {
  let a = index;
  let b = index;
  while (a > 0 && !/\s/.test(text[a - 1])) a -= 1;
  while (b < text.length && !/\s/.test(text[b])) b += 1;
  return text.slice(a, b);
}

/* ------------------------------------------------------------------ stats */

function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const groups = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "").match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

export function sentenceSpans(text) {
  // A sentence ends at . ! ? followed by space/end, or at a line break. Lines without punctuation count as one.
  const spans = [];
  const re = /[^\n.!?]+(?:[.!?]+(?=\s|$)|(?=\n|$))|[.!?]+/g;
  let m;
  while ((m = re.exec(text))) {
    if (!/[\p{L}\p{N}]/u.test(m[0])) continue;
    const lead = m[0].length - m[0].trimStart().length;
    spans.push({ start: m.index + lead, end: m.index + m[0].trimEnd().length });
  }
  return spans;
}

export function textStats(text) {
  const words = text.match(WORD) || [];
  const sentences = sentenceSpans(text);
  const syl = words.reduce((sum, w) => sum + syllables(w), 0);
  const wordCount = words.length;
  const sentenceCount = Math.max(1, sentences.length);
  // Flesch-Kincaid grade level; meaningless on a handful of words, so it is withheld below 10.
  const grade = wordCount >= 10
    ? Math.max(0, Math.round((0.39 * (wordCount / sentenceCount) + 11.8 * (syl / wordCount) - 15.59) * 10) / 10)
    : null;
  return {
    words: wordCount,
    sentences: wordCount ? sentences.length || 1 : 0,
    characters: text.length,
    readingSeconds: Math.round((wordCount / 200) * 60),
    grade,
  };
}

/* ------------------------------------------------------------------ analysis */

/**
 * -> { stats, issues[] }. Each issue: { id, kind, label, severity: "fix"|"style", start, end, excerpt,
 * message, replacement? }. Issues never overlap: when two findings collide, the earlier one wins.
 */
export function analyzeWriting(input) {
  const text = String(input ?? "").replace(/\r\n?/g, "\n");
  const found = [];
  const add = (kind, severity, start, end, message, replacement) => {
    found.push({ kind, severity, start, end, message, ...(replacement !== undefined ? { replacement } : {}) });
  };

  // Typos and missing apostrophes (whole tokens; identifier-like tokens are skipped).
  for (const m of text.matchAll(WORD)) {
    const word = m[0];
    const start = m.index;
    const end = start + word.length;
    const lower = word.toLowerCase();
    if (looksLikeIdentifier(tokenAt(text, start))) continue;
    if (Object.hasOwn(TYPOS, lower)) {
      add("typo", "fix", start, end, `"${word}" looks misspelled.`, matchCase(word, TYPOS[lower]));
    } else if (Object.hasOwn(CONTRACTIONS, lower)) {
      if (REAL_WORDS.has(lower) || (lower === "im" && word !== "im")) continue;
      add("contraction", "fix", start, end, `Missing apostrophe in "${word}".`, matchCase(word, CONTRACTIONS[lower]));
    }
  }

  // Standalone lowercase "i" and its contractions.
  for (const m of text.matchAll(/(?<![\p{L}\p{N}./\\_-])i(?:['’](?:m|ll|ve|d))?(?![\p{L}\p{N}/\\_-])(?!\.\p{L})/gu)) {
    add("pronoun", "fix", m.index, m.index + m[0].length, `Write "${m[0]}" with a capital I.`, `I${m[0].slice(1)}`);
  }

  // Repeated words on one line ("the the"); "had had" and "that that" are legitimate.
  for (const m of text.matchAll(/\b([\p{L}]+)([ \t]+)\1\b/giu)) {
    const word = m[1].toLowerCase();
    if (word === "had" || word === "that" || word.length < 2) continue;
    add("repeat", "fix", m.index, m.index + m[0].length, `"${m[1]}" is repeated.`, m[1]);
  }

  // Spacing.
  for (const m of text.matchAll(/(?<=\S)[ ]{2,}(?=\S)/g)) {
    add("spacing", "fix", m.index, m.index + m[0].length, "Extra spaces.", " ");
  }
  for (const m of text.matchAll(/(?<=\p{L})[ ]+(?=[,;!?](?:\s|$))/gu)) {
    add("spacing", "fix", m.index, m.index + m[0].length, "Remove the space before the punctuation.", "");
  }
  // Lowercase-before only: "GET,POST" in a diagram label is deliberate, "so,we" in prose is a slip.
  for (const m of text.matchAll(/(?<=\p{Ll})([,;])(?=\p{L})/gu)) {
    if (unsafeForPunctuationSpacing(tokenAt(text, m.index))) continue;
    add("spacing", "fix", m.index, m.index + 1, `Add a space after "${m[1]}".`, `${m[1]} `);
  }
  for (const m of text.matchAll(/(?<=\p{Ll})([.!?])(?=\p{Lu}\p{Ll})/gu)) {   // "ends.Next", not "Next.JS"
    if (unsafeForPunctuationSpacing(tokenAt(text, m.index))) continue;
    add("spacing", "fix", m.index, m.index + 1, `Add a space after "${m[1]}".`, `${m[1]} `);
  }

  // Sentence-start capitalisation. A sentence that starts after ". " is a "fix". The very first character is only
  // advice ("style"), and only for real prose, because diagram labels like "api gateway" are meant lowercase.
  const words = text.match(WORD) || [];
  const proseLike = words.length >= 5 || /[.!?](?:\s|$)/.test(text);
  const ABBREVIATION = /(?:^|\s)(?:e\.g|i\.e|etc|vs|inc|ltd|dr|mr|mrs|ms|st|approx|fig|no)$/i;
  const starts = [];
  const first = text.search(/\S/);
  if (first >= 0 && proseLike) starts.push({ at: first, severity: "style" });
  for (const m of text.matchAll(/[.!?]["')\]]*[ \t]+(?=\p{L})/gu)) {
    const before = text.slice(0, m.index);
    if (ABBREVIATION.test(before) || /(?:^|\s)(?:\d+|\p{Ll})$/u.test(before)) continue; // abbreviations, "1." and "a." list markers (not the pronoun "I.")
    starts.push({ at: m.index + m[0].length, severity: "fix" });
  }
  const seen = new Set();
  for (const { at, severity } of starts) {
    if (seen.has(at)) continue;
    seen.add(at);
    const letter = text[at];
    if (!isLower(letter) || looksLikeIdentifier(tokenAt(text, at))) continue;
    add("capital", severity, at, at + 1, "Start the sentence with a capital letter.", letter.toUpperCase());
  }

  // Wordy phrases.
  for (const [phrase, plain] of WORDY) {
    const re = new RegExp(`\\b${phrase.replace(/ /g, "\\s+")}\\b`, "gi");
    for (const m of text.matchAll(re)) {
      add("wordy", "style", m.index, m.index + m[0].length, `"${m[0]}" can be "${plain}".`, matchCase(m[0], plain));
    }
  }

  // Weak words (advice only).
  for (const m of text.matchAll(new RegExp(`\\b(?:${FILLERS.join("|")})\\b`, "gi"))) {
    add("filler", "style", m.index, m.index + m[0].length, `"${m[0]}" rarely adds meaning. Cut it or pick a stronger word.`);
  }

  // Passive voice heuristic (advice only).
  for (const m of text.matchAll(PASSIVE)) {
    if (NOT_PARTICIPLES.has(m[0].toLowerCase().split(/\s+/).pop())) continue;
    add("passive", "style", m.index, m.index + m[0].length, `"${m[0]}" may be passive. Name who does the action.`);
  }

  // Long sentences (advice only).
  for (const span of sentenceSpans(text)) {
    const count = (text.slice(span.start, span.end).match(WORD) || []).length;
    if (count > LONG_SENTENCE_WORDS) add("long", "style", span.start, span.end, `Long sentence (${count} words). Consider splitting it.`);
  }

  // Order by position, drop overlaps (the earlier / "fix" finding wins), then decorate.
  found.sort((a, b) => a.start - b.start || (a.severity === "fix" ? -1 : 1) - (b.severity === "fix" ? -1 : 1) || b.end - a.end);
  const issues = [];
  let cursor = -1;
  for (const item of found) {
    if (item.start < cursor && item.kind !== "long") continue;
    // A "long sentence" spans many words and may contain other findings; keep it but do not let it block them.
    if (item.kind !== "long") cursor = item.end;
    issues.push({
      ...item,
      id: `${item.kind}:${item.start}`,
      label: ISSUE_KINDS[item.kind],
      excerpt: excerptAround(text, item.start, item.end),
    });
  }
  return { stats: textStats(text), issues };
}

function excerptAround(text, start, end) {
  const from = Math.max(0, start - 18);
  const to = Math.min(text.length, end + 18);
  const lead = from > 0 ? "…" : "";
  const trail = to < text.length ? "…" : "";
  return {
    before: lead + text.slice(from, start).replace(/\n/g, " "),
    match: text.slice(start, Math.min(end, start + 60)).replace(/\n/g, " ") + (end - start > 60 ? "…" : ""),
    after: text.slice(end, to).replace(/\n/g, " ") + trail,
  };
}

/** Issues that have a replacement (what "Fix" / "Fix all" can apply). */
export const isFixable = (issue) => typeof issue.replacement === "string";

function applyOnce(text, { ids, only }) {
  const { issues } = analyzeWriting(text);
  const chosen = issues.filter((issue) => isFixable(issue)
    && (ids === "all" || ids.includes(issue.id))
    && (!only || issue.severity === only));
  let out = text;
  for (const issue of [...chosen].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, issue.start) + issue.replacement + out.slice(issue.end);
  }
  return out;
}

/**
 * Apply replacements for the given issue ids, or `ids: "all"` for every fixable issue; `only: "fix"` limits that
 * to mechanical errors (what "Fix all" uses). Edits apply from the end so offsets stay valid. Fixing one thing
 * can reveal another ("teh teh" -> "teh" -> "the"), so "all" repeats until stable (at most 3 passes); a list of
 * ids applies once, because ids are positions in the text as it was analysed.
 */
export function applyWritingFixes(input, { ids = "all", only = null } = {}) {
  let text = String(input ?? "").replace(/\r\n?/g, "\n");
  const passes = ids === "all" ? 3 : 1;
  for (let i = 0; i < passes; i += 1) {
    const next = applyOnce(text, { ids, only });
    if (next === text) break;
    text = next;
  }
  return text;
}

export const readingTimeLabel = (seconds) => (seconds < 60 ? `${Math.max(seconds, 1)} sec read` : `${Math.round(seconds / 60)} min read`);

export function gradeLabel(grade) {
  if (grade == null) return null;
  if (grade <= 6) return "Easy";
  if (grade <= 10) return "Clear";
  if (grade <= 14) return "Dense";
  return "Hard";
}
