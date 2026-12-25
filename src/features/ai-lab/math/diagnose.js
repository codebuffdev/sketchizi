// What a loss chart says, in plain words. It looks only at the numbers of the run, never at how the run was set up.

const average = (list) => list.reduce((sum, value) => sum + value, 0) / (list.length || 1);
const LOOK = 24; // points of the chart

/** How restless the loss is: how much it jumps up from one point to the next, compared with the loss itself. */
export function restlessness(history) {
  const recent = history.slice(-LOOK).map((point) => point.train);
  const jumps = recent.slice(1).map((value, index) => Math.max(0, value - recent[index]));
  return average(jumps) / Math.max(average(recent), 0.02);
}

/** One of: start, unstable, overfit, good, slow, waiting, stuck, learning. `rate` is the learning rate of the run. */
export function diagnose({ history, broken }, rate) {
  const now = history.at(-1), first = history[0];
  if (broken) return "unstable";
  if (now.step < 50) return "start";
  const recent = average(history.slice(-LOOK).map((point) => point.train));
  if (now.step >= 100 && (recent > first.train * 1.5 || (recent > 0.12 && restlessness(history) > 0.1))) return "unstable";
  const best = history.reduce((low, point) => (point.test < low.test ? point : low), first);
  if (now.step >= 300 && best.step < now.step * 0.8 && now.test > best.test * 1.25 && now.test - best.test > 0.05 && now.train < now.test * 0.6) return "overfit";
  if (now.trainRight >= 0.95 && now.testRight >= 0.95) return "good";
  if (now.step >= 200 && now.train > first.train * 0.6 && rate <= 0.03) return "slow";
  // Flat: a hard problem may stay flat for a while and then fall, so only a long wait means that it will not.
  const half = history.find((point) => point.step >= now.step / 2) || first, flat = half.train - now.train < Math.max(half.train, 1e-9) * 0.04;
  if (flat && now.step >= 1500) return "stuck";
  return flat && now.step >= 200 && now.train > first.train * 0.75 ? "waiting" : "learning";
}
