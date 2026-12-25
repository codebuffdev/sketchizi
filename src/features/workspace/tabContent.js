// Tabs whose content is not a drawing: a Markdown page, a Thinking board, a Network and an AI Lab keep it on the tab itself. The
// drawing behind them is empty, so whatever saves, closes or compares a tab has to look here too.
import { STARTER_MARKDOWN } from "../markdown/markdownDocModel.js";
import { hasAiLabContent, sizeOfAiLab } from "../ai-lab/newAiLab.js";
import { isAiLabTab, isMarkdownTab, isNetworkTab, isThinkingTab } from "./cloudTabMode.js";

const BOARD_PARTS = ["cards", "edges", "clusters", "scratchpad", "mindMaps"];
const sizeOf = (list) => (Array.isArray(list) ? list.length : 0);

export const isContentTab = (tab) => isMarkdownTab(tab) || isThinkingTab(tab) || isNetworkTab(tab) || isAiLabTab(tab);

/** Whether someone put something in it: starter text or an empty board does not count. */
export function hasOwnContent(tab) {
  if (isMarkdownTab(tab)) { const text = String(tab?.markdownDoc?.text ?? "").trim(); return Boolean(text) && text !== STARTER_MARKDOWN.trim(); }
  if (isThinkingTab(tab)) return BOARD_PARTS.some((part) => sizeOf(tab?.thinkingBoard?.[part]) > 0);
  if (isNetworkTab(tab)) return sizeOf(tab?.networkLab?.devices) > 0;
  if (isAiLabTab(tab)) return Boolean(hasAiLabContent(tab?.aiLab));
  return false;
}

/** Text that changes with the content; "" for a drawing. */
export function contentOf(tab) {
  if (isMarkdownTab(tab)) return String(tab?.markdownDoc?.text ?? "");
  if (isThinkingTab(tab)) return JSON.stringify(tab?.thinkingBoard ?? null);
  if (isNetworkTab(tab)) return JSON.stringify(tab?.networkLab ?? null);
  if (isAiLabTab(tab)) return JSON.stringify(tab?.aiLab ?? null);
  return "";
}

/** "9 machines", "12 cards", "340 words"; "" for a drawing. */
export function describeContent(tab) {
  const count = (number, one) => `${number} ${one}${number === 1 ? "" : "s"}`;
  if (isMarkdownTab(tab)) return count(String(tab?.markdownDoc?.text ?? "").split(/\s+/).filter(Boolean).length, "word");
  if (isThinkingTab(tab)) return count(sizeOf(tab?.thinkingBoard?.cards), "card");
  if (isNetworkTab(tab)) return count(sizeOf(tab?.networkLab?.devices), "machine");
  if (isAiLabTab(tab)) return sizeOfAiLab(tab?.aiLab);
  return "";
}
