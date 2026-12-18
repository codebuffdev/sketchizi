// Language icon for the Markdown code block header (sits left of the file name: Test.java, index.html ...).
// Self-contained inline SVGs, no icon package: crisp at 14px, brand colours that read on both the dark and light
// code-block backgrounds. Unknown languages fall back to the generic file glyph (the previous icon).
import { fileExtension } from "../canvas/codeBlock/codeLanguages.js";

/** Fence info strings and file extensions -> icon key. */
const ALIASES = Object.freeze({
  js: "javascript", jsx: "javascript", node: "javascript", nodejs: "javascript", mjs: "javascript", cjs: "javascript",
  ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript",
  py: "python", python3: "python",
  sh: "bash", shell: "bash", zsh: "bash", console: "bash", terminal: "bash",
  yml: "yaml",
  htm: "html", svg: "html",
  jsonc: "json",
  postgres: "sql", postgresql: "sql", mysql: "sql", sqlite: "sql",
  golang: "go",
  rs: "rust",
  "c++": "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", h: "c",
  "c#": "csharp", cs: "csharp",
  rb: "ruby",
  kt: "kotlin", kts: "kotlin",
  md: "markdown",
});

/** Letter badges: [background, text colour, label]. */
const BADGES = Object.freeze({
  typescript: ["#3178c6", "#ffffff", "TS"],
  javascript: ["#f7df1e", "#1f1f1f", "JS"],
  python: ["#3776ab", "#ffd43b", "PY"],
  yaml: ["#cb171e", "#ffffff", "YML"],
  go: ["#00add8", "#ffffff", "GO"],
  rust: ["#b7410e", "#ffffff", "RS"],
  c: ["#5c6bc0", "#ffffff", "C"],
  cpp: ["#00599c", "#ffffff", "C++"],
  csharp: ["#68217a", "#ffffff", "C#"],
  php: ["#777bb4", "#ffffff", "PHP"],
  ruby: ["#cc342d", "#ffffff", "RB"],
  kotlin: ["#7f52ff", "#ffffff", "KT"],
  swift: ["#f05138", "#ffffff", "SW"],
  markdown: ["#64748b", "#ffffff", "MD"],
});

/** Icon key for a fence language, falling back to the file name's extension; "" when nothing matches. */
export function codeIconKey(lang, filename) {
  const candidates = [String(lang ?? "").trim().toLowerCase(), fileExtension(filename)];
  for (const raw of candidates) {
    if (!raw) continue;
    const key = ALIASES[raw] || raw;
    if (BADGES[key] || GLYPHS[key]) return key;
  }
  return "";
}

const stroke = { fill: "none", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" };

/** Drawn glyphs (viewBox 0 0 16 16) for languages whose mark is a picture rather than letters. */
const GLYPHS = Object.freeze({
  // coffee cup with steam
  java: (
    <g {...stroke}>
      <path d="M5.4 1.6c-.9 1 .9 1.6 0 2.7M8.4 1.6c-.9 1 .9 1.6 0 2.7" stroke="#e76f00" />
      <path d="M2.8 6.6h8v2.7a3 3 0 0 1-3 3h-2a3 3 0 0 1-3-3V6.6Z" stroke="#f89820" />
      <path d="M10.8 7.4h.8a1.5 1.5 0 0 1 0 3h-1" stroke="#f89820" />
      <path d="M2.2 14.2h9.2" stroke="#e76f00" />
    </g>
  ),
  // curly braces
  json: (
    <g {...stroke} stroke="#d4a72c">
      <path d="M6 2.5C4.6 2.5 4.4 3.4 4.4 4.4v1.4c0 1-.6 1.8-1.7 2.2 1.1.4 1.7 1.2 1.7 2.2v1.4c0 1 .2 1.9 1.6 1.9" />
      <path d="M10 2.5c1.4 0 1.6.9 1.6 1.9v1.4c0 1 .6 1.8 1.7 2.2-1.1.4-1.7 1.2-1.7 2.2v1.4c0 1-.2 1.9-1.6 1.9" />
    </g>
  ),
  // database cylinder
  sql: (
    <g {...stroke} stroke="#2aa5b8">
      <ellipse cx="8" cy="3.8" rx="4.8" ry="1.9" />
      <path d="M3.2 3.8v8.4c0 1 2.1 1.9 4.8 1.9s4.8-.9 4.8-1.9V3.8" />
      <path d="M3.2 8c0 1 2.1 1.9 4.8 1.9s4.8-.9 4.8-1.9" />
    </g>
  ),
  // terminal prompt
  bash: (
    <g {...stroke}>
      <rect x="1.6" y="2.6" width="12.8" height="10.8" rx="2" stroke="#4eaa25" />
      <path d="m4.6 6.2 2.2 1.8-2.2 1.8M8.4 10h3" stroke="#4eaa25" />
    </g>
  ),
  // < / >
  html: (
    <g {...stroke} stroke="#e44d26">
      <path d="m5.2 4.6-3.4 3.4 3.4 3.4M10.8 4.6l3.4 3.4-3.4 3.4" />
      <path d="m9 3 -2 10" />
    </g>
  ),
  // stylesheet braces with a hash
  css: (
    <g {...stroke} stroke="#2f7de1">
      <path d="M6.2 2.2 5.2 13.8M10.8 2.2l-1 11.6M3 5.8h10.4M2.6 10.2H13" />
    </g>
  ),
});

function GenericFileIcon() {
  return <path d="M5.5 2.75h6.25L15.5 6.5v10a.75.75 0 0 1-.75.75h-9.25a.75.75 0 0 1-.75-.75v-13a.75.75 0 0 1 .75-.75Z" />;
}

/**
 * Header icon of a code block. `lang` is the fence language, `filename` the optional title; the language wins, the
 * file extension is the fallback. Unknown / plain text keeps the generic file glyph.
 */
export default function CodeLangIcon({ lang, filename, size = 14 }) {
  const key = codeIconKey(lang, filename);
  if (!key) {
    return (
      <svg viewBox="0 0 20 20" width={size - 1} height={size - 1} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
        <GenericFileIcon />
        <path d="M11.5 2.75V6.5h4" />
      </svg>
    );
  }
  const badge = BADGES[key];
  return (
    <svg className="mdt-lang-icon" data-lang={key} viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" focusable="false">
      {badge ? (
        <>
          <rect x="0.5" y="0.5" width="15" height="15" rx="3.2" fill={badge[0]} />
          <text
            x="8" y="8" textAnchor="middle" dominantBaseline="central" fill={badge[1]}
            fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" fontWeight="800"
            fontSize={badge[2].length === 1 ? 10.5 : badge[2].length === 2 ? 8 : 6}
          >{badge[2]}</text>
        </>
      ) : GLYPHS[key]}
    </svg>
  );
}
