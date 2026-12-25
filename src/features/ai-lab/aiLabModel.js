// The content of an AI Lab tab. What is read here may come from a shared or damaged file, so nothing in it is trusted:
// only known fields are taken, every number is brought into its range and every text has a limit.
import { CHAPTERS, chapterById } from "./chapters/index.js";
import { createAiLab, versionFor } from "./newAiLab.js";

export const SCHEMA_VERSION = 3; // a new number for each chapter that older versions would throw away
export const DEPTHS = Object.freeze(["plain", "numbers", "code"]);
export const MAX_NOTES = 50000;
export const MAX_CODE = 5000;

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value, most) => (typeof value === "string" ? value.slice(0, most) : "");
const readNumber = ({ min, max, whole }, value, other) => { if (typeof value !== "number" || !Number.isFinite(value)) return other; const near = Math.min(max, Math.max(min, value)); return whole ? Math.round(near) : near; };

/** Half a letter (from a cut in the middle of an emoji) would not survive being saved. */
const whole = (value) => value.replace(/\p{Surrogate}/gu, "");
/** One setting by its rule: a number in a range, one of some options, a list of numbers, or a text. */
function readField(rule, value) {
  if (rule.options) return rule.options.includes(value) ? value : rule.start;
  if (rule.text) return typeof value === "string" ? whole(value.slice(0, rule.text)) : rule.start;
  if (rule.most) return Array.isArray(value) && (value.length || !rule.start.length) ? value.slice(0, rule.most).map((item) => readNumber(rule, item, rule.start[0] ?? rule.min)) : rule.start;
  return readNumber(rule, value, rule.start);
}
export const readSettings = (rules, stored) => Object.fromEntries(Object.entries(rules).map(([key, rule]) => [key, readField(rule, isObject(stored) && Object.hasOwn(stored, key) ? stored[key] : undefined)]));

/** Items with a known id, once each. */
function readItems(list, known, read) {
  const out = new Map();
  for (const item of Array.isArray(list) ? list.slice(0, 500) : []) if (isObject(item) && known.has(item.id) && !out.has(item.id)) { const clean = read(item, known.get(item.id)); if (clean) out.set(item.id, { id: item.id, ...clean }); }
  return [...out.values()];
}
const byId = (list) => new Map(list.map((item) => [item.id, item]));

function readChapter(chapter, stored) {
  const settings = {};
  for (const [group, rules] of Object.entries(chapter.settings)) if (isObject(stored.settings) && isObject(stored.settings[group])) settings[group] = readSettings(rules, stored.settings[group]);
  return {
    settings,
    // Whether an answer is right is worked out again, not read.
    answers: readItems(stored.answers, byId(chapter.questions), (item, question) => (Number.isInteger(item.choice) && item.choice >= 0 && item.choice < question.options.length ? { choice: item.choice, correct: item.choice === question.correct, retried: item.retried === true } : null)),
    challenges: readItems(stored.challenges, byId(chapter.challenges), (item) => ({ done: item.done === true, best: typeof item.best === "number" && Number.isFinite(item.best) ? item.best : null })),
    notes: text(stored.notes, MAX_NOTES),
    code: readItems(stored.code, byId(chapter.tasks), (item) => (typeof item.text === "string" ? { text: text(item.text, MAX_CODE) } : null)),
  };
}

/** A lab that is safe to show, whatever was stored. */
export function readAiLab(stored) {
  const lab = createAiLab();
  if (!isObject(stored)) return lab;
  const chapter = chapterById(stored.chapter) || CHAPTERS[0], chapters = {};
  for (const item of CHAPTERS) if (isObject(stored.chapters) && Object.hasOwn(stored.chapters, item.id) && isObject(stored.chapters[item.id])) chapters[item.id] = readChapter(item, stored.chapters[item.id]);
  return {
    ...lab,
    schemaVersion: versionFor(chapters),
    title: text(stored.title, 200) || lab.title,
    chapter: chapter.id,
    section: chapter.sections.some((section) => section.id === stored.section) || stored.section === "write" ? stored.section : chapter.sections[0].id,
    depth: DEPTHS.includes(stored.depth) ? stored.depth : "plain",
    chapters,
  };
}
/** Made by a later version of Sketchizi: this one would lose what it does not know, so it only says so. */
export const isNewer = (stored) => isObject(stored) && typeof stored.schemaVersion === "number" && stored.schemaVersion > SCHEMA_VERSION;

const EMPTY = Object.freeze({ settings: {}, answers: [], challenges: [], notes: "", code: [] });
export const workOf = (lab, chapterId = lab.chapter) => lab.chapters[chapterId] || EMPTY;
export function patchWork(lab, patch) {
  const chapters = { ...lab.chapters, [lab.chapter]: { ...workOf(lab), ...patch } };
  return { ...lab, schemaVersion: versionFor(chapters), chapters };
}
export const openChapter = (lab, id, section) => { const chapter = chapterById(id); return chapter ? { ...lab, chapter: id, section: section === "write" || chapter.sections.some((item) => item.id === section) ? section : chapter.sections[0].id } : lab; };
const withItem = (list, item) => (list.some(({ id }) => id === item.id) ? list.map((old) => (old.id === item.id ? { ...old, ...item } : old)) : [...list, item]);

/** All groups of settings, the untouched ones with their starting values. */
export const settingsOf = (lab) => Object.fromEntries(Object.entries(chapterById(lab.chapter).settings).map(([group, rules]) => [group, readSettings(rules, workOf(lab).settings[group])]));
export function changeSettings(lab, changes) {
  const rules = chapterById(lab.chapter).settings, now = settingsOf(lab), settings = { ...workOf(lab).settings };
  for (const [group, patch] of Object.entries(changes)) if (rules[group]) settings[group] = readSettings(rules[group], { ...now[group], ...patch });
  return patchWork(lab, { settings });
}
export function answer(lab, questionId, choice) {
  const question = chapterById(lab.chapter).questions.find(({ id }) => id === questionId), before = workOf(lab).answers.find(({ id }) => id === questionId);
  if (!question?.options[choice]) return lab;
  return patchWork(lab, { answers: withItem(workOf(lab).answers, { id: questionId, choice, correct: choice === question.correct, retried: Boolean(before) }) });
}
/** A solved challenge stays solved; `best` keeps the lowest score. */
export function solve(lab, challengeId, score = null) {
  const before = workOf(lab).challenges.find(({ id }) => id === challengeId), best = before?.best === null || before?.best === undefined ? score : score === null ? before.best : Math.min(before.best, score);
  if (before?.done && before.best === best) return lab;
  return patchWork(lab, { challenges: withItem(workOf(lab).challenges, { id: challengeId, done: true, best }) });
}
export const setNotes = (lab, notes) => patchWork(lab, { notes: text(notes, MAX_NOTES) });
export const setCode = (lab, id, code) => patchWork(lab, { code: withItem(workOf(lab).code, { id, text: text(code, MAX_CODE) }) });
export const clearCode = (lab, id) => patchWork(lab, { code: workOf(lab).code.filter((item) => item.id !== id) });

/** For AI Ask and Notion. */
export function aiLabInWords(stored) {
  const lab = readAiLab(stored), out = [];
  for (const chapter of CHAPTERS) {
    const work = lab.chapters[chapter.id];
    if (!work) continue;
    const settings = settingsOf({ ...lab, chapter: chapter.id });
    out.push({ title: chapter.title, text: chapter.sections.map((section) => `${section.title}: ${section.summary(settings)}`).join("\n") });
    if (work.answers.length) out.push({ title: "Predictions", text: work.answers.map((item) => { const question = chapter.questions.find(({ id }) => id === item.id); return `${question.ask} My answer: ${question.options[item.choice]} (${item.correct ? "right" : "wrong"})`; }).join("\n") });
    const solved = work.challenges.filter((item) => item.done);
    if (solved.length) out.push({ title: "Challenges solved", text: solved.map((item) => { const challenge = chapter.challenges.find(({ id }) => id === item.id); return `${challenge.title}${item.best === null ? "" : ` (${item.best} ${challenge.unit})`}`; }).join("\n") });
    if (work.notes.trim()) out.push({ title: "My notes", text: work.notes.trim() });
    for (const item of work.code) out.push({ title: `My code: ${item.id}`, text: item.text });
  }
  return out;
}
