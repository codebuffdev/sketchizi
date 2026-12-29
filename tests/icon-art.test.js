import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { splitIconArt, storedIconPaths } from "../scripts/vite-icon-art-plugin.mjs";
import { buildPrecacheLists } from "../scripts/vite-precache-plugin.mjs";
import { iconPicture, loadAllIconArt, loadIconPicture, packedIconSvg, registerIconArt } from "../src/features/icon-library/iconArt.js";

const root = fileURLToPath(new URL("..", import.meta.url));

test("every stored icon is in exactly one file; the first file has the start of every pack", async () => {
  const packs = await storedIconPaths(root);
  for (const [id, least] of [["logos", 800], ["aws", 700], ["gcp", 200], ["kubernetes", 30]]) assert.ok(packs[id].length >= least, id);
  const files = splitIconArt(packs);
  const all = files.flatMap((file) => file.paths);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(new Set(all), new Set(Object.values(packs).flat()));
  assert.equal(all.every((path) => existsSync(`${root}public${path}`)), true);
  assert.equal(files[0].name, "first");
  assert.equal(files[0].paths[0], packs.logos[0]);
  assert.ok(files.every((file) => file.paths.length <= 80));
});

test("the packed drawings are not downloaded by people who never open the library", () => {
  const lists = buildPrecacheLists({ "assets/icon-art-aws-1-abc.json": { type: "asset", source: "[]" }, "assets/b.js": { type: "chunk", code: "" } });
  assert.deepEqual(lists, { static: [], lazy: ["/assets/b.js"], onDemand: ["/assets/icon-art-aws-1-abc.json"] });
});

test("one download serves all icons of a file; a file that fails falls back to the single icons and is tried again", async (t) => {
  const asked = []; let broken = true;
  t.mock.method(globalThis, "fetch", async (url) => { asked.push(url); return url === "/bad" && broken ? new Response("", { status: 503 }) : Response.json(url === "/bad" ? ["<svg>c</svg>"] : ["<svg>a</svg>", "<svg>b</svg>"]); });
  assert.equal(iconPicture("/aws-icons/x.svg"), null, "the list of files is not in yet");
  registerIconArt([["/good", ["/a.svg", "/b.svg"]], ["/bad", ["/c.svg"]]]);
  assert.equal(iconPicture("/a.svg"), null, "on its way");
  assert.equal(iconPicture("/other.svg"), "/other.svg", "an icon in no file");
  assert.equal(iconPicture("/aws-icons/x.svg"), "/aws-icons/x.svg");
  await Promise.all([loadIconPicture("/a.svg"), loadIconPicture("/b.svg")]);
  assert.match(iconPicture("/a.svg"), /^blob:/);
  assert.equal(iconPicture("/a.svg"), iconPicture("/a.svg"));
  assert.equal(await packedIconSvg("/b.svg"), "<svg>b</svg>");
  assert.equal(await packedIconSvg("/other.svg"), null);
  assert.deepEqual(asked, ["/good"]);
  assert.equal(await packedIconSvg("/c.svg"), null);
  assert.equal(iconPicture("/c.svg"), "/c.svg");
  broken = false;
  await loadAllIconArt();
  assert.match(iconPicture("/c.svg"), /^blob:/);
  assert.deepEqual(asked, ["/good", "/bad", "/bad"]);
});
