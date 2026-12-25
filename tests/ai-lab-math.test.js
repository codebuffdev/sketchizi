import test from "node:test";
import assert from "node:assert/strict";
import { borderLines, sampleArea } from "../src/features/ai-lab/math/contour.js";
import { DATA_KINDS, makeData } from "../src/features/ai-lab/math/data.js";
import { diagnose } from "../src/features/ai-lab/math/diagnose.js";
import { checkGradients } from "../src/features/ai-lab/math/gradientCheck.js";
import { countNumbers, createNetwork, foldLayers, forward, gradients, lossOf, predict, sigmoid } from "../src/features/ai-lab/math/network.js";
import { makeRandom } from "../src/features/ai-lab/math/random.js";
import { createRun, snapshot, train } from "../src/features/ai-lab/math/training.js";
import neuralNetworks, { SPIRAL_BONUS, SPIRAL_TARGET } from "../src/features/ai-lab/chapters/neural-networks/content.js";
import { lessonSteps } from "../src/features/ai-lab/chapters/neural-networks/lesson.js";
import { NEURON_DOTS, rightOf } from "../src/features/ai-lab/chapters/neural-networks/neuron.js";

const NETWORK = { data: "circle", count: 200, noise: 0.03, seed: 1, hidden: [4], activation: "tanh", rate: 0.3 };
const run = (settings, steps) => train(createRun({ ...NETWORK, ...settings }), steps);
const reaches = (settings, most) => { const made = createRun({ ...NETWORK, ...settings }); while (made.step < most) { train(made, 100); const { now } = snapshot(made); if (now.trainRight >= 0.95 && now.testRight >= 0.95) return made; } return null; };
const question = (id) => neuralNetworks.questions.find((item) => item.id === id);
const chosen = (id) => question(id).options[question(id).correct];

test("every gradient equals the slope that is measured by nudging the number", () => {
  let compared = 0;
  for (const activation of ["none", "relu", "tanh"]) for (const hidden of [[1], [2], [8], [4, 3], [8, 8, 8]]) for (const seed of [1, 2, 3]) {
    const random = makeRandom(seed * 97), network = createNetwork({ hidden, activation, seed });
    // Biases of their own, so that no sum sits exactly on the corner of ReLU, where a slope does not exist.
    network.biases = network.biases.map((row) => row.map(() => random.between(-0.4, 0.4)));
    const { rows, worst } = checkGradients(network, makeData("spiral", { seed }).train.slice(0, 12));
    assert.equal(rows.length, countNumbers(hidden));
    assert.ok(worst < 1e-6, `${activation} ${hidden} seed ${seed}: ${worst}`);
    compared += rows.length;
  }
  assert.equal(compared, 2295, "none was left out");
});

test("the loss is binary cross-entropy, also where p would round to 0 or 1", () => {
  for (const z of [-3, -0.2, 0, 1.7]) for (const y of [0, 1]) assert.ok(Math.abs(lossOf(z, y) + (y ? Math.log(sigmoid(z)) : Math.log(1 - sigmoid(z)))) < 1e-12);
  assert.equal(lossOf(-800, 1), 800);
  assert.equal(lossOf(800, 1), 0);
});

test("the same seed gives the same run, however the steps are divided; another seed does not", () => {
  const whole = run({ data: "spiral", hidden: [5, 3] }, 700), parts = createRun({ ...NETWORK, data: "spiral", hidden: [5, 3] });
  for (const steps of [1, 99, 250, 350]) train(parts, steps);
  assert.deepEqual(snapshot(parts), snapshot(whole));
  assert.notDeepEqual(run({ data: "spiral", hidden: [5, 3], seed: 2 }, 700).network, whole.network);
  for (const kind of DATA_KINDS) {
    const { train: used, test: held } = makeData(kind, { seed: 5 });
    assert.deepEqual(makeData(kind, { seed: 5 }), { train: used, test: held });
    assert.deepEqual([used.length, held.length, [...used, ...held].filter(({ y }) => y).length], [140, 60, 100], kind);
  }
});

test("the loss chart keeps its size and its order in a long run", () => {
  const { history, step } = run({ hidden: [2], data: "groups" }, 9000);
  assert.equal(step, 9000);
  assert.ok(history.length <= 401 && history[0].step === 0);
  assert.ok(history.every((point, index) => !index || point.step > history[index - 1].step));
});

test("XOR fails without an activation and succeeds with tanh", () => {
  assert.equal(chosen("xor-none"), "No, never");
  for (const seed of [1, 2, 3, 4]) {
    const none = snapshot(run({ data: "xor", hidden: [8, 8, 8], activation: "none", seed }, 1500));
    assert.ok(none.now.trainRight < 0.8, `none, seed ${seed}: ${none.now.trainRight}`);
    assert.ok(reaches({ data: "xor", hidden: [4], seed }, 2000), `tanh, seed ${seed}`);
  }
});

test("layers without an activation are one neuron; with one they are not", () => {
  assert.equal(chosen("stack"), "Only a straight line");
  const same = (activation) => { const network = createNetwork({ hidden: [8, 5, 3], activation, seed: 4 }), { weights, bias } = foldLayers(network); return makeData("circle", { seed: 2 }).train.every(({ x }) => Math.abs(forward(network, x).z - (weights[0] * x[0] + weights[1] * x[1] + bias)) < 1e-9); };
  assert.deepEqual(["none", "relu", "tanh"].map(same), [true, false, false]);
});

test("the predictions say what really happens", () => {
  // Bias: "Show me" changes only the bias of the starting neuron, so the line can only slide. Weights 0: one answer for all.
  const { settings: { neuron: start } } = neuralNetworks, shown = question("bias").show.neuron;
  assert.equal(chosen("bias"), "It slides, without turning");
  assert.deepEqual([shown.w1, shown.w2], [start.w1.start, start.w2.start]);
  assert.ok(shown.b > start.b.start);
  assert.equal(chosen("zero-weights"), "The same for every dot");
  assert.equal(rightOf({ w1: 0, w2: 0, b: 0.5 }), NEURON_DOTS.length / 2);
  assert.equal(chosen("ring"), "3");
  for (const seed of [1, 2, 3, 4]) {
    assert.equal(reaches({ hidden: [2], seed }, 4000), null, "two never close the ring");
    assert.ok(reaches({ hidden: [3], seed }, 4000), "three do");
  }
  assert.equal(chosen("sure"), "Very small");
  assert.equal(chosen("sign"), "Down");
});

test("what the lab says about a run fits the run", () => {
  const says = (settings, steps, rate = NETWORK.rate) => diagnose(run({ ...settings, rate }, steps), rate);
  for (const seed of [1, 2, 3, 4]) {
    assert.equal(says({ seed }, 20), "start");
    assert.equal(says({ seed }, 1000, 0.003), "slow");
    assert.equal(says({ seed, hidden: [8, 8] }, 1000, 10), "unstable");
    assert.equal(says({ seed, hidden: [8, 8], count: 60, noise: 0.25 }, 3000), "overfit");
    assert.equal(says({ seed }, 2000), "good");
    assert.equal(says({ seed, data: "xor", activation: "none" }, 2500), "stuck");
  }
  assert.equal(diagnose({ broken: true, history: [{ step: 0 }] }, 1), "unstable");
});

test("the steps of one example are the numbers of the real network", () => {
  for (const learn of [{ x1: 0.8, x2: -0.5, y: 1, rate: 0.5, seed: 1 }, { x1: -0.3, x2: 0.9, y: 0, rate: 1, seed: 7 }]) {
    const { network, after, slopes, loss, nextLoss, steps } = lessonSteps(learn);
    assert.deepEqual(slopes, gradients(network, [{ x: [learn.x1, learn.x2], y: learn.y }]));
    assert.ok(checkGradients(network, [{ x: [learn.x1, learn.x2], y: learn.y }]).worst < 1e-6);
    assert.equal(after.weights[0][1][0], network.weights[0][1][0] - learn.rate * slopes.weights[0][1][0]);
    assert.ok(nextLoss < loss);
    assert.equal(new Set(steps.map(({ id }) => id)).size, 11);
    const line = steps.find(({ id }) => id === "hidden-weights").lines, shown = (index) => line[index].split(" = ").at(-1);
    assert.equal(line.at(-1).split(": ")[1], shown(0), "the measured slope is the calculated one");
  }
});

test("each challenge starts unsolved and has a real solution", () => {
  const [line, xor, spiral] = neuralNetworks.challenges, check = (challenge, network, made) => challenge.check({ settings: { network: { ...NETWORK, ...network }, neuron: { w1: 1, w2: 1, b: 0 } }, run: made && snapshot(made) });
  assert.equal(line.check({ settings: { neuron: line.setup.neuron } }).done, false);
  assert.equal(check(line, {}).done, true);
  const solved = { data: "xor", hidden: [4] };
  assert.deepEqual(check(xor, solved, reaches(solved, 2000)), { done: true, score: 17 });
  assert.equal(check(xor, solved, run(solved, 0)).done, false);
  // The spiral: at the target every one of the first seeds works, at the bonus most of them, and the start of the challenge is too large.
  const worked = (hidden) => [1, 2, 3, 4].filter((seed) => { const settings = { data: "spiral", hidden, seed }, made = reaches(settings, 10000); return made && check(spiral, settings, made).done; });
  assert.equal(countNumbers([6]), SPIRAL_TARGET);
  assert.equal(countNumbers([4]), SPIRAL_BONUS);
  assert.deepEqual(worked([6]), [1, 2, 3, 4]);
  assert.ok(worked([4]).length >= 2);
  const large = { data: "spiral", hidden: [8] };
  assert.equal(check(spiral, large, reaches(large, 10000)).done, false, "33 numbers are too many");
  assert.equal(check(spiral, { data: "spiral", hidden: [6], count: 40 }, reaches({ data: "spiral", hidden: [6] }, 10000)).done, false, "fewer dots do not count");
});

test("the border is drawn where the output is 0.5", () => {
  const lines = borderLines(sampleArea(([x1, x2]) => sigmoid(3 * (x1 + x2 - 0.2)), 24));
  assert.ok(lines.length > 20);
  for (const [a, b, c, d] of lines) assert.ok(Math.abs(a + b - 0.2) < 0.02 && Math.abs(c + d - 0.2) < 0.02);
  assert.equal(borderLines(sampleArea(() => 0.7)).length, 0);
  assert.equal(predict(createNetwork({ hidden: [3] }), [0, 0]), 0.5);
});
