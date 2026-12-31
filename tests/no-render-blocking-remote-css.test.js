import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// A CSS @import of a remote stylesheet holds the first paint until that host answers. A slow
// fonts.googleapis.com used to keep the deployed app and the installed PWA blank for 15+ seconds.
function cssFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(full);
    return entry.name.endsWith(".css") ? [full] : [];
  });
}

test("app CSS never @imports a remote stylesheet", () => {
  const offenders = cssFiles("src").filter((file) => /@import\s+(url\()?\s*["']?https?:/i.test(fs.readFileSync(file, "utf8")));
  assert.deepEqual(offenders, []);
});

test("index.html has no render-blocking remote stylesheet", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.doesNotMatch(html, /<link[^>]+rel=["']stylesheet["'][^>]+href=["']https?:/i);
});

test("fonts the remote imports used to supply are bundled locally", () => {
  const main = fs.readFileSync("src/main.jsx", "utf8");
  for (const weight of ["kalam/300", "kalam/700", "jetbrains-mono/400", "jetbrains-mono/500", "jetbrains-mono/700"]) {
    assert.match(main, new RegExp(`import "@fontsource/${weight}\\.css";`));
  }
  assert.match(main, /import "\.\/assets\/fonts\/kalam\/kalam\.css";/); // Kalam 400
  const kalam = fs.readFileSync("src/assets/fonts/kalam/kalam.css", "utf8");
  for (const [, file] of kalam.matchAll(/url\("([^"]+)"\)/g)) assert.ok(fs.existsSync(file.startsWith("@") ? `node_modules/${file}` : `src/assets/fonts/kalam/${file}`), file);
});
