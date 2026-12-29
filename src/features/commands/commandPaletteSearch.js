function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/\+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function subsequenceMatch(needle, haystack) {
  let cursor = 0;
  for (const character of haystack) {
    if (character === needle[cursor]) cursor += 1;
    if (cursor === needle.length) return true;
  }
  return false;
}

function scoreTerm(term, fields) {
  let best = 0;
  for (const field of fields) {
    if (!field) continue;
    if (field === term) best = Math.max(best, 120);
    else if (field.startsWith(term)) best = Math.max(best, 100);
    else if (field.split(" ").some((word) => word.startsWith(term))) best = Math.max(best, 90);
    else if (field.includes(term)) best = Math.max(best, 68);
    else if (term.length >= 3 && subsequenceMatch(term, field.replace(/\s/g, ""))) best = Math.max(best, 24);
  }
  return best;
}

export function rankCommands(commands, query) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return commands;

  const terms = normalizedQuery.split(" ").filter(Boolean);
  return commands
    .map((command, index) => {
      const isShortcutQuery = /^(ctrl|control|shift|alt|meta|cmd)\b/.test(normalizedQuery);
      const fields = isShortcutQuery
        ? [normalize(command.shortcut)]
        : [
          normalize(command.label),
          normalize(command.description),
          normalize(command.category),
          normalize(command.shortcut),
          ...(command.keywords || []).map(normalize),
        ];
      const scores = terms.map((term) => scoreTerm(term, fields));
      if (scores.some((score) => score === 0)) return null;
      const label = normalize(command.label);
      const score = scores.reduce((total, value) => total + value, 0)
        + (label === normalizedQuery ? 40 : 0)
        + (label.startsWith(normalizedQuery) ? 20 : 0);
      return { command, index, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ command }) => command);
}

const PREFIX = /^(Open|Template:|Insert) (?=.)/;
/** How a command reads in the search: its name without the verb, and what kind of thing it is. */
export function describeCommand(command) {
  const { id = "", label = "" } = command;
  const name = /^(templates\.open|studios|tools\.icon-library)/.test(id) ? label.replace(PREFIX, "") : label;
  const kind = id.startsWith("templates.open.") ? "Template"
    : /^studios\.(?!system-design)/.test(id) ? "Diagram from a file"
      : /^tools\.(text-to-diagram|wireframe-to-code)$/.test(id) ? "AI" : "";
  return { name, kind };
}

/**
 * Best match first: names that start with the words, then names that hold them, then everything else that fits.
 * Scattered letters count only when nothing better is there. `{ best, more }`: at most `limit`, and how many were left out.
 */
export function bestMatches(commands, query, limit = 9) {
  const words = normalize(query);
  if (!words) return { best: [], more: 0 };
  const tier = (command) => {
    const name = normalize(command.name || describeCommand(command).name);
    if (name.startsWith(words)) return 0;
    if (name.includes(words)) return 1;
    const all = normalize([command.label, command.description, command.category, command.shortcut, ...(command.keywords || [])].join(" "));
    return words.split(" ").every((word) => all.includes(word)) ? 2 : 3;
  };
  const ranked = rankCommands(commands, query).map((command, index) => ({ command, index, tier: tier(command) }));
  const good = ranked.filter((item) => item.tier < 3);
  const found = (good.length ? good : ranked).sort((a, b) => a.tier - b.tier || a.index - b.index).map(({ command }) => command);
  return { best: found.slice(0, limit), more: Math.max(0, found.length - limit) };
}
