// What of the grammar checker's findings is worth showing. Pure, no DOM.
import { SPELLING, isCodeName, isKnownWord, staysSmall } from "./spelling.js";

/** Off: spelling is looked up on its own (spelling.js) or left to the browser, and the rest is taste (Oxford comma, "…") or noise on a board ("TODO", long notes). */
export const RULES_OFF = ["SpellCheck", "LongSentences", "ToDoHyphen", "OxfordComma", "NoOxfordComma", "UseEllipsisCharacter", "EllipsisLength", "Dashes", "UseTitleCase"];

const DIALECTS = { IN: "Indian", GB: "British", IE: "British", NZ: "British", ZA: "British", AU: "Australian", CA: "Canadian" };
/** "en-IN" -> "Indian". Anything unknown is American English. */
export const dialectFor = (language = "") => DIALECTS[/^en-([a-z]{2})/i.exec(language)?.[1]?.toUpperCase()] || "American";

const TECHNICAL = /[./\\_\-@#:=$<>{}[\]]/;
/** Part of a file name, an address or a command: "deploy.yaml", "--force", "a/b". A full stop after the word is not. */
function insideTechnicalWord(text, start, end) {
  const before = text[start - 1] || "", after = text[end] || "", next = text[end + 1] || "";
  return (TECHNICAL.test(before) && /\S/.test(before)) || (TECHNICAL.test(after) && /[^\s"')\]]/.test(next));
}

/** The findings when they are all in one word: that whole word. */
const wordAround = (line, start, end) => (/^\w+$/.test(line.slice(start, end)) ? /\w*$/.exec(line.slice(0, start))[0] + /^\w*/.exec(line.slice(start))[0] : "");

/** Grammar and spelling of one line together. A misspelled word is not also asked to start with a capital. */
export function issuesOf(line, lints, previous = "") {
  const spelling = lints.filter((lint) => lint.kind === SPELLING);
  const meets = (one, others) => others.some((other) => one.start < other.end && one.end > other.start);
  const grammar = usefulIssues(line, lints.filter((lint) => lint.kind !== SPELLING), previous).filter((lint) => lint.kind !== "Capitalization" || !meets(lint, spelling));
  return [...grammar, ...spelling.filter((lint) => !meets(lint, grammar))].sort((one, other) => one.start - other.start);
}

/**
 * The findings to show for one line. `lints` are `{ start, end, kind, message, fixes }`, `previous` is the line before it.
 * A label such as "login flow" is not a sentence, and a sentence may run on from the line above: no capital asked for.
 */
export function usefulIssues(line, lints, previous = "") {
  const sentence = /[.!?](\s|$)/.test(line);
  const runsOn = Boolean(previous.trim()) && !/[.!?:;]["')\]]?\s*$/.test(previous);
  const taken = [];
  return lints.filter((lint) => {
    const word = line.slice(lint.start, lint.end);
    if (!word || !lint.fixes.length || lint.kind === "Spelling" || lint.kind === "Readability") return false;
    if (isCodeName(wordAround(line, lint.start, lint.end))) return false; // "createElement" is not "CreateElement"
    if (/canonical spelling/i.test(lint.message) && isKnownWord(word)) return false; // "js", "html": how people write them
    if (/start with a capital/i.test(lint.message) && staysSmall(wordAround(line, lint.start, lint.end))) return false; // "jsx looks like html."
    if (/title case/i.test(lint.message)) return false; // "jana" -> "Jana": names, a matter for the spelling check
    if (/start with a capital/i.test(lint.message) && (!sentence || (runsOn && !line.slice(0, lint.start).trim()))) return false;
    if (/^\s+$/.test(word) && (!line.slice(0, lint.start).trim() || word.length > 3)) return false; // text lined up with spaces
    if (/\w/.test(word) && insideTechnicalWord(line, lint.start, lint.end)) return false;
    if (taken.some((other) => lint.start < other.end && lint.end > other.start)) return false;
    taken.push(lint);
    return true;
  }).sort((one, other) => one.start - other.start);
}

/** Our own findings come first: the checker's are left out where the two meet, or it would say two things about one mistake. */
export const withExtra = (lints, extra) => [...extra, ...lints.filter((lint) => !extra.some((own) => lint.start <= own.end + 1 && lint.end >= own.start - 1))];

/** The lines to check: `{ text, start, previous }`. In Markdown source, code blocks, tables and front matter are left out. */
export function linesToCheck(text, markdown = false) {
  const lines = [];
  let start = 0, fence = "", previous = "";
  String(text).split("\n").forEach((line, index) => {
    const mark = markdown ? /^\s*(```|~~~|\$\$)/.exec(line)?.[1] || (index === 0 && line.trim() === "---" ? "---" : "") : "";
    const closes = fence && (mark === fence || (fence === "---" && line.trim() === "---"));
    if (!fence && !mark && /\p{L}/u.test(line) && !(markdown && /^\s*(\||<)/.test(line))) lines.push({ text: line, start, previous });
    if (closes) fence = ""; else if (!fence && mark && !(mark === "$$" && /\$\$.+\$\$/.test(line))) fence = mark;
    previous = line;
    start += line.length + 1;
  });
  return lines;
}

const PLAIN_WORDS = [
  [/form of the verb must agree/i, "The verb doesn’t match the subject."],
  [/^incorrect indefinite article/i, "“An” goes before a vowel sound, “a” before the rest."],
  [/^did you mean to repeat this word/i, "This word is there twice."],
  [/pronoun must be capitalized/i, "“I” is always a capital."],
  [/does not start with a capital/i, "A sentence starts with a capital."],
];
/** What the card says: short words for the common findings, the checker's own for the rest. */
export const explain = (message) => PLAIN_WORDS.find(([pattern]) => pattern.test(message))?.[1] || message.replace(/`([^`]*)`/g, "“$1”");

/** Ignored once, ignored everywhere: the same words with the same advice. */
export const issueKey = (issue) => `${issue.words.toLowerCase()}|${issue.message}`;
