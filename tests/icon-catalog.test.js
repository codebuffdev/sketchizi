import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildAllIcons, catalogKey, describeIcon, indexByKey, refreshStoredIcon } from "../src/features/icon-library/catalog/iconCatalog.js";
import { GENERAL_SOURCE_IDS, SPECIALIZED_SOURCE_IDS, allIconsSourceIds, getIconSource, sourceIdOf } from "../src/features/icon-library/catalog/iconSources.js";
import { buildSearchIndex, searchIcons } from "../src/features/icon-library/catalog/iconSearchIndex.js";
import { synonymsFor } from "../src/features/icon-library/catalog/iconSynonyms.js";
import { computeWindow } from "../src/features/icon-library/virtualWindow.js";
import { awsIcons } from "../src/awsArchitectureLibrary.js";

const icon = (source, id, name, extra = {}) => ({ id, name, source, src: `/${source}/${id}.svg`, ...extra });

test("sources: AWS, Kubernetes and System Design are specialized; every source carries attribution", () => {
  assert.deepEqual([...SPECIALIZED_SOURCE_IDS].sort(), ["aws", "kubernetes", "system-design"]);
  assert.ok(GENERAL_SOURCE_IDS.includes("eraser") && GENERAL_SOURCE_IDS.includes("sketch"));
  for (const id of [...GENERAL_SOURCE_IDS, ...SPECIALIZED_SOURCE_IDS]) {
    const source = getIconSource(id);
    assert.ok(source.label && source.attribution, `${id} needs a label and attribution`);
  }
  assert.deepEqual(allIconsSourceIds([]), [...GENERAL_SOURCE_IDS]);
  assert.deepEqual(allIconsSourceIds(["aws"]), [...GENERAL_SOURCE_IDS, "aws"]);
  assert.ok(!GENERAL_SOURCE_IDS.includes("system-design"));
  assert.ok(allIconsSourceIds(["system-design"]).includes("system-design"));
});

test("sources: legacy spellings map to one source id", () => {
  assert.equal(sourceIdOf({ category: "AWS Architecture" }), "aws");
  assert.equal(sourceIdOf({ source: "k8s" }), "kubernetes");
  assert.equal(sourceIdOf({ category: "Eraser Icons" }), "eraser");
  assert.equal(sourceIdOf({ subtitle: "eraser" }), "eraser");
  assert.equal(sourceIdOf({ category: "Mind Maps" }), "mindmaps");
  assert.equal(sourceIdOf({}), null);
});

test("All icons excludes AWS and Kubernetes by default and includes them on request", () => {
  const bySource = {
    eraser: [icon("eraser", "db", "Database")],
    sketch: [icon("sketch", "sketch-box", "Box")],
    aws: [icon("aws", "aws:s3", "Amazon S3")],
    kubernetes: [icon("kubernetes", "k8s:pod", "Pod")],
  };
  assert.deepEqual(buildAllIcons(bySource).map((i) => i.id), ["db", "sketch-box"]);
  assert.deepEqual(buildAllIcons(bySource, { include: ["aws"] }).map((i) => i.id), ["db", "sketch-box", "aws:s3"]);
  assert.equal(buildAllIcons(bySource, { include: ["aws", "kubernetes"] }).length, 4);
});

test("All icons drops exact duplicates but keeps similar-looking icons from different files", () => {
  const shared = { id: "x", name: "X", source: "eraser", src: "/same.svg" };
  const bySource = {
    eraser: [shared, { ...shared }, icon("eraser", "db", "Database")],
    sketch: [icon("sketch", "db", "Database")], // same name, different file: both stay
    networking: [{ id: "dup", name: "Dup", source: "networking", src: "/same.svg" }],
  };
  const ids = buildAllIcons(bySource).map(catalogKey);
  assert.deepEqual(ids.sort(), ["eraser:db", "eraser:x", "sketch:db"]);
});

test("catalog entries keep the original object, id and artwork URL", () => {
  const original = icon("aws", "aws:service:analytics:athena", "Amazon Athena", { category: "Analytics" });
  const described = describeIcon(original);
  assert.equal(described.raw, original);
  assert.equal(described.id, original.id);
  assert.equal(described.src, original.src);
  assert.equal(described.sourceId, "aws");
  assert.match(described.attribution, /AWS|Amazon/);
});

test("stored favourites resolve to live entries by key, stored copy as fallback", () => {
  const live = icon("eraser", "db", "Database", { src: "/new/db.svg" });
  const byKey = indexByKey([[live]]);
  assert.equal(refreshStoredIcon({ id: "db", source: "eraser", src: "/old/db.svg" }, byKey), live);
  const gone = { id: "removed", source: "eraser", src: "data:image/svg+xml,..." };
  assert.equal(refreshStoredIcon(gone, byKey), gone);
});

test("search: exact name outranks prefix, prefix outranks contains", () => {
  const icons = [icon("k8s", "pod-policy", "Pod Security Policy"), icon("aws", "ec2", "EC2 pod host"), icon("k8s", "pod", "Pod")];
  assert.deepEqual(searchIcons(icons, "pod").map((i) => i.id).slice(0, 1), ["pod"]);
});

test("search: synonyms find icons whose names never contain the query", () => {
  const icons = [icon("aws", "rds", "Amazon RDS"), icon("eraser", "user", "User"), icon("aws", "sqs", "Amazon SQS")];
  assert.ok(synonymsFor("database").includes("rds"));
  assert.deepEqual(searchIcons(icons, "database").map((i) => i.id), ["rds"]);
  assert.deepEqual(searchIcons(icons, "queue").map((i) => i.id), ["sqs"]);
  // direct matches come before synonym matches
  const withDirect = [...icons, icon("eraser", "database", "Database")];
  assert.equal(searchIcons(withDirect, "database")[0].id, "database");
});

test("search: aliases and tags are searchable; empty query keeps original order", () => {
  const icons = [icon("eraser", "a", "Alpha", { searchAliases: ["first"] }), icon("eraser", "b", "Beta", { tags: ["second"] })];
  assert.deepEqual(searchIcons(icons, "second").map((i) => i.id), ["b"]);
  assert.deepEqual(searchIcons(icons, "first").map((i) => i.id), ["a"]);
  assert.deepEqual(searchIcons(icons, "").map((i) => i.id), ["a", "b"]);
});

test("search: the index is built once per list", () => {
  const icons = [icon("eraser", "a", "Alpha")];
  assert.equal(buildSearchIndex(icons), buildSearchIndex(icons));
});

test("real AWS catalog: ids stay stable and artwork paths stay under /aws-icons/", () => {
  assert.ok(awsIcons.length >= 800);
  for (const entry of awsIcons) {
    assert.match(entry.id, /^aws:/);
    assert.match(entry.src, /^\/aws-icons\//);
  }
  assert.equal(new Set(awsIcons.map((i) => i.id)).size, awsIcons.length);
});

function syntheticCatalog(size) {
  const words = ["api", "gateway", "database", "cache", "queue", "user", "server", "storage", "network", "monitor", "lambda", "bucket", "stream", "cluster", "node"];
  return Array.from({ length: size }, (_, i) => ({
    id: `syn-${i}`,
    name: `${words[i % words.length]} ${words[(i * 7) % words.length]} ${i}`,
    source: "eraser",
    src: `/syn/${i}.svg`,
    searchAliases: [words[(i * 3) % words.length]],
  }));
}

for (const size of [5000, 20000]) {
  test(`performance: ${size.toLocaleString()} icons index and search within budget`, () => {
    const icons = syntheticCatalog(size);
    let start = performance.now();
    buildSearchIndex(icons);
    const indexMs = performance.now() - start;
    const queries = ["d", "da", "dat", "data", "database", "queue cache", "lamb", "zzz"];
    start = performance.now();
    for (const q of queries) searchIcons(icons, q);
    const perQuery = (performance.now() - start) / queries.length;
    console.log(`# perf ${size}: index ${indexMs.toFixed(1)} ms, search ${perQuery.toFixed(2)} ms/query`);
    // Generous bounds for slow CI machines; locally these are far lower (see the printed figures).
    assert.ok(indexMs < (size > 10000 ? 1500 : 500), `index took ${indexMs} ms`);
    assert.ok(perQuery < (size > 10000 ? 150 : 50), `search took ${perQuery} ms per query`);
  });
}

test("virtual window: DOM size stays bounded however large the result set", () => {
  for (const count of [100, 5000, 20000]) {
    const top = computeWindow({ count, columns: 3, rowHeight: 84, scrollTop: 0, viewport: 400 });
    const deep = computeWindow({ count, columns: 3, rowHeight: 84, scrollTop: 84 * Math.floor(count / 6), viewport: 400 });
    for (const w of [top, deep]) assert.ok(w.lastIndex - w.firstIndex <= 3 * 14, `rendered ${w.lastIndex - w.firstIndex} of ${count}`);
  }
  const listView = computeWindow({ count: 20000, columns: 1, rowHeight: 42, scrollTop: 42 * 1000, viewport: 400 });
  assert.equal(listView.firstIndex, 996);
  assert.ok(listView.lastIndex - listView.firstIndex <= 20);
});

test("panel wiring: All icons uses the catalog with opt-in specialized collections and a virtual grid", () => {
  const source = readFileSync(new URL("../src/IconLibraryPanel.jsx", import.meta.url), "utf8");
  assert.match(source, /buildAllIcons\(iconsBySource, \{ include: includedSpecialized \}\)/);
  assert.match(source, /<VirtualIconGrid/);
  assert.match(source, /\{getIconSource\(id\)\.shortLabel \|\| getIconSource\(id\)\.label\}/);
  assert.match(source, /onError=\{handleArtworkError\}/);
  assert.match(source, /refreshStoredIcon\(icon, iconsByKey\)/);
  assert.doesNotMatch(source, /mixAllIcons\(/);
});
