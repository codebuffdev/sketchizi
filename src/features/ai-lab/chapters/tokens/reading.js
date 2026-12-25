// What the trained vectors say: which words lie together, and the sums with words.
import { KINDS, MAP_WORDS, WORDS, idOf, kindOf } from "../../math/corpus.js";
import { nearest, shifted } from "../../math/vectors.js";

export const PUZZLES = Object.freeze([["king", "man", "woman", "queen"], ["queen", "woman", "man", "king"], ["boy", "man", "woman", "girl"]]);
export const vectorOf = (vectors, word) => vectors[idOf(word)];
export const nearestWords = (vectors, to, without = []) => nearest(vectors, to, without.map(idOf)).map(({ index, value }) => ({ word: WORDS[index], value }));

/** The words on the map whose nearest other word on the map is of their own kind. */
export function atHome(vectors) {
  const rows = MAP_WORDS.map((word) => vectorOf(vectors, word));
  return MAP_WORDS.filter((word, index) => KINDS[kindOf(word)].includes(MAP_WORDS[nearest(rows, rows[index], [index])[0].index]));
}
/** a − b + c, and the words closest to it. The three words themselves do not count, as everywhere where this puzzle is played. */
export const wordSum = (vectors, a, b, c) => nearestWords(vectors, shifted(vectorOf(vectors, a), vectorOf(vectors, b), vectorOf(vectors, c)), [a, b, c]);
export const solvedPuzzles = (vectors) => PUZZLES.filter(([a, b, c, right]) => wordSum(vectors, a, b, c)[0].word === right).length;
