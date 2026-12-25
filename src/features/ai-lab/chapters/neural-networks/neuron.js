// Section 1: one neuron, and the fixed dots it has to tell apart.
import { makeData } from "../../math/data.js";
import { sigmoid } from "../../math/network.js";

const { train, test } = makeData("groups", { count: 60, noise: 0, seed: 3 });
export const NEURON_DOTS = Object.freeze([...train, ...test]);
export const sumOf = ({ w1, w2, b }, [x1, x2]) => w1 * x1 + w2 * x2 + b;
export const chanceOf = (neuron, x) => sigmoid(sumOf(neuron, x));
export const rightOf = (neuron) => NEURON_DOTS.filter(({ x, y }) => (sumOf(neuron, x) > 0) === (y === 1)).length;
