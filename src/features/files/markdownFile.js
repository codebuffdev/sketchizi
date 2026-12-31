const MARKDOWN = /\.(md|markdown)$/i;
export const isMarkdownFile = (name) => MARKDOWN.test(String(name || ""));
export const markdownTabName = (name) => String(name || "").replace(MARKDOWN, "").trim() || undefined;
/** The text as a page keeps it: without the invisible mark and the line ends Windows adds. */
export const cleanMarkdown = (text) => String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
