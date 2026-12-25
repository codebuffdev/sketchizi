// "Write it yourself" for tokens. The expected numbers come from the lab's own maths.
import { joinPair } from "../../math/pieces.js";
import { makeRandom } from "../../math/random.js";
import { similarity } from "../../math/vectors.js";
import { softmax } from "../../math/wordTraining.js";

const random = makeRandom(77), some = () => Math.round(random.between(-2, 2) * 100) / 100, three = () => [some(), some(), some()];

export const TASKS = Object.freeze([
  {
    id: "count", title: "Count a pair", say: "ids is a list of tokens. Return how often a is directly followed by b.", parts: ["the count"],
    starter: "// for example count([5, 6, 5, 6], 5, 6) is 2\nfunction count(ids, a, b) {\n  return 0;\n}\n",
    solution: "function count(ids, a, b) {\n  let found = 0;\n  for (let i = 1; i < ids.length; i++) {\n    if (ids[i - 1] === a && ids[i] === b) found++;\n  }\n  return found;\n}\n",
    calls: [[[5, 6, 5, 6], 5, 6], [[5, 6, 5, 6], 6, 5], [[1, 2, 3], 3, 1], [[7, 7, 7], 7, 7], [[4], 4, 4]],
    expect: (ids, a, b) => ids.filter((id, index) => index > 0 && ids[index - 1] === a && id === b).length,
  },
  {
    id: "join", title: "Join a pair", say: "Replace every a that is followed by b with the one new token made. Go from left to right, and use each token only once.", parts: ["the 1st token", "the 2nd token", "the 3rd token"],
    starter: "function join(ids, a, b, made) {\n  const out = [];\n  return ids;\n}\n",
    solution: "function join(ids, a, b, made) {\n  const out = [];\n  for (let i = 0; i < ids.length; i++) {\n    if (ids[i] === a && ids[i + 1] === b) {\n      out.push(made);\n      i++; // b is used up\n    } else {\n      out.push(ids[i]);\n    }\n  }\n  return out;\n}\n",
    calls: [[[1, 2, 3, 4], 2, 3, 9], [[5, 6, 5, 6, 7], 5, 6, 256], [[7, 1, 2, 7], 1, 2, 9], [[7, 7, 7, 7, 7], 7, 7, 300], [[1, 2, 2, 3], 1, 2, 8]], expect: joinPair,
  },
  {
    id: "softmax", title: "Scores to chances", say: "Turn three scores into three chances that add up to 1: raise e to each score, then divide by the sum of the three. Math.exp(x) is e to the power of x.", parts: ["the 1st chance", "the 2nd chance", "the 3rd chance"],
    starter: "function softmax(scores) {\n  return scores;\n}\n", solution: "function softmax(scores) {\n  const raised = scores.map((s) => Math.exp(s));\n  const sum = raised.reduce((a, b) => a + b, 0);\n  return raised.map((r) => r / sum);\n}\n",
    calls: [[[0, 0, 0]], [[1, 2, 3]], ...Array.from({ length: 3 }, () => [three()])], expect: softmax,
  },
  {
    id: "gradient", title: "Gradient of the scores", say: "chances are the three guesses, right is the position (0, 1 or 2) of the word that really came. Return how the loss changes with each score: guess minus right answer.", parts: ["the 1st slope", "the 2nd slope", "the 3rd slope"],
    starter: "function gradient(chances, right) {\n  return [0, 0, 0];\n}\n", solution: "function gradient(chances, right) {\n  return chances.map((p, i) => p - (i === right ? 1 : 0));\n}\n",
    calls: [[[0.2, 0.3, 0.5], 2], [[0.2, 0.3, 0.5], 0], [[0.9, 0.05, 0.05], 0], [[0.1, 0.8, 0.1], 1], [[0.6, 0.1, 0.3], 2]], expect: (chances, right) => chances.map((chance, index) => chance - (index === right ? 1 : 0)),
  },
  {
    id: "similarity", title: "Similarity", say: "Return how alike the directions of a and b are: multiply them place by place and add up, then divide by both lengths. A length is the root of the sum of the squares.", parts: ["the similarity"],
    starter: "// a and b are lists of three numbers\nfunction similarity(a, b) {\n  return 0;\n}\n", solution: "function similarity(a, b) {\n  const dot = (u, v) => u.reduce((sum, x, i) => sum + x * v[i], 0);\n  return dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b));\n}\n",
    calls: [[[1, 0, 0], [0, 1, 0]], [[1, 2, 3], [2, 4, 6]], ...Array.from({ length: 3 }, () => [three(), three()])], expect: similarity,
  },
]);
