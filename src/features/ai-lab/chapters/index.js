// The chapters of the AI Lab. A new one is a folder with a content.js and a Chapter.jsx, one line here, and its version in newAiLab.js.
import attention from "./attention/content.js";
import neuralNetworks from "./neural-networks/content.js";
import tokens from "./tokens/content.js";

export const CHAPTERS = Object.freeze([neuralNetworks, tokens, attention]);
export const chapterById = (id) => CHAPTERS.find((chapter) => chapter.id === id);
