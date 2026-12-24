import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { EDITOR_FONT_SIZE, editorGutter } from "../src/features/devops/studioEditor.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const sheets = ["src/features/docker-compose/ui/docker-compose-studio.css", "src/features/kubernetes-studio/ui/kubernetes-studio.css", "src/features/devops/devops-studio.css"];

test("both studios ship their fonts: Fira Code for YAML, Space Grotesk for the bars, Inter for the rest", () => {
  const entry = read("src/features/devops/StudioSwitch.jsx");
  for (const name of ["fira-code", "inter", "space-grotesk"]) {
    assert.match(entry, new RegExp(`import "@fontsource-variable/${name}"`));
    assert.ok(existsSync(new URL(`../node_modules/@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`, import.meta.url)));
  }
  for (const sheet of sheets) {
    const rules = read(sheet).replace(/--ds-(?:sans|mono):[^;]*;/g, "");
    assert.doesNotMatch(rules, /ui-monospace|Consolas|system-ui/, `${sheet} uses --ds-mono and --ds-sans`);
  }
});

test("YAML editors open at 17px, and the line numbers always fit", () => {
  assert.equal(EDITOR_FONT_SIZE, 17);
  for (const path of ["docker-compose/ui/DockerComposeStudio.jsx", "kubernetes-studio/ui/KubernetesStudio.jsx"]) assert.match(read(`src/features/${path}`), /useState\(EDITOR_FONT_SIZE\)/);
  for (const lines of [1, 99, 636, 12000]) for (const size of [10, 17, 20]) assert.ok(editorGutter(lines, size) >= String(lines).length * size * 0.6 + 16);
});

test("an empty list does not claim that a search found nothing", () => {
  assert.match(read("src/features/kubernetes-studio/ui/ResourceList.jsx"), /resources\.length > 0 && !\w+\.length && <p className="devops-none"/);
});
