import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { newTextFontFamilyId, normalizeFontFamilyId, withAppFonts } from "../src/features/canvas/fontFamilyDefaults.js";
import { colorMarkdown, fontCss, parseInlineNodes } from "../src/features/markdown/markdownDocModel.js";
import { TEMPLATES } from "../src/features/design/templates/templateList.js";
import { templateDrawing } from "../src/features/design/templates/templateDrawings.js";
import { serializeDrawing, parseDrawing } from "../src/fileSystem.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const sources = (dir) => readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true }).flatMap((e) => (
  e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.jsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));

test("Excalifont and Handwritten cannot be the font of new text; saved text keeps them", () => {
  for (const id of [1, 5]) {
    assert.equal(newTextFontFamilyId(id), null);
    assert.equal(normalizeFontFamilyId(id), id);
  }
  for (const id of [4, 8, 21, 22]) assert.equal(newTextFontFamilyId(id), id);
  const saved = parseDrawing(serializeDrawing({ elements: [{ id: "t", type: "text", fontFamily: 5, text: "old" }], appState: { currentItemFontFamily: 5 }, files: {} }));
  assert.equal(saved.elements[0].fontFamily, 5);
  assert.equal(saved.appState.currentItemFontFamily, 4);
});

test("created texts and labels get an offered font", () => {
  const shape = { type: "rectangle" };
  const [plain, old, zed, label, ends, same] = withAppFonts([
    { type: "text", text: "a" }, { type: "text", text: "a", fontFamily: 1 }, { type: "text", text: "a", fontFamily: 22 },
    { type: "arrow", label: { text: "x", fontSize: 11 } }, { type: "arrow", start: { type: "text", text: "s" }, end: { id: "n" } }, shape,
  ]);
  assert.deepEqual([plain.fontFamily, old.fontFamily, zed.fontFamily], [4, 4, 22]);
  assert.deepEqual(label.label, { text: "x", fontSize: 11, fontFamily: 4 });
  assert.equal(ends.start.fontFamily, 4);
  assert.deepEqual(ends.end, { id: "n" });
  assert.equal(same, shape);
  for (const { id } of TEMPLATES) for (const el of templateDrawing(id).skeleton) for (const text of [el.type === "text" && el, el.label]) if (text) assert.equal(text.fontFamily, 4, id);
});

test("no source creates text in a removed font, or elements without the app's font wrapper", () => {
  for (const file of sources("src")) {
    const code = read(file);
    assert.doesNotMatch(code, /fontFamily: (?:1|5)\b/, file);
    if (!file.endsWith("canvas/convertElements.js")) assert.doesNotMatch(code, /import \{[^}]*convertToExcalidrawElements[^}]*\} from ["']@excalidraw\/excalidraw["']/, file);
  }
});

test("Markdown written in a removed font keeps its look", () => {
  const md = colorMarkdown("x", { ff: "handwritten" });
  assert.equal(parseInlineNodes(md)[0].ff, "handwritten");
  assert.match(fontCss("excalifont"), /Excalifont/);
});

test("Zed Mono ships with the app in italics only, with its licence", () => {
  const css = read("src/assets/fonts/zed-mono/zed-mono.css");
  const files = [...css.matchAll(/url\("\.\/([^"]+)"\)/g)].map((m) => m[1]);
  assert.equal(files.length, 12);
  for (const file of files) {
    assert.match(file, /italic\.woff2$/);
    assert.ok(existsSync(new URL(`../src/assets/fonts/zed-mono/${file}`, import.meta.url)), file);
  }
  assert.match(css, /font-style: normal;/); // upright text uses the italic letters too
  assert.match(read("src/assets/fonts/zed-mono/LICENSE.md"), /SIL Open Font License/);
  assert.match(read("src/main.jsx"), /zed-mono\/zed-mono\.css/);
});

test("IBM Plex Mono ships with the app: italic letters for the words set in it, upright ones for emphasis", () => {
  const css = read("src/assets/fonts/ibm-plex-mono/ibm-plex-mono.css");
  const faces = [...css.matchAll(/font-family: "([^"]+)"; font-style: (\w+);[^}]*?url\("\.\/([^"]+)"\)/g)];
  assert.equal(faces.length, 40);
  for (const [, family, , file] of faces) {
    assert.match(file, family === "IBM Plex Mono" ? /-italic\.woff2$/ : /-normal\.woff2$/);
    assert.ok(existsSync(new URL(`../src/assets/fonts/ibm-plex-mono/${file}`, import.meta.url)), file);
  }
  assert.match(read("src/assets/fonts/ibm-plex-mono/LICENSE.txt"), /SIL Open Font License/);
  assert.match(read("src/main.jsx"), /ibm-plex-mono\/ibm-plex-mono\.css/);
  assert.match(read("src/features/markdown/markdown-tab.css"), /--mdt-page: "IBM Plex Mono",/); // the page itself
  assert.match(read("src/features/markdown/MarkdownTab.jsx"), /@fontsource-variable\/inter\/wght\.css/);
  assert.match(read("src/features/markdown/markdownDocModel.js"), /PAGE_FONT = Object\.freeze\(\{ id: "default", label: "IBM Plex Mono"/);
});
