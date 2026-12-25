// Chapter 1 without its screens: settings, questions, challenges and the tour. Plain data, so tests can check every claim.
import { DATA_KINDS } from "../../math/data.js";
import { countNumbers } from "../../math/network.js";
import { NEURON_DOTS, rightOf } from "./neuron.js";
import { TASKS } from "./tasks.js";
import { show } from "../../words.js";

export const RATES = Object.freeze([0.001, 0.003, 0.01, 0.03, 0.1, 0.3, 1, 3, 10]);
export const DATA_NAMES = Object.freeze({ groups: "Groups", circle: "Circle", xor: "XOR", spiral: "Spiral" });
export const ACTIVATION_NAMES = Object.freeze({ none: "None", relu: "ReLU", tanh: "tanh" });
const seed = { min: 1, max: 9999, whole: true, start: 1 }, spot = { min: -1, max: 1 }, activation = { options: ["none", "relu", "tanh"] };

const settings = {
  neuron: { w1: { min: -3, max: 3, start: 1 }, w2: { min: -3, max: 3, start: -1 }, b: { min: -3, max: 3, start: 0.5 }, x1: { ...spot, start: 0.4 }, x2: { ...spot, start: 0.6 } },
  activation: { kind: { ...activation, start: "none" }, seed },
  network: { data: { options: DATA_KINDS, start: "circle" }, count: { min: 40, max: 200, whole: true, start: 200 }, noise: { min: 0, max: 0.3, start: 0.03 }, hidden: { min: 1, max: 8, whole: true, most: 3, start: [4] }, activation: { ...activation, start: "tanh" }, seed },
  learn: { x1: { ...spot, start: 0.8 }, x2: { ...spot, start: -0.5 }, y: { options: [0, 1], start: 1 }, rate: { options: [0.1, 0.5, 1, 5], start: 0.5 }, seed },
  training: { rate: { options: RATES, start: 0.3 }, speed: { options: ["slow", "normal", "fast"], start: "normal" } },
};

const networkWords = ({ data, hidden, activation: kind }) => `${DATA_NAMES[data]}, hidden layers ${hidden.join("-")}, activation ${ACTIVATION_NAMES[kind]}, ${countNumbers(hidden)} weights and biases`;
const sections = [
  { id: "neuron", title: "One neuron", summary: ({ neuron: { w1, w2, b } }) => `w1 = ${show(w1, 2)}, w2 = ${show(w2, 2)}, b = ${show(b, 2)}` },
  { id: "activation", title: "Activation", summary: ({ activation: { kind } }) => ACTIVATION_NAMES[kind] },
  { id: "network", title: "Network", summary: ({ network }) => networkWords(network) },
  { id: "learn", title: "How it learns", summary: ({ learn }) => `learning rate ${learn.rate}` },
  { id: "training", title: "Training", summary: ({ training }) => `learning rate ${training.rate}` },
];

/** `show` sets the lab up so that the answer can be seen; `play` starts the training. */
const questions = [
  { id: "bias", section: "neuron", ask: "You make only the bias bigger. What does the line do?", options: ["It turns", "It slides, without turning", "Nothing"], correct: 1, why: "The weights set the direction of the line. The bias is added to every sum, so it only moves the place where the sum is 0. The dashed line has the same weights and bias 0: the two never cross.", show: { neuron: { w1: 1, w2: -1, b: 1 } } },
  { id: "zero-weights", section: "neuron", ask: "Both weights are 0. What does the neuron say about the dots?", options: ["The same for every dot", "Something random", "1 only for the dots close to the middle"], correct: 0, why: "Every input is multiplied by 0, so only the bias is left. The neuron no longer sees the dots at all.", show: { neuron: { w1: 0, w2: 0, b: 0.5 } } },
  { id: "relu", section: "activation", ask: "ReLU gets −3. What comes out?", options: ["−3", "3", "0"], correct: 2, why: "ReLU lets positive numbers through and turns every negative number into 0.", show: { activation: { kind: "relu" } } },
  { id: "stack", section: "activation", ask: "Two layers, no activation. What shape can the border between the colours have?", options: ["Only a straight line", "A curve", "A ring"], correct: 0, why: "Weighted sums of weighted sums are again just weighted sums. All the layers fold into one neuron, and one neuron draws a straight line.", show: { activation: { kind: "none" } } },
  { id: "xor-none", section: "network", ask: "Three layers of 8 neurons, but no activation. Will it learn XOR?", options: ["Yes, that is plenty", "Yes, if it trains long enough", "No, never"], correct: 2, why: "Without an activation, 177 numbers still act as one neuron. XOR needs more than one straight line.", show: { network: { data: "xor", hidden: [8, 8, 8], activation: "none", noise: 0.03, count: 200 }, training: { rate: 0.3 } }, play: true },
  { id: "ring", section: "network", ask: "One hidden layer with tanh. How few neurons can close a ring around the inner dots?", options: ["1", "2", "3", "6"], correct: 2, why: "Each hidden neuron adds roughly one bend. Two lines always leave a side open; three can close a shape, like a triangle with round corners.", show: { network: { data: "circle", hidden: [3], activation: "tanh", noise: 0.03, count: 200 }, training: { rate: 0.3 } }, play: true },
  { id: "sign", section: "learn", ask: "The gradient of a weight is +0.4. Which way does the update move the weight?", options: ["Up", "Down", "Not at all"], correct: 1, why: "A positive gradient means: a larger weight gives a larger loss. We want a smaller loss, so the weight goes down." },
  { id: "sure", section: "learn", ask: "The guess is 0.99 and the right answer is 1. How large is the update?", options: ["Very small", "Very large", "As large as always"], correct: 0, why: "Every gradient contains p − y, here −0.01. When the network is almost right, there is little left to change." },
  { id: "too-high", section: "training", ask: "Learning rate 10. What will the loss do?", options: ["Fall ten times faster", "Jump up and down", "Stay where it is"], correct: 1, why: "Each step is so large that it jumps over the lowest point and lands somewhere worse.", show: { network: { data: "circle", hidden: [8, 8], activation: "tanh", count: 200, noise: 0.03 }, training: { rate: 10 } }, play: true },
  { id: "memorise", section: "training", ask: "A big network, only 60 messy dots, long training. What happens to the loss of the held-out dots, which it never sees?", options: ["It falls with the other one", "It stays exactly the same", "It falls first, then rises"], correct: 2, why: "At first the network learns the shape. Later it learns each training dot by heart, with its mistakes. That does not help with new dots. This is called overfitting.", show: { network: { data: "circle", hidden: [8, 8], activation: "tanh", count: 60, noise: 0.25 }, training: { rate: 0.3 } }, play: true },
];

export const SPIRAL_TARGET = 25, SPIRAL_BONUS = 17;
const fairDots = (network) => network.count === 200 && network.noise >= 0.03;
const passed = (run) => Boolean(run) && !run.broken && run.now.trainRight >= 0.95 && run.now.testRight >= 0.95;
/** `check` gets the settings and the newest picture of the training run (or null), and answers `{ done, score }`. */
const challenges = [
  { id: "line", section: "neuron", title: "Draw the line", say: `Set the weights and the bias by hand so that all ${NEURON_DOTS.length} dots are on the right side.`, setup: { neuron: { w1: 1, w2: -1, b: 0.5 } }, check: ({ settings: { neuron } }) => ({ done: rightOf(neuron) === NEURON_DOTS.length, score: null }) },
  { id: "xor", section: "network", also: ["training"], unit: "weights and biases", title: "Solve XOR", say: "Get at least 95% of both the training and the held-out dots right, with one hidden layer.", setup: { network: { data: "xor", hidden: [2], activation: "none", count: 200, noise: 0.03 } }, check: ({ settings: { network }, run }) => ({ done: network.data === "xor" && network.hidden.length === 1 && fairDots(network) && passed(run), score: countNumbers(network.hidden) }) },
  { id: "spiral", section: "training", also: ["network"], unit: "weights and biases", title: "The lean spiral", say: `Separate the spiral (95% of both kinds of dots) with at most ${SPIRAL_TARGET} weights and biases. Bonus: ${SPIRAL_BONUS}. Use 200 dots.`, setup: { network: { data: "spiral", hidden: [8, 8], activation: "tanh", count: 200, noise: 0.03 } }, check: ({ settings: { network }, run }) => ({ done: network.data === "spiral" && fairDots(network) && countNumbers(network.hidden) <= SPIRAL_TARGET && passed(run), score: countNumbers(network.hidden) }) },
];

const tour = [
  { title: "Welcome to the AI Lab", text: "Here you change things and see what happens. Every number is really calculated. Settings are on one side, the experiment in the middle, and the explanation next to it.", section: "neuron", part: "" },
  { title: "One neuron", text: "A neuron multiplies each input by a weight, adds the results and adds a bias. Move a slider: the sum and the line change at once.", section: "neuron", part: "settings" },
  { title: "Say first, then look", text: "Each part asks you to predict something. A wrong answer is worth more than a lucky look: it is kept, so that you can try it again later.", section: "neuron", part: "side" },
  { title: "The activation", text: "The activation is a small bend after the sum. Without it, more layers bring nothing. Here you can prove that with numbers.", section: "activation", part: "stage" },
  { title: "A whole network", text: "Thick lines are large weights; dashed lines are negative ones. Choose a neuron to see what it alone reacts to.", section: "network", part: "stage" },
  { title: "How it learns", text: "Follow one dot forwards to a guess, and backwards to each gradient. A gradient says how the loss changes when a weight grows a little.", section: "learn", part: "stage" },
  { title: "Training", text: "Press Play and watch the loss fall. The dashed line is for held-out dots, which the network never trains on. They show whether it really understood.", section: "training", part: "stage" },
  { title: "Now you", text: "Choose one of three depths: plain words, numbers or code. There are three challenges and a place for your notes. In “Write it yourself” you build the parts in code.", section: "neuron", part: "side" },
];

/** The training that the sections share: which maths, for which settings, and how many steps in 50 ms. */
const runs = { engine: "network", sections: ["network", "training"], settings: ({ network, training }) => ({ ...network, rate: training.rate }), perTick: { slow: 1, normal: 10, fast: 100 } };

export default Object.freeze({ id: "neural-networks", title: "Neural networks", about: "How a network learns", runs, settings, sections, questions, challenges, tour, tasks: TASKS, load: () => import("./Chapter.jsx") });
