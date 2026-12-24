// Small helpers for the sentences of a tour.

/** ["a", "b", "c"] → "a, b and c"; a long list ends in "and 4 more". */
export function listOf(names, most = 5) {
  const items = [...new Set(names)];
  if (items.length > most + 1) return `${items.slice(0, most).join(", ")} and ${items.length - most} more`;
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export const count = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;

/** Milliseconds to read a step and look at it, unhurried. */
export const readingTime = (text) => Math.max(5000, 2500 + String(text).split(/\s+/).length * 380);
