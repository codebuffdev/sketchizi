// Syntax highlighting for fenced code blocks. Reuses the canvas Code Block tokenizer, so both surfaces agree on colours.
import { CODE_LANGUAGES, languageForFilename } from "../canvas/codeBlock/codeLanguages.js";
import { tokenizeCode } from "../canvas/codeBlock/codeTokenizer.js";

const ALIASES = Object.freeze({
  js: "javascript", jsx: "javascript", node: "javascript", mjs: "javascript", cjs: "javascript",
  ts: "typescript", tsx: "typescript",
  py: "python", python3: "python",
  sh: "bash", shell: "bash", zsh: "bash", console: "bash", terminal: "bash",
  yml: "yaml", htm: "html", xml: "html", svg: "html", jsonc: "json",
  postgres: "sql", postgresql: "sql", mysql: "sql", sqlite: "sql",
});

/** Fence info string (\"JS\", \"python\", \"yml\"...) -> tokenizer language id; \"plain\" when unknown. */
export function codeLanguageFor(lang) {
  const key = String(lang ?? "").trim().toLowerCase();
  if (!key || key === "mermaid") return "plain";
  if (ALIASES[key]) return ALIASES[key];
  if (CODE_LANGUAGES[key]) return key;
  return languageForFilename(`x.${key}`);
}

const OTHER_LANGUAGES = new Set("c cpp c++ cs csharp go golang rust rs kotlin kt swift php ruby rb scala dart lua perl r matlab markdown md mermaid dockerfile docker terraform hcl toml ini graphql diff powershell ps1 text txt plain plaintext".split(" "));
/** Is this word the name of a language, as in "```js"? */
export const isLanguageName = (word) => {
  const key = String(word ?? "").trim().toLowerCase();
  return OTHER_LANGUAGES.has(key) || Object.hasOwn(ALIASES, key) || Object.hasOwn(CODE_LANGUAGES, key);
};

/** One array of { text, type } tokens per line; concatenating a line's tokens reproduces the line exactly. */
export function highlightLines(code, lang) {
  return tokenizeCode(code, codeLanguageFor(lang));
}

/** Long snippets skip highlighting so typing stays instant. */
export const HIGHLIGHT_CHAR_LIMIT = 60000;
