// One look of attention: scores, shares and the mix. No learning here.
import { softmax } from "./wordTraining.js";
import { dot } from "./vectors.js";

/** How well a query fits each key, divided by the root of their length so that long vectors do not shout. */
export const scoresOf = (query, keys) => keys.map((key) => dot(query, key) / Math.sqrt(query.length));
/** The sum of the values, each times its share. */
export const mix = (shares, values) => values[0].map((_, at) => shares.reduce((sum, share, index) => sum + share * values[index][at], 0));
/** A place that may not be looked at gets the score −∞, and so the share 0. */
export const onlyBack = (scores, from) => scores.map((score, index) => (index > from ? -Infinity : score));

export function attend(query, keys, values, from = keys.length) {
  const scores = scoresOf(query, keys), shares = softmax(onlyBack(scores, from));
  return { scores, shares, out: mix(shares, values) };
}
