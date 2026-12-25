// The honest test of a gradient: move one number a tiny bit both ways and look at what the loss really does.
import { gradients, measure } from "./network.js";

const NUDGE = 1e-5;
const changed = (network, part, path, by) => {
  const copy = { ...network, [part]: structuredClone(network[part]) };
  let place = copy[part];
  for (const key of path.slice(0, -1)) place = place[key];
  place[path.at(-1)] += by;
  return copy;
};
/** The slope of the loss for one number, measured instead of calculated. `part` is "weights" or "biases". */
export const slopeByNudging = (network, dots, part, path, nudge = NUDGE) =>
  (measure(changed(network, part, path, nudge), dots).loss - measure(changed(network, part, path, -nudge), dots).loss) / (2 * nudge);

/** Every gradient next to its measured slope, with the largest difference. */
export function checkGradients(network, dots) {
  const calculated = gradients(network, dots), rows = [];
  network.weights.forEach((layer, l) => layer.forEach((row, to) => row.forEach((_, from) => rows.push({ part: "weights", path: [l, to, from], calculated: calculated.weights[l][to][from] }))));
  network.biases.forEach((layer, l) => layer.forEach((_, to) => rows.push({ part: "biases", path: [l, to], calculated: calculated.biases[l][to] })));
  for (const row of rows) row.measured = slopeByNudging(network, dots, row.part, row.path);
  return { rows, worst: Math.max(...rows.map((row) => Math.abs(row.calculated - row.measured))) };
}
