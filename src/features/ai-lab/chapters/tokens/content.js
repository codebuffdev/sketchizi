// Chapter 2 without its screens: settings, questions, challenges and the tour. Plain data, so tests can check every claim.
import { MAP_WORDS, WORDS } from "../../math/corpus.js";
import { learnJoins } from "../../math/pieces.js";
import { PUZZLES, atHome, solvedPuzzles } from "./reading.js";
import { TASKS } from "./tasks.js";

export const RATES = Object.freeze([0.1, 0.3, 1, 3]);
export const MAX_TEXT = 2000;
export const WAYS = Object.freeze({ chars: "Letters", words: "Words", pieces: "Pieces" });
export const PIECES_TEXT = "She sells sea shells by the sea shore. The shells she sells are sea shells for sure.";
export const PICKS_SHOWN = 10;
const word = (start) => ({ options: WORDS, start });

const settings = {
  cut: { text: { text: MAX_TEXT, start: "The zebra sleeps near the river." }, way: { options: Object.keys(WAYS), start: "chars" } },
  pieces: { text: { text: MAX_TEXT, start: PIECES_TEXT }, picks: { min: 0, max: PICKS_SHOWN - 1, whole: true, most: 60, start: [] } },
  vector: { word: word("cat"), other: word("dog") },
  words: { size: { min: 2, max: 8, whole: true, start: 8 }, seed: { min: 1, max: 9999, whole: true, start: 1 } },
  training: { rate: { options: RATES, start: 1 }, speed: { options: ["slow", "normal", "fast"], start: "normal" } },
  near: { word: word("cat"), a: word("king"), b: word("man"), c: word("woman") },
};

export const tokensOf = (chunks) => chunks.reduce((sum, ids) => sum + ids.length, 0);
const count = (list, one) => `${list} ${one}${list === 1 ? "" : "s"}`;
const sections = [
  { id: "cut", title: "Cut the text", summary: ({ cut: { way, text } }) => `${WAYS[way]}, ${count([...text].length, "character")}` },
  { id: "pieces", title: "Learn the pieces", summary: ({ pieces: { picks } }) => count(picks.length, "join") },
  { id: "vector", title: "Number to vector", summary: ({ vector: { word: one, other } }) => `${one} and ${other}` },
  { id: "meaning", title: "How meaning appears", summary: ({ words: { size, seed }, training: { rate } }) => `${size} numbers per word, seed ${seed}, learning rate ${rate}` },
  { id: "near", title: "Near and far", summary: ({ near: { word: one, a, b, c } }) => `next to ${one}; ${a} − ${b} + ${c}` },
];

const trained = { words: { size: 8, seed: 1 }, training: { rate: 1, speed: "fast" } };
/** `show` sets the lab up so that the answer can be seen; `play` starts the training. */
const questions = [
  { id: "unknown", section: "cut", ask: "The lab knows 46 words, and zebra is not one of them. Cut into whole words, what does the network get for it?", options: ["The word zebra", "Only “unknown”", "The nearest animal"], correct: 1, why: "A list of whole words has no number for a new word. The network cannot tell zebra from any other unknown word. Names, typing mistakes and new words are all lost.", show: { cut: { way: "words", text: "The zebra sleeps near the river." } } },
  { id: "letters", section: "cut", ask: "Cut into single letters, no word is unknown. What is the price?", options: ["Many more tokens", "The text can no longer be put together", "Some letters get no number"], correct: 0, why: "Six words become 32 tokens here. A language model works through every token, so a long row costs time, and one letter alone says very little.", show: { cut: { way: "chars", text: "The zebra sleeps near the river." } } },
  { id: "first-pair", section: "pieces", ask: "Which two neighbours are joined first?", options: ["The first two in the text", "The two that stand together most often", "The two longest ones"], correct: 1, why: "The rule is only counting. A space and an s stand together 11 times here, so one join saves 11 tokens at once.", show: { pieces: { text: PIECES_TEXT, picks: [0] } } },
  { id: "back", section: "pieces", ask: "After 20 joins, can the exact text still be put together again?", options: ["Yes, every letter and space", "Only roughly", "No, the joins lose letters"], correct: 0, why: "A joined token is only a short name for its parts. Take the parts apart again and you have the same letters.", show: { pieces: { text: PIECES_TEXT, picks: Array(20).fill(0) } } },
  { id: "one-hot", section: "vector", ask: "Each word is a row of zeros with a single 1 at its own place. How alike are cat and dog then?", options: ["Quite alike, both are animals", "Exactly as unlike as any two words", "It depends on the alphabet"], correct: 1, why: "The two 1s are never at the same place, so the similarity of any two words is 0. Such rows only say which word it is, not what it is like.", show: { vector: { word: "cat", other: "dog" } } },
  { id: "look-up", section: "vector", ask: "You multiply that row by the table of embeddings. What comes out?", options: ["The average of all rows", "Exactly one row of the table", "One single number"], correct: 1, why: "Everything is multiplied by 0 except the row of the word itself. So looking up a row is the same as a layer of neurons without an activation; that is why it can be trained like one.", show: { vector: { word: "cat" } } },
  { id: "no-hint", section: "meaning", ask: "Nobody tells the lab which words are animals. Will cat and dog still end up close together?", options: ["No, it cannot know", "Yes, they have the same neighbours", "Only if they are spelled alike"], correct: 1, why: "Both eat, sleep and run in the sentences. To guess those neighbours well, both words need similar numbers. The kinds are only used here to colour the picture.", show: trained, play: true },
  { id: "zero-loss", section: "meaning", ask: "It trains for as long as you like. Can the loss reach 0?", options: ["Yes, with enough steps", "No, never", "Yes, with more numbers per word"], correct: 1, why: "After “the” there can be a cat, a king or a river. Nobody can guess that with certainty. The dashed line is the best that is possible here.", show: trained, play: true },
  { id: "king", section: "near", ask: "Take the numbers of king, subtract those of man, add those of woman. Which word is closest after training?", options: ["boy", "queen", "river"], correct: 1, why: "What king has and man has not (rich, rules) stays; the step from man to woman (his, her) is added. The sum lands near queen. It works because these made-up sentences are very regular; in real text it often works, but not always.", show: { ...trained, near: { a: "king", b: "man", c: "woman" } }, play: true },
  { id: "bank", section: "near", ask: "In the sentences you sleep near the bank of the river and take money from the bank. Where does bank end up?", options: ["In one place, somewhat like both", "In two places, one for each meaning", "Far away from both"], correct: 0, why: "A word has one row in the table, so both meanings are mixed in the same numbers. To know which bank is meant you must look at the other words in the sentence. That is what attention does, the next chapter.", show: { ...trained, near: { word: "bank" } }, play: true },
];

export const SHORT_TOKENS = 41, SHORT_JOINS = 8, PUZZLE_SIZE = 6;
const ready = (run) => Boolean(run) && !run.broken && run.step > 0;
/** `check` gets the settings and the newest picture of the training run (or null), and answers `{ done, score }`. */
const challenges = [
  {
    id: "short", section: "pieces", unit: "joins", title: "Short and cheap", say: `Bring the sentence about the sea shells down to ${SHORT_TOKENS} tokens or fewer, with at most ${SHORT_JOINS} joins. Two bad joins are already there.`,
    setup: { pieces: { text: PIECES_TEXT, picks: [9, 9] } },
    check: ({ settings: { pieces } }) => { if (pieces.text !== PIECES_TEXT || pieces.picks.length > SHORT_JOINS) return { done: false, score: null }; const { chunks, joins } = learnJoins(pieces.text, pieces.picks); return { done: tokensOf(chunks) <= SHORT_TOKENS, score: joins.length }; },
  },
  {
    id: "home", section: "meaning", also: ["near"], unit: "numbers per word", title: "Everyone at home", say: `Train until all ${MAP_WORDS.length} words on the map have a word of their own kind as nearest neighbour. How few numbers per word do you need?`,
    setup: { words: { size: 8, seed: 1 }, training: { rate: 0.1 } },
    check: ({ settings: { words }, run }) => ({ done: ready(run) && atHome(run.vectors).length === MAP_WORDS.length, score: words.size }),
  },
  {
    id: "puzzles", section: "near", also: ["meaning"], unit: "numbers per word", title: "The king puzzle", say: `Get all ${PUZZLES.length} word sums right at the same time, with at most ${PUZZLE_SIZE} numbers per word.`,
    setup: { words: { size: 3, seed: 1 }, training: { rate: 1 } },
    check: ({ settings: { words }, run }) => ({ done: ready(run) && words.size <= PUZZLE_SIZE && solvedPuzzles(run.vectors) === PUZZLES.length, score: words.size }),
  },
];

const tour = [
  { title: "From text to meaning", text: "A network only takes numbers. This chapter shows how a text becomes numbers, and how those numbers begin to mean something.", section: "cut", part: "" },
  { title: "Cut the text", text: "Type your own sentence and cut it in three ways. Each part is called a token, and each token has a number.", section: "cut", part: "stage" },
  { title: "Learn the pieces", text: "Count which neighbours stand together most often, join them, and repeat. Many language models cut their text this way.", section: "pieces", part: "stage" },
  { title: "A row for each token", text: "The number of a token only says which row to take from a table. That row, the embedding, is what the network works with.", section: "vector", part: "stage" },
  { title: "How meaning appears", text: "Press Play. The lab learns to guess the words next to each word, and words that are used alike move together.", section: "meaning", part: "stage" },
  { title: "Near and far", text: "Now you can compare words and calculate with them. Some of the sums come out surprisingly well.", section: "near", part: "stage" },
  { title: "Now you", text: "Say first, then look. There are three challenges here too, and in “Write it yourself” you build the parts in code. The menu at the start of the bar changes the chapter.", section: "cut", part: "side" },
];

const runs = { engine: "words", sections: ["vector", "meaning", "near"], settings: ({ words, training }) => ({ ...words, rate: training.rate }), perTick: { slow: 1, normal: 10, fast: 60 } };

export default Object.freeze({ id: "tokens", title: "Tokens and meaning", about: "How text becomes numbers", runs, settings, sections, questions, challenges, tour, tasks: TASKS, load: () => import("./Chapter.jsx") });
