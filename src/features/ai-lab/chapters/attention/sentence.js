// Sentences with "bank", and two hand-picked numbers for each word: how much it is about water, and about money.
import { attend, mix } from "../../math/attention.js";

export const SENTENCES = Object.freeze({ river: "the boat near the river bank", money: "the bank pays the loan money", both: "the river bank and the money bank" });
export const VECTORS = Object.freeze({ the: [0.2, 0.2], and: [0.3, 0.1], near: [0.7, 0.2], boat: [2.5, 0.3], river: [3, 0.6], bank: [1.6, 1.6], pays: [0.3, 2], loan: [0.2, 2.5], money: [0.6, 3] });
/** The keys for "Ask and match": by which question a word wants to be found. */
export const KEYS = Object.freeze({ the: [0, 0], and: [0, 0], near: [0.5, 0], boat: [1.5, 0], river: [2, 0], bank: [0.5, 0.5], pays: [0, 1.5], loan: [0, 1.5], money: [0, 2] });

export const wordsOf = (id) => SENTENCES[id].split(" ");
export const vectorsOf = (words) => words.map((word) => VECTORS[word]);
/** Shares from amounts: each is divided by the sum. Without any amount, "bank" only sees itself. */
export function sharesOf(words, amounts) {
  const own = words.map((_, index) => amounts[index] ?? 0), sum = own.reduce((all, value) => all + value, 0);
  return sum ? own.map((value) => value / sum) : words.map((_, index) => (index === words.indexOf("bank") ? 1 : 0));
}
export const mixed = (words, amounts) => mix(sharesOf(words, amounts), vectorsOf(words));
export const askWith = (words, query) => attend(query, words.map((word) => KEYS[word]), vectorsOf(words));
/** Every word asks with its own vector, and is found by its own vector. */
export const lookAround = (words, back) => words.map((word, at) => attend(VECTORS[word], vectorsOf(words), vectorsOf(words), back ? at : words.length));
