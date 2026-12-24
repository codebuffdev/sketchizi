// What is different between two values read from YAML, SQL or Terraform, in short lines a reviewer can read. No DOM.

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isPlain = (value) => value === null || typeof value !== "object";
/** Names whose values must not end up in a drawing that is saved and shared. */
const SECRET_NAME = /(?:passw(?:or)?d|pwd|secret|token|api_?key|access_?key|private_?key|credential)s?$/i;
const NOT_SECRET = /^(?:secrets|imagePullSecrets|id-token)$/;
const WITH_PASSWORD = /:\/\/[^/\s:@]*:[^@\s]+@/;
const REFERENCE = /^\$\{\{?[^}]+\}\}?$|^(?:var|local|module|data|each|random_\w+|[a-z]+_\w+)\.[\w.[\]"*-]+$/;
const LONGEST = 48;

/** The same value always gives the same text, whatever the order of its keys. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (isRecord(value)) return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  return JSON.stringify(value ?? null);
}
export const sameValue = (a, b) => canonical(a) === canonical(b);

/** What tells the entries of a list apart: `name` for containers and variables, a port, a path. Null when nothing does. */
const KEYS = ["name", "key", "mountPath", "containerPort", "port", "host", "path", "target", "ip"];
function keyFor(before, after) {
  const usable = (list, key) => new Set(list.map((item) => canonical(item[key]))).size === list.length && list.every((item) => isPlain(item[key]) && item[key] != null);
  return KEYS.find((key) => usable(before, key) && usable(after, key)) || null;
}

/**
 * `[{ sign: "+" | "-" | "~", path: [names], from, to }]`. Lists of things with a name are compared by that name, other lists
 * of things by what is equal, lists of words by what is new and gone. A list where the order counts (`ordered(path)`) is one value.
 */
export function valueChanges(before, after, { path = [], ordered = () => false } = {}) {
  if (sameValue(before, after)) return [];
  const one = (sign, at, from, to) => ({ sign, path: at, from, to });
  if (before === undefined) return [one("+", path, undefined, after)];
  if (after === undefined) return [one("-", path, before, undefined)];
  const inner = (from, to, name) => valueChanges(from, to, { path: name === null ? path : [...path, String(name)], ordered });
  if (isRecord(before) && isRecord(after)) return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((key) => inner(before[key], after[key], key));
  if (Array.isArray(before) && Array.isArray(after) && !ordered(path)) {
    const all = [...before, ...after];
    if (all.every(isRecord)) {
      const key = keyFor(before, after);
      if (key) {
        const [old, now] = [before, after].map((list) => new Map(list.map((item) => [String(item[key]), item])));
        return [...new Set([...old.keys(), ...now.keys()])].flatMap((name) => inner(old.get(name), now.get(name), name));
      }
      const rest = [...after];
      const gone = before.filter((item) => { const at = rest.findIndex((other) => sameValue(item, other)); if (at >= 0) rest.splice(at, 1); return at < 0; });
      return Array.from({ length: Math.max(gone.length, rest.length) }, (_, i) => inner(gone[i], rest[i], null)).flat();
    }
    if (all.every(isPlain)) {
      const [gone, added] = [before.filter((item) => !after.includes(item)), after.filter((item) => !before.includes(item))];
      if (gone.length === 1 && added.length === 1) return [one("~", path, gone[0], added[0])];
      if (gone.length || added.length) return [...gone.map((item) => one("-", path, item)), ...added.map((item) => one("+", path, undefined, item))];
    }
  }
  return [one("~", path, before, after)];
}

const cut = (text, longest = LONGEST) => (text.length > longest ? `${text.slice(0, longest - 1).trimEnd()}…` : text);
/** A value in a few words, "" when it has none that would fit. */
function brief(value) {
  if (isPlain(value)) { const text = String(value ?? "nothing").trim(); return text.includes("\n") ? "" : cut(text === "" ? '""' : text); }
  if (Array.isArray(value)) return value.every(isPlain) ? cut(value.join(", ") || "nothing") : "";
  const plain = Object.entries(value).filter(([, item]) => isPlain(item) || (Array.isArray(item) && item.every(isPlain)));
  return cut(plain.slice(0, 3).map(([key, item]) => `${key} ${hidden([key], item) ? "(hidden)" : brief(item)}`).join(", "));
}
function hidden(path, value) {
  if (typeof value === "boolean" || value === undefined || value === null) return false;
  const text = isPlain(value) ? String(value) : canonical(value);
  if (WITH_PASSWORD.test(text)) return true;
  return path.some((name) => SECRET_NAME.test(name) && !NOT_SECRET.test(name)) && !(isPlain(value) && REFERENCE.test(text));
}
/** "ghcr.io/me/shop/api:1" and "ghcr.io/me/shop/api:2" need not say their long beginning twice. */
function withoutStart(from, to) {
  const start = from.slice(0, from.lastIndexOf("/") + 1);
  return start.length > 12 && to.startsWith(start) ? [`…/${from.slice(start.length)}`, `…/${to.slice(start.length)}`] : [from, to];
}

/** One line for a change: `{ sign, text }`. `label` makes a name of its path; values that look like secrets are never shown. */
export function changeLine({ sign, path, from, to }, { label = (names) => names.join("."), secret = false } = {}) {
  const name = label(path) || "value";
  if (secret || hidden(path, from) || hidden(path, to)) return { sign, text: sign === "~" ? `${name} changed (hidden)` : `${name} (hidden)` };
  if (sign !== "~") { const words = brief(sign === "+" ? to : from); return { sign, text: words ? `${name}: ${words}` : name }; }
  const [old, now] = isPlain(from) && isPlain(to) && !/\n/.test(`${from}${to}`) ? withoutStart(String(from ?? "nothing"), String(to ?? "nothing")).map((text) => cut(text || '""')) : [brief(from), brief(to)];
  return { sign, text: old && now && old !== now ? `${name}: ${old} → ${now}` : `${name} changed` };
}
export const changeLines = (before, after, { ordered, ...words } = {}) => valueChanges(before, after, { ordered }).map((change) => changeLine(change, words));
