import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("document metadata uses the unified Sketchizi brand", () => {
  const html = read("../index.html");
  assert.match(html, /<title>Sketchizi — Free Online Diagram &amp; Architecture Designer<\/title>/);
  assert.match(html, /href="\/sketchizi-icon\.svg"/);
  assert.match(html, /content="#0b0f17"/);
  assert.match(html, /sketchizi-icon\.svg/);
});

test("PWA manifest uses the unified dark brand theme and scalable icon", () => {
  const manifest = JSON.parse(read("../public/manifest.webmanifest"));
  assert.equal(manifest.theme_color, "#0b0f17");
  assert.equal(manifest.background_color, "#0b0f17");
  assert.ok(manifest.icons.some((icon) => icon.src === "/sketchizi-icon.svg" && icon.type === "image/svg+xml"));
});

test("canvas menu retains its hamburger; the brand mark appears only in the title-bar brand block; both studios use the mark", () => {
  const header = read("../src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /M4 6h16M4 12h16M4 18h16/);
  // The installed-app title bar shows "[logo] Sketchizi" next to the menu button (hidden outside window-controls-overlay mode).
  assert.match(header, /className="desktop-app-titlebar-brand"[\s\S]*?src="\/sketchizi-icon\.svg"/);
  assert.equal(header.match(/sketchizi-icon\.svg/g).length, 1, "the mark is used once, inside the brand block");
  assert.match(read("../src/features/kubernetes-studio/ui/KubernetesStudio.jsx"), /src="\/sketchizi-icon\.svg"/);
  assert.match(read("../src/features/docker-compose/ui/DockerComposeStudio.jsx"), /src="\/sketchizi-icon\.svg"/);
});

test("logo, icon and favicon SVGs embed the Sketchizi artwork", () => {
  assert.match(read("../public/sketchizi-logo.svg"), /Sketchizi/);
  assert.match(read("../public/sketchizi-icon.svg"), /<image [^>]*data:image\/png;base64,/);
});

test("app icons are generated from the Sketchizi logo: every size exists, square, and the favicon is multi-size", async () => {
  const { statSync } = await import("node:fs");
  const png = (path) => {
    const buf = readFileSync(new URL(path, import.meta.url));
    assert.equal(buf.subarray(1, 4).toString(), "PNG", `${path} is not a PNG`);
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  };
  for (const size of [48, 96, 128, 192, 256, 512, 1024]) {
    assert.deepEqual(png(`../public/sketchizi-icon-${size}.png`), { width: size, height: size });
  }
  assert.deepEqual(png("../public/sketchizi-icon-maskable-512.png"), { width: 512, height: 512 });
  assert.deepEqual(png("../public/apple-touch-icon.png"), { width: 180, height: 180 });
  assert.deepEqual(png("../public/favicon-16.png"), { width: 16, height: 16 });
  assert.deepEqual(png("../public/favicon-32.png"), { width: 32, height: 32 });
  const ico = readFileSync(new URL("../public/favicon.ico", import.meta.url));
  assert.equal(ico.readUInt16LE(2), 1, "favicon.ico must be an ICO file");
  assert.ok(ico.readUInt16LE(4) >= 4, "favicon.ico should carry several sizes");
  assert.ok(statSync(new URL("../scripts/brand/sketchizi-logo-source.png", import.meta.url)).size > 10000, "source logo is kept for regeneration");
});

test("icon references are cache-busted and the iOS home-screen icon is wired", () => {
  const html = read("../index.html");
  assert.match(html, /rel="apple-touch-icon"[^>]*href="\/apple-touch-icon\.png\?v=gold-s-4"/);
  assert.doesNotMatch(html, /sketchizi-icon-192\.png/);
  const manifest = read("../public/manifest.webmanifest");
  assert.doesNotMatch(manifest, /gold-s-2/);
  assert.match(read("../public/service-worker.js"), /"\/apple-touch-icon\.png"/);
});
