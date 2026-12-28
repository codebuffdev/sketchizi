// Decides whether pasted clipboard content is source code. Code is kept out of the "active font": multi-line code
// becomes a fenced code block (monospace, no font runs) and a single line from a code editor becomes inline code.

import { codeBetweenTicks } from "./markdownBlocksModel.js";

const FENCE_RE = /^\s*(```|~~~)/m;
// A line that starts like Markdown structure (heading, list, quote, table row) means the text is prose, not code.
const MARKDOWN_LINE_RE = /^\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|\|.*\|\s*$)/;
const CODE_LINE_RE = new RegExp([
  String.raw`[{};]\s*$`,
  String.raw`^\s*(?:def|class|function|const|let|var|import|from|export|return|public|private|protected|static|async|await|package|using|namespace|func|fn|struct|enum|interface|try|catch|finally|elif|else|for|while|switch|case|if)\b[^.?!]*[({:;=]`,
  String.raw`^\s*#(?:include|define|pragma|import)\b`,
  String.raw`^\s*(?:@\w+|\$\s?\w+|<\/?[A-Za-z][\w-]*[^>]*>|\/\/|\/\*|\*\/|--\s)`,
  String.raw`=>|->\s*\w|::|\)\s*\{|\w\(.*\)\s*;?\s*$`,
  String.raw`^\s*(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH)\b.*\b(?:FROM|INTO|SET|TABLE|WHERE|AS)\b`,
].join("|"), "i");
const MONO_HTML_RE = /<pre[\s>]|font-family:[^;"']*(?:monospace|consolas|courier|menlo|jetbrains|fira code|source code pro|sf mono|cascadia)/i;

function safeJson(raw) {
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}

/**
 * @param {{ text: string, html?: string, vscode?: string }} clip  `vscode` is the clipboard's "vscode-editor-data" payload.
 * @returns {null | { multiline: boolean, lang: string, text?: string }}  null when the paste is ordinary text;
 *   `text` is the code when that is not all of the paste (it stood between single backticks).
 */
export function detectPastedCode({ text, html = "", vscode = "" } = {}) {
  const body = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!body.trim() || FENCE_RE.test(body)) return null; // already fenced: the Markdown parser makes the code block
  const ticked = codeBetweenTicks(body);
  if (ticked !== null) return { multiline: true, lang: "", text: ticked };
  const multiline = body.replace(/\n+$/, "").includes("\n");
  const editor = safeJson(vscode);
  const lang = typeof editor?.mode === "string" && !/^(plaintext|markdown)$/i.test(editor.mode) ? editor.mode.toLowerCase() : "";
  // A code editor says so itself; so does a <pre> or monospace run on the clipboard.
  if (editor && editor.mode !== "markdown") return { multiline, lang };
  if (html && MONO_HTML_RE.test(html)) return { multiline, lang };
  if (!multiline) return null; // one plain line is too ambiguous to call code
  const lines = body.split("\n").filter((l) => l.trim());
  if (lines.some((l) => MARKDOWN_LINE_RE.test(l))) return null;
  const hits = lines.filter((l) => CODE_LINE_RE.test(l) || /^(?:\t| {2,})\S/.test(l)).length;
  return lines.length >= 2 && hits / lines.length >= 0.5 ? { multiline: true, lang: "" } : null;
}

/** The Markdown for a fenced block around `text` (trailing blank lines dropped). */
export function fenceCode(text, lang = "") {
  const body = String(text ?? "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  return `\`\`\`${lang}\n${body}\n\`\`\``;
}

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/** HTML for one line of pasted code as inline code (what `execCommand("insertHTML")` receives). */
export const inlineCodeHtml = (text) => `<code spellcheck="false">${escapeHtml(String(text).trim())}</code>`;
