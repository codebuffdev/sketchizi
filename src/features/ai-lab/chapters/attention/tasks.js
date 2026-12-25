// "Write it yourself" for attention. The expected numbers come from the lab's own maths.
import { attend, mix, onlyBack, scoresOf } from "../../math/attention.js";
import { makeRandom } from "../../math/random.js";
import { softmax } from "../../math/wordTraining.js";

const random = makeRandom(303), some = () => Math.round(random.between(-2, 2) * 100) / 100, three = () => [some(), some(), some()], rows = () => [three(), three(), three()];
const shares = (scores) => softmax(scores).map((value) => Math.round(value * 1000) / 1000);

export const TASKS = Object.freeze([
  {
    id: "score", title: "Score", say: "Return how well a query fits a key: multiply them place by place, add up, and divide by the root of their length (how many numbers they have).", parts: ["the score"],
    starter: "function score(query, key) {\n  return 0;\n}\n", solution: "function score(query, key) {\n  let sum = 0;\n  for (let i = 0; i < key.length; i++) sum += query[i] * key[i];\n  return sum / Math.sqrt(key.length);\n}\n",
    calls: [[[1, 0], [2, 5]], [[1, 1, 1, 1], [1, 2, 3, 4]], ...Array.from({ length: 3 }, () => [three(), three()])], expect: (query, key) => scoresOf(query, [key])[0],
  },
  {
    id: "lookBack", title: "Only look back", say: "Turn the scores into shares, but only for places 0 to at. Every later place gets the share 0. The shares add up to 1.", parts: ["the 1st share", "the 2nd share", "the 3rd share"],
    starter: "// at is the place of the word that looks\nfunction lookBack(scores, at) {\n  return scores;\n}\n",
    solution: "function lookBack(scores, at) {\n  const raised = scores.map((s, i) => (i <= at ? Math.exp(s) : 0));\n  const sum = raised.reduce((a, b) => a + b, 0);\n  return raised.map((r) => r / sum);\n}\n",
    calls: [[[1, 2, 3], 0], [[1, 2, 3], 1], [[1, 2, 3], 2], [three(), 1], [three(), 2]], expect: (scores, at) => softmax(onlyBack(scores, at)),
  },
  {
    id: "mix", title: "Mix the values", say: "values has three rows of three numbers. Multiply each row by its share and add the rows up.", parts: ["the 1st number", "the 2nd number", "the 3rd number"],
    starter: "function mix(shares, values) {\n  return values[0];\n}\n", solution: "function mix(shares, values) {\n  return values[0].map((_, at) =>\n    shares.reduce((sum, share, i) => sum + share * values[i][at], 0)\n  );\n}\n",
    calls: [[[0, 1, 0], rows()], [[0.5, 0.5, 0], rows()], ...Array.from({ length: 3 }, () => [shares(three()), rows()])], expect: mix,
  },
  {
    id: "attend", title: "All of attention", say: "Put it together: scores (with the root), shares, mix. keys and values have three rows each.", parts: ["the 1st number", "the 2nd number", "the 3rd number"],
    starter: "function attend(query, keys, values) {\n  return values[0];\n}\n",
    solution: "function attend(query, keys, values) {\n  const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);\n  const raised = keys.map((key) => Math.exp(dot(query, key) / Math.sqrt(key.length)));\n  const all = raised.reduce((a, b) => a + b, 0);\n  return values[0].map((_, at) =>\n    raised.reduce((sum, r, i) => sum + (r / all) * values[i][at], 0)\n  );\n}\n",
    calls: Array.from({ length: 5 }, () => [three(), rows(), rows()]), expect: (query, keys, values) => attend(query, keys, values).out,
  },
  {
    id: "blame", title: "Who gets the blame", say: "pulls says for each place how much the loss would grow if more of its value came in. Return the slope of the loss for each score: share times (its pull minus the mean pull). The mean counts each pull by its share.", parts: ["the 1st slope", "the 2nd slope", "the 3rd slope"],
    starter: "function blame(shares, pulls) {\n  return [0, 0, 0];\n}\n", solution: "function blame(shares, pulls) {\n  const mean = shares.reduce((sum, s, i) => sum + s * pulls[i], 0);\n  return shares.map((s, i) => s * (pulls[i] - mean));\n}\n",
    calls: [[[1, 0, 0], [1, 2, 3]], ...Array.from({ length: 4 }, () => [shares(three()), three()])],
    expect: (parts, pulls) => { const mean = parts.reduce((sum, share, index) => sum + share * pulls[index], 0); return parts.map((share, index) => share * (pulls[index] - mean)); },
  },
]);
