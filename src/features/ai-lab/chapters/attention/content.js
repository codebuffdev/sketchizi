// Chapter 3 without its screens: settings, questions, challenges and the tour. Plain data, so tests can check every claim.
import { CARDS, TASKS as ASKS, TESTS } from "../../math/attentionTraining.js";
import { SENTENCES, askWith, wordsOf } from "./sentence.js";
import { TASKS } from "./tasks.js";

export const RATES = Object.freeze([0.1, 0.3, 1, 3]);
export const ASK_NAMES = Object.freeze({ name: "By name", place: "By place", both: "Both" });
export const SENTENCE_NAMES = Object.freeze({ river: "River", money: "Money", both: "Two banks" });
const choice = (options, start) => ({ options, start }), yes = [true, false], ones = Array(7).fill(1);

const settings = {
  text: { sentence: choice(Object.keys(SENTENCES), "river") },
  look: { amounts: { min: 0, max: 10, most: 7, start: ones } },
  ask: { water: { min: -4, max: 4, start: 0 }, money: { min: -4, max: 4, start: 0 } },
  map: { back: choice(yes, false), reversed: choice(yes, false), word: { min: 0, max: 6, whole: true, start: 5 } },
  model: { task: choice(ASKS, "name"), places: choice(yes, true), heads: { min: 1, max: 3, whole: true, start: 1 }, size: { min: 2, max: 8, whole: true, start: 4 }, seed: { min: 1, max: 9999, whole: true, start: 1 } },
  training: { rate: choice(RATES, 1), speed: choice(["slow", "normal", "fast"], "normal") },
  row: { number: { min: 1, max: TESTS, whole: true, start: 69 } }, // 69: asks for Ben and for the third card,
};

const model = ({ model: { task, places, heads, size } }) => `asks ${ASK_NAMES[task].toLowerCase()}, places ${places ? "on" : "off"}, ${heads} ${heads === 1 ? "head" : "heads"} with ${size} numbers`;
const sections = [
  { id: "look", title: "Mix by hand", summary: ({ text: { sentence } }) => SENTENCES[sentence] },
  { id: "ask", title: "Ask and match", summary: ({ ask }) => `query ${ask.water}, ${ask.money}` },
  { id: "map", title: "Every word at once", summary: ({ map }) => `${map.back ? "only looking back" : "looking everywhere"}${map.reversed ? ", reversed" : ""}` },
  { id: "learn", title: "Where to look", summary: model },
  { id: "heads", title: "More heads", summary: model },
];

const base = { task: "name", places: true, heads: 1, size: 4, seed: 1 }, fast = { rate: 1, speed: "normal" };
/** `show` sets the lab up so that the answer can be seen; `play` starts the training. */
const questions = [
  { id: "halfway", section: "look", ask: "Bank takes half of its new numbers from river and half from itself. Where does the new bank land?", options: ["Halfway between bank and river", "Exactly on river", "Further out than river"], correct: 0, why: "The new numbers are a mix: 0.5 times river plus 0.5 times bank. That is the point in the middle. Now bank is more about water, because of its neighbour.", show: { text: { sentence: "river" }, look: { amounts: [0, 0, 0, 0, 1, 1, 0] } } },
  { id: "shares", section: "look", ask: "You give one word more attention. What happens to the shares of the others?", options: ["They stay the same", "They get smaller", "They grow too"], correct: 1, why: "All shares together are always 100%. More for one word means less for the rest, so attention is a choice.", show: { text: { sentence: "river" }, look: { amounts: [1, 1, 1, 1, 10, 1, 1] } } },
  { id: "point", section: "ask", ask: "The query of bank points in the same direction as the key of river. Which word gets the largest share?", options: ["river", "bank itself", "All get the same"], correct: 0, why: "The score is the query times the key. It is largest when both point the same way and the key is long, and a larger score becomes a larger share.", show: { text: { sentence: "river" }, ask: { water: 1.5, money: 0 } } },
  { id: "longer", section: "ask", ask: "Now the same query, but twice as long. What do the shares do?", options: ["Nothing, the direction is the same", "The largest share grows", "They become more equal"], correct: 1, why: "All scores double, and so do the distances between them. Softmax turns larger distances into a clearer winner. That is also why the scores are divided by the root of the length: with many numbers they would otherwise be too large.", show: { text: { sentence: "river" }, ask: { water: 3, money: 0 } } },
  { id: "order", section: "map", ask: "You put the sentence in reverse order. Does bank get other new numbers?", options: ["Yes, its neighbours have changed", "No, exactly the same", "Only the first word changes"], correct: 1, why: "Attention adds up the values, and a sum does not care about order. So attention alone cannot tell “dog bites man” from “man bites dog”. The next section adds the places.", show: { map: { reversed: true, back: false } } },
  { id: "back", section: "map", ask: "Each word may only look at itself and the words before it. What can the first word see?", options: ["The whole sentence", "Only itself", "Nothing"], correct: 1, why: "A model that writes text guesses the next word. If it could look ahead in training, it would simply copy the answer. So later words get the score −∞, which is the share 0.", show: { map: { reversed: false, back: true, word: 0 } } },
  { id: "found", section: "learn", ask: `${CARDS} cards, and the question “What does Ben have?” Only the right thing is told, never the right card. Will it learn where to look?`, options: ["No, somebody must show the card", "Yes, by itself", "Only when Ben is on the first card"], correct: 1, why: "Looking at the right card is the only way to guess well. The slopes run back through the shares into the queries and keys, just as in Chapter 1, until the query for Ben fits the key of Ben.", show: { model: base, training: fast }, play: true },
  { id: "no-places", section: "learn", ask: "The question is “What is on the third card?”, but the cards do not say where they lie. How well can it get?", options: ["All right, with enough steps", "About 1 in 5, a blind guess", "About half"], correct: 1, why: "Without places the third card looks like any other, as in the reversed sentence. Switch the places on: then each key also holds its place, and the task becomes easy.", show: { model: { ...base, task: "place", places: false }, training: fast }, play: true },
  { id: "one-head", section: "heads", ask: "Two questions at once, one by name and one by place, but only one head to look with. How well can it get?", options: ["All right, with enough steps", "About 6 in 10", "No better than a blind guess"], correct: 1, why: "One head has one set of shares, so it looks at both cards at the same time and mixes both things. It knows which two things are meant, but not which answers which question.", show: { model: { ...base, task: "both" }, training: fast }, play: true },
  { id: "divide", section: "heads", ask: "With two heads nobody says which head does what. What happens?", options: ["Both look at the same card", "Each takes one of the questions", "They take turns"], correct: 1, why: "Dividing the work gives the smallest loss, so training finds it. Which head takes which question depends on the seed. In large models heads specialise too, but often less neatly.", show: { model: { ...base, task: "both", heads: 2 }, training: fast }, play: true },
];

export const FAIR_SHARE = 0.4, GOOD = 0.95, MOST_NUMBERS = 6;
const good = (run) => Boolean(run) && !run.broken && run.step > 0 && run.now.right >= GOOD;
/** `check` gets the settings and the newest picture of the training run (or null), and answers `{ done, score }`. */
const challenges = [
  {
    id: "fair", section: "ask", unit: "", title: "Both meanings", say: `In “${SENTENCES.both}”, find a query that gives river and money at least ${FAIR_SHARE * 100}% each.`,
    setup: { text: { sentence: "both" }, ask: { water: 0, money: 0 } },
    check: ({ settings: { text, ask } }) => { if (text.sentence !== "both") return { done: false, score: null }; const words = wordsOf("both"), { shares } = askWith(words, [ask.water, ask.money]); return { done: ["river", "money"].every((word) => shares[words.indexOf(word)] >= FAIR_SHARE), score: null }; },
  },
  {
    id: "third", section: "learn", also: ["heads"], unit: "numbers per head", title: "The third card", say: `Get at least ${GOOD * 100}% right when it asks by place. How few numbers per head do you need?`,
    setup: { model: { task: "place", places: false, heads: 1, size: 8, seed: 1 }, training: { rate: 1 } },
    check: ({ settings: { model: { task, size } }, run }) => ({ done: task === "place" && good(run), score: size }),
  },
  {
    id: "two", section: "heads", also: ["learn"], unit: "numbers in all heads", title: "Two questions, few numbers", say: `Get at least ${GOOD * 100}% right with both questions at once. All heads together may have at most ${MOST_NUMBERS} numbers (heads × numbers per head).`,
    setup: { model: { task: "both", places: true, heads: 1, size: 6, seed: 1 }, training: { rate: 1 } },
    check: ({ settings: { model: { task, heads, size } }, run }) => ({ done: task === "both" && heads * size <= MOST_NUMBERS && good(run), score: heads * size }),
  },
];

const tour = [
  { title: "Looking at the other words", text: "In Chapter 2, “bank” had one row of numbers for two meanings. Attention solves that: a word takes in something from the words around it.", section: "look", part: "" },
  { title: "Mix by hand", text: "First you decide yourself how much bank takes from each word, and watch where it goes.", section: "look", part: "stage" },
  { title: "Ask and match", text: "Then the shares come from a sum: a word asks a question, and every word shows by which question it can be found.", section: "ask", part: "stage" },
  { title: "Every word at once", text: "All words do this at the same time. The table shows who looks at whom.", section: "map", part: "stage" },
  { title: "Where to look", text: "Press Play. The lab learns by itself which card to look at, only from right and wrong answers.", section: "learn", part: "stage" },
  { title: "More heads", text: "One head can follow one question. For two questions at once you need two.", section: "heads", part: "stage" },
  { title: "Now you", text: "Say first, then look. There are three challenges, and in “Write it yourself” you build attention in code.", section: "look", part: "side" },
];

const runs = { engine: "attention", sections: ["learn", "heads"], settings: ({ model: chosen, training }) => ({ ...chosen, rate: training.rate }), perTick: { slow: 1, normal: 5, fast: 20 } };

export default Object.freeze({ id: "attention", title: "Attention", about: "How words look at each other", runs, settings, sections, questions, challenges, tour, tasks: TASKS, load: () => import("./Chapter.jsx") });
