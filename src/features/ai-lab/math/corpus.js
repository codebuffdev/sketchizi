// The sentences that the small word model learns from. They are made up, from a few patterns, and always the same.
import { makeRandom } from "./random.js";

/** The words on the map, by kind. The training never sees these kinds; they only colour the picture and count the result. */
export const KINDS = Object.freeze({
  animal: ["cat", "dog", "horse", "cow"],
  food: ["bread", "apple", "rice", "soup"],
  place: ["city", "village", "river", "forest"],
  person: ["king", "queen", "man", "woman", "boy", "girl"],
});
export const KIND_NAMES = Object.freeze({ animal: "animals", food: "food", place: "places", person: "people" });
export const MAP_WORDS = Object.freeze(Object.values(KINDS).flat());
export const kindOf = (word) => Object.keys(KINDS).find((kind) => KINDS[kind].includes(word)) || null;

const HIS = { king: "his", man: "his", boy: "his", queen: "her", woman: "her", girl: "her" };
const LOOKS = { king: ["rich", "rules"], queen: ["rich", "rules"], man: ["tall", "works"], woman: ["tall", "works"], boy: ["small", "plays"], girl: ["small", "plays"] };
function write() {
  const random = makeRandom(38), one = (list) => list[random.pick(list.length)], { animal, food, place, person } = KINDS, out = [];
  for (let index = 0; index < 360; index += 1) {
    const who = one(person), [look, act] = LOOKS[who];
    out.push([
      () => `the ${one(animal)} ${one(["eats", "sleeps", "runs"])} near the ${one(place)}`,
      () => `the ${who} eats the ${one(food)}`,
      () => `the ${who} walks to the ${one(place)}`,
      () => `the ${one(animal)} is hungry and wants ${one(food)}`,
      () => `the ${look} ${who} ${act} with a friend`,
      () => `the ${who} calls ${HIS[who]} friend`,
      () => (index % 2 ? `the ${one(animal)} sleeps near the bank of the river` : `the ${who} takes money from the bank`),
    ][index % 7]());
  }
  return out;
}
export const SENTENCES = Object.freeze(write());
export const WORDS = Object.freeze([...new Set(SENTENCES.join(" ").split(" "))].sort());
export const idOf = (word) => WORDS.indexOf(word);
