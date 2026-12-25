// The chapters of the AI Lab. A new one is a folder with a content.js and a Chapter.jsx, and one line here.
import neuralNetworks from "./neural-networks/content.js";

export const CHAPTERS = Object.freeze([neuralNetworks]);
export const chapterById = (id) => CHAPTERS.find((chapter) => chapter.id === id);
