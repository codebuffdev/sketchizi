// "Write it yourself": five small functions. The expected numbers come from the lab's own maths.
import { makeRandom } from "../../math/random.js";
import { gradients, lossOf } from "../../math/network.js";

const random = makeRandom(2024), some = (low = -1.5, high = 1.5) => Math.round(random.between(low, high) * 100) / 100, pair = () => [some(), some()];
const cases = (make) => Array.from({ length: 5 }, make);
const gradientOf = (x, w, b, y) => { const { weights, biases } = gradients({ sizes: [2, 1], activation: "none", weights: [[w]], biases: [[b]] }, [{ x, y }]); return [...weights[0][0], biases[0][0]]; };

export const TASKS = Object.freeze([
  {
    id: "neuron", title: "Neuron", say: "Return the sum of one neuron: each input times its weight, plus the bias.", parts: ["the sum"],
    starter: "// x and w are lists of two numbers, b is one number\nfunction neuron(x, w, b) {\n  return 0;\n}\n",
    solution: "function neuron(x, w, b) {\n  return w[0] * x[0] + w[1] * x[1] + b;\n}\n",
    calls: cases(() => [pair(), pair(), some()]), expect: (x, w, b) => w[0] * x[0] + w[1] * x[1] + b,
  },
  {
    id: "activation", title: "Activation", say: "Return ReLU of z: negative numbers become 0, all others stay as they are.", parts: ["the result"],
    starter: "function activation(z) {\n  return z;\n}\n", solution: "function activation(z) {\n  return Math.max(0, z);\n}\n",
    calls: [[-2], [-0.3], [0], [0.4], [3]], expect: (z) => Math.max(0, z),
  },
  {
    id: "loss", title: "Loss", say: "Return the binary cross-entropy for the guess p (between 0 and 1) and the right answer y (0 or 1). Math.log is the natural logarithm.", parts: ["the loss"],
    starter: "function loss(p, y) {\n  return 0;\n}\n", solution: "function loss(p, y) {\n  return -(y * Math.log(p) + (1 - y) * Math.log(1 - p));\n}\n",
    calls: [[0.9, 1], [0.9, 0], [0.5, 1], [0.12, 0], [0.12, 1]], expect: (p, y) => lossOf(Math.log(p / (1 - p)), y),
  },
  {
    id: "gradient", title: "Gradient", say: "One neuron with a sigmoid output. Return three numbers: how the loss changes with w₁, with w₂ and with b. Tip: first work out p, then p − y.", parts: ["dL/dw₁", "dL/dw₂", "dL/db"],
    starter: "function gradient(x, w, b, y) {\n  const z = w[0] * x[0] + w[1] * x[1] + b;\n  const p = 1 / (1 + Math.exp(-z));\n  return [0, 0, 0];\n}\n",
    solution: "function gradient(x, w, b, y) {\n  const z = w[0] * x[0] + w[1] * x[1] + b;\n  const p = 1 / (1 + Math.exp(-z));\n  const dz = p - y;\n  return [dz * x[0], dz * x[1], dz];\n}\n",
    calls: Array.from({ length: 5 }, (_, index) => [pair(), pair(), some(), index % 2]), expect: gradientOf,
  },
  {
    id: "update", title: "Update", say: "Move every number one step against its gradient. numbers and slopes are lists of the same length, rate is the learning rate. Return the new list.", parts: ["the new w₁", "the new w₂", "the new b"],
    starter: "function update(numbers, slopes, rate) {\n  return numbers;\n}\n", solution: "function update(numbers, slopes, rate) {\n  return numbers.map((value, i) => value - rate * slopes[i]);\n}\n",
    calls: cases(() => [[some(), some(), some()], [some(), some(), some()], Math.round(random.between(0.05, 0.9) * 100) / 100]), expect: (numbers, slopes, rate) => numbers.map((value, index) => value - rate * slopes[index]),
  },
]);

const near = (a, b) => typeof a === "number" && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
/** Compares each number with the lab's: `{ ok, rows: [{ args, got, expected, wrong: [names] }], text }`. */
export function checkTask(task, values) {
  const rows = task.calls.map((args, index) => {
    const expected = [task.expect(...args)].flat(), value = values[index], got = Array.isArray(value) ? value : typeof value === "number" ? [value] : null;
    const wrong = !got ? task.parts : task.parts.filter((_, part) => !near(got[part], expected[part]));
    return { args, got: got || value, expected, wrong: got && got.length > expected.length && !wrong.length ? ["the number of results"] : wrong };
  });
  const parts = [...new Set(rows.flatMap((row) => row.wrong))], bad = rows.filter((row) => row.wrong.length), odd = rows.find((row) => !Array.isArray(row.got));
  if (!bad.length) return { ok: true, rows, text: `All ${rows.length} tests are right.` };
  const what = odd ? `Your function returned ${odd.got?.not || "nothing"}, not ${task.parts.length > 1 ? `a list of ${task.parts.length} numbers` : "a number"}.` : `Wrong: ${parts.join(", ")}.${task.parts.length > parts.length ? ` Right: ${task.parts.filter((part) => !parts.includes(part)).join(", ")}.` : ""}`;
  return { ok: false, rows, text: `${what} ${rows.length - bad.length} of ${rows.length} tests are right.` };
}
