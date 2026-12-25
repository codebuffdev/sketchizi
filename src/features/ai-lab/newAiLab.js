// The little of the AI Lab that the rest of the app needs, so that everything else loads with the first such tab.

/** What a new AI Lab tab starts with. Settings, answers, notes and code are added to `chapters` once there are any. */
export const createAiLab = ({ title = "AI Lab" } = {}) => ({ schemaVersion: 1, title, chapter: "neural-networks", section: "", depth: "plain", chapters: {} });

const listOf = (value) => (Array.isArray(value) ? value : []);
const chaptersOf = (lab) => (lab?.chapters && typeof lab.chapters === "object" ? Object.values(lab.chapters).filter((chapter) => chapter && typeof chapter === "object") : []);
const count = (number, one) => `${number} ${one}${number === 1 ? "" : "s"}`;

/** Whether someone did something in it. */
export const hasAiLabContent = (lab) => chaptersOf(lab).some((chapter) => listOf(chapter.answers).length || listOf(chapter.challenges).length || listOf(chapter.code).length || chapter.notes || Object.keys(chapter.settings || {}).length);

/** "3 answers, 1 challenge, notes". */
export function sizeOfAiLab(lab) {
  const chapters = chaptersOf(lab), total = (part) => chapters.reduce((sum, chapter) => sum + listOf(chapter[part]).length, 0), solved = chapters.reduce((sum, chapter) => sum + listOf(chapter.challenges).filter((item) => item?.done).length, 0);
  return [total("answers") && count(total("answers"), "answer"), solved && count(solved, "challenge"), total("code") && "code", chapters.some((chapter) => chapter.notes) && "notes"].filter(Boolean).join(", ") || "Settings";
}

let describer = null;
export const setAiLabDescriber = (describe) => { describer = describe; };
/** A lab in words, for AI Ask and Notion: `[{ title, text }]`. Empty until an AI Lab tab was opened. */
export const describeAiLab = (lab) => (lab && describer ? describer(lab) : []);
