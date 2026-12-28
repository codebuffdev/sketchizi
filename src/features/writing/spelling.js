// Which words of a line go to the spelling check. Names from code are not words: "htmlElement" is read as "html" and
// "element", and is only underlined when one of those is wrong. Pure, no DOM.

/** Right in notes about software, and not in the dictionary (or only in capitals). American spellings that code uses are fine everywhere. */
const KNOWN = new Set(`
  html css js jsx ts tsx json yaml yml xml svg dom api apis url urls uri http https sql cli gui ide sdk npm npx yarn pnpm webpack vite babel eslint
  react redux nextjs node nodejs vue angular svelte jquery tailwind bootstrap typescript javascript graphql grpc websocket websockets webhook webhooks
  python django flask fastapi numpy pandas pytorch tensorflow keras jupyter llm llms transformer transformers tokenizer tokenizers embedding embeddings
  java kotlin scala golang rust php laravel ruby nginx apache tomcat maven gradle hibernate junit postgres postgresql mysql mongodb mongo sqlite redis kafka rabbitmq
  docker dockerfile kubernetes kubectl k8s helm terraform ansible jenkins grafana prometheus aws gcp azure vercel netlify cloudflare localhost github gitlab bitbucket
  linux ubuntu debian macos ios android bash zsh sudo ssh ssl tls tcp udp dns dhcp nat vlan vlans ospf bgp icmp arp subnet subnets subnetting vpn cdn vpc
  async await const let var func fn args arg params param props prop config configs init impl elem elems attr attrs src href img btn nav div divs ul ol li
  bool boolean booleans int ints str char chars enum enums struct structs tuple tuples dict dicts regex regexes stdin stdout stderr printf println
  callback callbacks middleware frontend backend fullstack namespace namespaces hostname hostnames username usernames filename filenames timestamp timestamps
  localstorage classname classnames innerhtml classlist onclick onchange onsubmit usestate useeffect useref usememo usecallback
  mutex mutexes memoize memoized memoization debounce debounced throttle hashmap hashset linkedlist arraylist subarray subarrays substring substrings substr
  preorder inorder postorder dfs bfs lru lfu bst trie tries sharding idempotent idempotency deserialize deserialization refactor refactoring refactored codebase
  auth oauth jwt csrf cors xss ajax rest crud orm mvc spa ssr csr pwa ui ux ok todo todos repo repos env envs dev devs devops prod ci cd vs etc eg ie
  color colors colored center centered gray behavior behaviors favorite neighbor neighbors canceled
`.trim().split(/\s+/));

/** Of these, the ones nobody writes with a capital only because they come first. "Let", "Python" and "Usernames" do get one. */
const ALWAYS_SMALL = new Set(`html css js jsx ts tsx json yaml yml xml svg dom api apis url urls uri http https sql cli sdk npm npx pnpm webpack vite eslint nginx
  kubectl k8s aws gcp localhost macos ios zsh sudo ssh dns dhcp vpc async const var func fn args params stdin stdout stderr printf println src href img btn nav div
  divs ul ol li elem attr innerhtml classname classlist onclick onchange usestate useeffect useref dfs bfs jwt cors oauth env config init regex`.trim().split(/\s+/));
export const staysSmall = (word) => ALWAYS_SMALL.has(word);

/** More of them, from words/words.txt: only the checker's worker loads that list. */
const learned = new Set();
/** One word a line; one with a capital is a name, and only right with its capital. */
export function learnWords(text) {
  for (const line of text.split("\n")) if (line && line[0] !== "#") learned.add(line.trim());
}

const bare = (word) => word.toLowerCase().replace(/['’]s$/, "");
export const isKnownWord = (word) => KNOWN.has(bare(word)) || learned.has(bare(word));
const isName = (word) => learned.has(word.replace(/['’]s$/, ""));

const NAME = /[a-z][A-Z]|[A-Z]{2}[a-z]{2}|\w_\w/;
/** A name from code: camelCase, PascalCase with more than one part, snake_case. */
export const isCodeName = (word) => NAME.test(word);
/** Its parts: "HTMLElement" -> HTML, Element. */
export const partsOf = (word) => [...word.matchAll(/[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+/g)].map((match) => ({ text: match[0], at: match.index }));

/** Letters that are not a word to look up: short forms in a name, OSPF, h2. */
const skipped = (word, inName) => isKnownWord(word) || (!inName && isName(word)) || /\d/.test(word) || word === word.toUpperCase() || (inName && word.length <= 3);

/** An address, a path, a tag or a command, as far as it goes without a space. */
const isAddress = (chunk) => /:\/\/|[/\\@#]|^www\.|^--?\w/.test(chunk);
const TECHNICAL = /[._:=$<>{}[\]()]/;
/** "deploy" in "deploy.yaml", "size" in "size(": part of a piece of code. A full stop after the word is not. */
function insideCode(line, start, end) {
  const before = line[start - 1] || "", after = line[end] || "", next = line[end + 1] || "";
  return (before !== "(" && before !== "[" && TECHNICAL.test(before)) || after === "(" || (after !== ")" && after !== "]" && TECHNICAL.test(after) && /[^\s"')\]]/.test(next));
}

const blank = (text) => " ".repeat(text.length);

/**
 * What to look up for one line. `read` is the line without its Markdown code, tags and addresses; `text` is the line without its code names, as long as the line; `names` are the parts of
 * those names, one after the other, and `placeOf(start)` says where such a part is in the line.
 */
export function wordsToSpell(line, markdown = false) {
  const read = markdown ? line.replace(/(`+)[^`].*?\1|<[^>]*>|\$[^$]+\$|\]\([^)]*\)|(?<!\w)_+|_+(?!\w)/g, blank) : line;
  const parts = [];
  let names = "";
  const text = read.replace(/\S+/g, (chunk, start) => {
    if (isAddress(chunk.replace(/^["'“‘([{]+/, ""))) return blank(chunk);
    return chunk.replace(/[A-Za-z_][\w]*/g, (word, at) => {
      if (/\d/.test(word)) return blank(word);
      if (!isCodeName(word)) return word;
      partsOf(word).filter((part) => !skipped(part.text, true)).forEach((part) => {
        parts.push({ from: names.length, at: start + at + part.at });
        names += `${part.text} `;
      });
      return blank(word);
    });
  });
  return { read, text, names: names.trim(), placeOf: (from) => parts.find((part) => part.from === from)?.at ?? -1 };
}

export const SPELLING = "SpellCheck";
export const SPELLING_MESSAGE = "Is this spelled right?";

/** The misspelled words of a line. `look(text)` answers with the checker's findings `{ start, end, fixes }` in that text. */
export async function misspelled(line, markdown, look) {
  const { read, text, names, placeOf } = wordsToSpell(line, markdown);
  const found = [];
  const add = (start, end, fixes) => found.push({ start, end, kind: SPELLING, message: SPELLING_MESSAGE, fixes });
  if (/\p{L}{2}/u.test(text)) for (const { start, end, fixes } of await look(text)) if (!skipped(text.slice(start, end), false) && !insideCode(read, start, end)) add(start, end, fixes);
  if (names) for (const { start, end, fixes } of await look(names)) if (placeOf(start) >= 0) add(placeOf(start), placeOf(start) + end - start, fixes);
  return found.sort((one, two) => one.start - two.start);
}
