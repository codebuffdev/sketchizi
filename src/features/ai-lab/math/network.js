// A small neural network, written out in full: no library and no shortcuts, so that every number can be shown.
//
// weights[layer][to][from] and biases[layer][to]. The last layer has one neuron, whose sum goes through a sigmoid:
// the output p is the chance that a dot belongs to class 1. The loss is binary cross-entropy.
import { makeRandom } from "./random.js";

export const ACTIVATIONS = Object.freeze({
  none: { apply: (z) => z, slope: () => 1 },
  relu: { apply: (z) => (z > 0 ? z : 0), slope: (z) => (z > 0 ? 1 : 0) },
  tanh: { apply: Math.tanh, slope: (z) => 1 - Math.tanh(z) ** 2 },
});

export const sigmoid = (z) => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
/** −[y·ln(p) + (1−y)·ln(1−p)], worked out from the sum z so that p = 0 or 1 never gives ln(0). */
export const lossOf = (z, y) => Math.max(z, 0) - z * y + Math.log1p(Math.exp(-Math.abs(z)));

/** Starting weights are small and random; the range depends on the number of neurons on both sides (Xavier/Glorot). */
export function createNetwork({ hidden = [4], activation = "tanh", seed = 1, inputs = 2 } = {}) {
  const sizes = [inputs, ...hidden, 1], random = makeRandom(seed * 104729 + 11), weights = [], biases = [];
  for (let layer = 1; layer < sizes.length; layer += 1) {
    const range = Math.sqrt(6 / (sizes[layer - 1] + sizes[layer]));
    weights.push(Array.from({ length: sizes[layer] }, () => Array.from({ length: sizes[layer - 1] }, () => random.between(-range, range))));
    biases.push(new Array(sizes[layer]).fill(0));
  }
  return { sizes, activation, weights, biases };
}

/** Weights and biases together: every number that training can change. */
export const countNumbers = (hidden, inputs = 2) => [...hidden, 1].reduce((sum, size, index) => sum + size * ([inputs, ...hidden][index] + 1), 0);

/** `sums[layer][neuron]` before and `outputs[layer][neuron]` after the activation; `z` and `p` of the output neuron. */
export function forward(network, x) {
  const { apply } = ACTIVATIONS[network.activation], last = network.weights.length - 1, sums = [], outputs = [];
  let from = x;
  for (let layer = 0; layer <= last; layer += 1) {
    const rows = network.weights[layer], sum = new Array(rows.length), out = new Array(rows.length);
    for (let to = 0; to < rows.length; to += 1) {
      const row = rows[to];
      let z = network.biases[layer][to];
      for (let index = 0; index < row.length; index += 1) z += row[index] * from[index];
      sum[to] = z;
      out[to] = layer === last ? sigmoid(z) : apply(z);
    }
    sums.push(sum); outputs.push(out);
    from = out;
  }
  return { sums, outputs, z: sums[last][0], p: outputs[last][0] };
}
export const predict = (network, x) => forward(network, x).p;

/** How the average loss of these dots changes with every weight and bias: backpropagation, the chain rule from the output back. */
export function gradients(network, dots) {
  const { slope } = ACTIVATIONS[network.activation], last = network.weights.length - 1;
  const weights = network.weights.map((rows) => rows.map((row) => new Array(row.length).fill(0))), biases = network.biases.map((row) => new Array(row.length).fill(0));
  let loss = 0;
  for (const { x, y } of dots) {
    const { sums, outputs, z, p } = forward(network, x);
    loss += lossOf(z, y) / dots.length;
    let blame = [p - y]; // dL/dz of this layer; for sigmoid with cross-entropy it is simply p − y at the output
    for (let layer = last; layer >= 0; layer -= 1) {
      const rows = network.weights[layer], from = layer ? outputs[layer - 1] : x, before = new Array(from.length).fill(0);
      for (let to = 0; to < rows.length; to += 1) {
        biases[layer][to] += blame[to] / dots.length;
        for (let index = 0; index < from.length; index += 1) {
          weights[layer][to][index] += (blame[to] * from[index]) / dots.length;
          before[index] += blame[to] * rows[to][index];
        }
      }
      if (layer) blame = before.map((value, index) => value * slope(sums[layer - 1][index]));
    }
  }
  return { weights, biases, loss };
}

/** One step downhill: every number moves against its gradient. Returns a new network. */
export function update(network, { weights, biases }, rate) {
  return {
    ...network,
    weights: network.weights.map((rows, layer) => rows.map((row, to) => row.map((value, from) => value - rate * weights[layer][to][from]))),
    biases: network.biases.map((row, layer) => row.map((value, to) => value - rate * biases[layer][to])),
  };
}

export function measure(network, dots) {
  let loss = 0, right = 0;
  for (const { x, y } of dots) { const { z } = forward(network, x); loss += lossOf(z, y); if ((z > 0) === (y === 1)) right += 1; }
  return { loss: loss / (dots.length || 1), right, count: dots.length, accuracy: right / (dots.length || 1) };
}
export const isFine = (network) => network.weights.flat(2).every(Number.isFinite) && network.biases.flat().every(Number.isFinite);

/** Layers without an activation fold into one neuron: its weights and bias. (For other activations this is only what they would be without one.) */
export function foldLayers(network) {
  let rows = network.weights[0], bias = network.biases[0];
  for (let layer = 1; layer < network.weights.length; layer += 1) {
    const next = network.weights[layer];
    bias = next.map((row, to) => row.reduce((sum, weight, from) => sum + weight * bias[from], network.biases[layer][to]));
    rows = next.map((row) => rows[0].map((_, input) => row.reduce((sum, weight, from) => sum + weight * rows[from][input], 0)));
  }
  return { weights: rows[0], bias: bias[0] };
}
