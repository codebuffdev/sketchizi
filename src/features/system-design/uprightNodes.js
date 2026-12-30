/**
 * A ready design for a screen that is held upright: what ran from left to right runs down, and at most two parts stand
 * side by side, so that the cards can be read. `at` is [column, row] in both.
 * A part whose lines would then run behind another one says its own place (`upright`).
 */
export function uprightNodes(nodes) {
  const steps = [...new Set(nodes.map((node) => node.at[0]))].sort((a, b) => a - b);
  const placed = new Map();
  let row = 0;
  for (const step of steps) {
    const beside = nodes.filter((node) => node.at[0] === step).sort((a, b) => a.at[1] - b.at[1]);
    beside.forEach((node, i) => {
      const alone = i === beside.length - 1 && i % 2 === 0;
      placed.set(node.key, [alone ? 0.5 : i % 2, row + Math.floor(i / 2)]);
    });
    row += Math.ceil(beside.length / 2);
  }
  return nodes.map((node) => ({ ...node, at: node.upright || placed.get(node.key) }));
}
