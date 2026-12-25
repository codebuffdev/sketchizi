// Three ways to turn a text into numbers.
import { SENTENCES, WORDS, idOf } from "../../math/corpus.js";
import { encode, learnJoins, nameOf } from "../../math/pieces.js";

export const LAB_JOINS = 60;
const SIGNS = ".,;:!?()-\"";
let learned = null;
/** The joins that were learned from the lab's own sentences; worked out at first use. */
export const labJoins = () => { learned ||= learnJoins(SENTENCES.join(" "), Array(LAB_JOINS).fill(0)).joins; return learned; };

/** `[{ id, text, known }]`. Characters and words get numbers from a fixed list; word pieces from the joins. */
export function cut(text, way) {
  if (way === "chars") return [...text].map((letter) => ({ id: letter.codePointAt(0), text: letter, known: true }));
  if (way === "words") return (text.match(/[\p{L}\p{M}\p{N}'’]+|[^\s\p{L}\p{M}\p{N}]/gu) || []).map((word) => { const id = SIGNS.includes(word) ? WORDS.length + SIGNS.indexOf(word) : idOf(word.toLowerCase()); return { id, text: word, known: id >= 0 }; });
  return encode(text, labJoins()).map((id) => ({ id, text: nameOf(id, labJoins()), known: true }));
}
