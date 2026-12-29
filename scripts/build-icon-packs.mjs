// Builds the icon packs that are stored in the app:
//   public/icon-packs/logos/*.svg                   logos (Devicon in color, Simple Icons in their brand color)
//   src/features/icon-library/packs/basicPack.json  one-color icons (Lucide), as [name, markup, keywords]
//   src/features/icon-library/packs/logoPack.json   the list of logos
//   src/features/icon-library/packs/themeIcons.json AWS / Kubernetes files that are too dark for a dark page
//
// The three npm packages are only needed here, not by the app. Unpack them anywhere and run:
//   node scripts/build-icon-packs.mjs <lucide-static dir> <devicon dir> <simple-icons dir>
import { WHITE_LOGOS, inkWhiteLogo } from "./white-logos.mjs";
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { awsIcons } from "../src/awsArchitectureLibrary.js";
import { kubernetesIcons } from "../src/kubernetesArchitectureLibrary.js";

// Playwright comes from the machine, like in the browser smoke scripts; it is not a dependency of the app.
const { chromium } = createRequire(import.meta.url)("playwright");

const [lucideDir, deviconDir, simpleDir] = process.argv.slice(2);
if (!simpleDir) { console.error("Usage: node scripts/build-icon-packs.mjs <lucide-static> <devicon> <simple-icons>"); process.exit(1); }
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const packs = join(root, "src/features/icon-library/packs");
const logosDir = join(root, "public/icon-packs/logos");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const key = (value) => String(value).toLowerCase().replace(/[^a-z0-9+#]/g, "");
const MAX_LOGO_BYTES = 60_000;

/* ---- Basic: Lucide ---- */
const nodes = json(join(lucideDir, "icon-nodes.json"));
const tags = json(join(lucideDir, "tags.json"));
const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const basic = Object.keys(nodes).sort().map((name) => [
  name,
  nodes[name].map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${escape(v)}"`).join(" ")}/>`).join(""),
  (tags[name] || []).join("|"),
]);

/* ---- Logos: Devicon, then Simple Icons for the ones it does not have ---- */
const TITLES = json(join(packs, "logoTitles.json"));
const devicon = json(join(deviconDir, "devicon.json"));
const simple = json(join(simpleDir, "data/simple-icons.json"));
const simpleBySlug = new Map(simple.map((icon) => [icon.slug, icon]));
const simpleByTitle = new Map(simple.map((icon) => [key(icon.title), icon]));
const titleCase = (value) => value.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const withSize = (svg) => {
  const clean = svg.replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->/g, "").trim();
  return clean.replace(/<svg\b([^>]*)>/, (_, attrs) => {
    const width = /\swidth="([\d.]+)/.exec(attrs)?.[1]; const height = /\sheight="([\d.]+)/.exec(attrs)?.[1];
    const box = /viewBox="/.test(attrs) ? "" : ` viewBox="0 0 ${width || 128} ${height || 128}"`;
    const ns = /\sxmlns=/.test(attrs) ? "" : ' xmlns="http://www.w3.org/2000/svg"';
    return `<svg${ns}${attrs.replace(/\s(width|height)="[^"]*"/g, "")}${box} width="128" height="128">`;
  });
};
const unsafe = (svg) => /<script|<foreignObject|\son\w+=|href="(?!#|data:)/i.test(svg);

const logos = [];
const files = new Map();
const taken = new Set();
for (const entry of devicon) {
  const variants = entry.versions.svg;
  const svg = ["original", "plain", "original-wordmark", "plain-wordmark"].filter((v) => variants.includes(v))
    .map((v) => join(deviconDir, "icons", entry.name, `${entry.name}-${v}.svg`)).filter(existsSync)
    .map((path) => withSize(readFileSync(path, "utf8"))).find((text) => text.length <= MAX_LOGO_BYTES && !unsafe(text));
  if (!svg) { console.log("skipped", entry.name); continue; }
  const name = TITLES.devicon[entry.name] || simpleByTitle.get(key(entry.name))?.title || titleCase(entry.name);
  const aliases = [...new Set([entry.name, ...(entry.altnames || [])].map((v) => v.toLowerCase()).filter((v) => v !== name.toLowerCase()))];
  [entry.name, name, ...(entry.altnames || [])].forEach((v) => taken.add(key(v)));
  files.set(entry.name, svg);
  logos.push({ file: entry.name, name, aliases, tags: entry.tags.slice(0, 8).map((t) => t.toLowerCase()) });
}
for (const slug of TITLES.simple) {
  const icon = simpleBySlug.get(slug);
  if (!icon) { console.log("not in Simple Icons:", slug); continue; }
  if (taken.has(key(icon.title)) || files.has(slug)) continue;
  const path = readFileSync(join(simpleDir, "icons", `${slug}.svg`), "utf8").match(/<path d="([^"]+)"/)[1];
  files.set(slug, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="128" height="128"><path fill="#${icon.hex}" d="${path}"/></svg>`);
  logos.push({ file: slug, name: TITLES.names[slug] || icon.title, aliases: (icon.aliases?.aka || []).map((v) => v.toLowerCase()), tags: [], one: true });
}
for (const [name, svg] of files) files.set(name, inkWhiteLogo(name, svg));
for (const logo of logos) if (WHITE_LOGOS.has(logo.file)) logo.one = true; // one color: it can be changed
logos.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

/* ---- Which artwork disappears on a dark page? ---- */
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<canvas width=48 height=48></canvas>");
// Share of the drawn pixels that a dark page (#1d2127) hides.
const darkShare = (svg) => page.evaluate(async (text) => {
  const image = new Image(); image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  try { await image.decode(); } catch { return -1; }
  const ctx = document.querySelector("canvas").getContext("2d", { willReadFrequently: true });
  ctx.clearRect(0, 0, 48, 48); ctx.drawImage(image, 0, 0, 48, 48);
  const { data } = ctx.getImageData(0, 0, 48, 48);
  const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  let drawn = 0; let hidden = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    drawn += 1;
    const l = 0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2]);
    if ((Math.max(l, 0.0151) + 0.05) / (Math.min(l, 0.0151) + 0.05) < 1.9) hidden += 1;
  }
  return drawn ? hidden / drawn : -1;
}, svg);
const MOSTLY_DARK = 0.3;
for (const logo of logos) {
  const share = await darkShare(files.get(logo.file));
  if (share < 0) console.log("does not draw:", logo.file);
  if (share > MOSTLY_DARK) logo.dark = true;
}
const themeIcons = [];
for (const icon of [...awsIcons, ...kubernetesIcons]) {
  const path = join(root, "public", icon.src);
  if (!existsSync(path)) continue; // the "48 Dark" set of AWS was never stored; the library does not list it
  const share = await darkShare(readFileSync(path, "utf8"));
  if (share > MOSTLY_DARK) themeIcons.push(icon.src);
}
await browser.close();

/* ---- Write ---- */
rmSync(logosDir, { recursive: true, force: true });
mkdirSync(logosDir, { recursive: true });
for (const [name, svg] of files) writeFileSync(join(logosDir, `${name}.svg`), svg);
const lines = (list) => `[\n${list.map((item) => JSON.stringify(item)).join(",\n")}\n]\n`;
writeFileSync(join(packs, "basicPack.json"), lines(basic));
writeFileSync(join(packs, "logoPack.json"), lines(logos));
writeFileSync(join(packs, "themeIcons.json"), lines([...new Set(themeIcons)]));
const licence = (dir) => readFileSync(join(dir, readdirSync(dir).find((f) => /^LICENSE/i.test(f))), "utf8").trim();
writeFileSync(join(root, "public/icon-packs/LICENSES.txt"), [
  `Lucide (basic icons), https://lucide.dev\n\n${licence(lucideDir)}`,
  `Devicon (logos), https://devicon.dev\n\n${licence(deviconDir)}`,
  "Simple Icons (one-color logos), https://simpleicons.org\n\nCC0 1.0 Universal, https://creativecommons.org/publicdomain/zero/1.0/",
  "Google Cloud product icons (used unmodified), https://cloud.google.com/icons\n\nGoogle Cloud and its product icons are trademarks of Google LLC.",
  "Logos are trademarks of their owners.",
].join("\n\n----------------------------------------\n\n") + "\n");
console.log({ basic: basic.length, logos: logos.length, dark: logos.filter((l) => l.dark).length, themeIcons: themeIcons.length });
