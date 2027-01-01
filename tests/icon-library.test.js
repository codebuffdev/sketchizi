import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { awsIcons } from "../src/awsArchitectureLibrary.js";
import { kubernetesIcons } from "../src/kubernetesArchitectureLibrary.js";
import { umlIcons } from "../src/umlLibrary.js";
import { mindMapIcons } from "../src/mindMapLibrary.js";
import { sketchIcons } from "../src/features/icon-library/sketch/sketchIconCatalog.js";
import { recolorSvgMonochrome } from "../src/features/icon-library/styling/svgRecolorEngine.js";
import { MORE_PACKS, PACK_TABS, awsShortName, basicIcons, buildPacks, eraserPack, gcpIcons, logoIcons, shapesOf } from "../src/features/icon-library/packs/iconPacks.js";
import { searchPacks } from "../src/features/icon-library/packs/searchPacks.js";
import { catalogKey, indexByKey, refreshStoredIcon } from "../src/features/icon-library/catalog/iconCatalog.js";
import { iconFile, iconNamesOf, withSize, wrapIconName } from "../src/features/icon-library/iconFile.js";
import { isStyleableIconData } from "../src/features/icon-library/styling/iconSourceRegistry.js";

const at = (path) => new URL(`../${path}`, import.meta.url);
const read = (path) => readFileSync(at(path), "utf8");
const json = (name) => JSON.parse(read(`src/features/icon-library/packs/${name}.json`));
const eraser = (name) => ({ id: name, name, iconName: name, source: "eraser", src: `/api/eraser-icon?name=${name}.svg` });
const packs = buildPacks({
  basic: basicIcons(json("basicPack")), logos: logoIcons(json("logoPack")), darkFiles: json("themeIcons"), gcp: gcpIcons(json("gcpPack")), aws: awsIcons, kubernetes: kubernetesIcons,
  uml: umlIcons, mindmaps: mindMapIcons, sketch: sketchIcons,
  eraser: ["azure-functions", "azure-virtual-machine", "gcp-cloud-run", "cisco-router", "oci-compute", "fabric-report", "d365-sales", "power-bi", "power-off", "openai", "load-balancer", "react", "user"].map(eraser),
});
const names = (id, count) => packs[id].slice(0, count).map((icon) => icon.name);
const leading = (query, options) => { const [group] = searchPacks(packs, query, options); return `${group.id}: ${group.icons[0].name}`; };

test("one row of packs; the rest is behind More", () => {
  assert.deepEqual(PACK_TABS.map((pack) => pack.label), ["All", "Basic", "Logos", "AWS", "Azure", "GCP", "K8s", "More"]);
  assert.deepEqual(MORE_PACKS.map((pack) => pack.label), ["System Design", "UML", "Mind maps", "Networking", "Hand-drawn", "Cisco", "Oracle Cloud", "Microsoft Fabric", "Dynamics 365"]);
});

test("every pack starts with the usual icons", () => {
  assert.deepEqual(names("basic", 5), ["User", "Database", "Server", "Cloud", "Lock"]);
  assert.deepEqual(names("logos", 5), ["React", "Docker", "Postgres", "Redis", "Kafka"]);
  assert.deepEqual(names("aws", 5), ["Lambda", "EC2", "S3", "RDS", "DynamoDB"]);
  assert.deepEqual(names("kubernetes", 3), ["Pod", "Deployment", "Service"]);
});

test("Eraser only fills in what the stored packs do not have", () => {
  assert.equal(eraserPack("azure-functions"), "azure");
  assert.equal(eraserPack("gcp-cloud-run"), null, "Google's own icons are stored in the app");
  assert.equal(eraserPack("openai"), "logos");
  assert.equal(eraserPack("load-balancer"), "basic");
  assert.equal(eraserPack("react"), null, "the color logo replaces it");
  assert.equal(eraserPack("power-off"), null);
  const openai = packs.logos.find((icon) => icon.name === "OpenAI");
  assert.equal(`${openai.source}:${openai.id}`, "eraser:openai", "saved and recent entries keep their key");
});

test("Google Cloud: the official icons, under the ids they had before", () => {
  assert.equal(packs.gcp.length, 223);
  assert.deepEqual(names("gcp", 6), ["Compute Engine", "Cloud Storage", "Cloud Run", "Cloud Functions", "GKE", "BigQuery"]);
  assert.equal(new Set(packs.gcp.map((icon) => icon.id)).size, 223);
  for (const icon of packs.gcp) assert.ok(existsSync(at(`public${icon.src}`)), icon.src);
  const stored = { id: "gcp-bigquery", source: "eraser", src: "/api/eraser-icon?name=gcp-bigquery.svg" };
  const today = refreshStoredIcon(stored, indexByKey([packs.gcp]));
  assert.equal(today.src, "/icon-packs/gcp/gcp-bigquery.svg", "saved and recent entries become today's icon");
  assert.equal(catalogKey(today), catalogKey(stored), "and keep their star");
  assert.equal(isStyleableIconData({ iconMetadata: { source: "gcp" } }), false);
  assert.equal(leading("gke"), "gcp: GKE");
  assert.equal(leading("google kubernetes engine"), "gcp: GKE");
});

test("every stored icon has its file, and every id is used once", () => {
  for (const icon of logoIcons(json("logoPack"))) assert.ok(existsSync(at(`public${icon.src}`)), icon.src);
  for (const id of ["basic", "logos", "aws"]) assert.equal(new Set(packs[id].map((icon) => icon.id)).size, packs[id].length, id);
  assert.match(read("public/icon-packs/LICENSES.txt"), /Lucide[\s\S]*Devicon[\s\S]*Simple Icons/);
});

test("the AWS list has no icon without a file", () => {
  for (const icon of packs.aws) assert.ok(existsSync(at(`public${icon.src}`)), icon.src);
});

test("AWS icons have the names people use; the full name still finds them", () => {
  for (const [full, short] of [["Amazon Simple Storage Service", "S3"], ["Amazon Simple Queue Service", "SQS"], ["AWS Lambda", "Lambda"], ["Amazon Virtual Private Cloud", "VPC"], ["Amazon Elastic Kubernetes Service", "EKS"], ["User 48 Light", "User"]]) {
    assert.equal(awsShortName(full), short);
  }
  assert.equal(leading("simple storage service"), "aws: S3");
});

test("one search over all packs: the best match first, whatever pack it is in", () => {
  assert.equal(leading("s3"), "aws: S3");
  assert.equal(leading("redis"), "logos: Redis");
  assert.equal(leading("user"), "basic: User");
  assert.equal(leading("lambda"), "aws: Lambda", "of two equal names, the one that stands further to the front");
  assert.equal(leading("pod"), "kubernetes: Pod");
  assert.equal(leading("c++"), "logos: C++");
  assert.equal(leading("c#"), "logos: C#");
  assert.equal(leading("user", { first: "kubernetes" }), "kubernetes: User", "the open pack leads");
});

test("a short query does not match inside words, and loose matches come last", () => {
  const groups = searchPacks(packs, "s3");
  assert.ok(!groups.some((group) => group.icons.some((icon) => icon.name === "CSS3")));
  assert.equal(groups.at(-1).label, "Similar");
  assert.equal(searchPacks(packs, "zzzz").length, 0);
});

test("color artwork keeps its colors on a dark canvas, line icons follow the theme", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"/>';
  const color = iconFile({}, svg);
  const line = iconFile({ dark: true }, svg);
  assert.equal(line.mimeType, "image/svg+xml");
  assert.equal(color.mimeType, "image/svg+xml;charset=utf-8");
  assert.notEqual(color.id, line.id, "an icon already in a drawing keeps its own file");
  for (const file of [color, line]) assert.match(file.dataURL, /^data:image\/svg\+xml;base64,/);
  assert.ok(packs.basic.every((icon) => icon.dark));
  assert.ok(!packs.logos.find((icon) => icon.name === "Redis").dark);
  assert.ok(packs.logos.find((icon) => icon.name === "GitHub").dark);
  assert.ok(packs.azure.find((icon) => icon.name === "Functions").dark);
});

test("an SVG with only a viewBox gets a size", () => {
  assert.equal(withSize('<svg viewBox="0 0 18 17"><path/></svg>'), '<svg width="128" height="128" viewBox="0 0 18 17"><path/></svg>');
  assert.equal(withSize('<svg width="1em" height="1em" viewBox="0 0 2 2"/>'), '<svg width="128" height="128" viewBox="0 0 2 2"/>');
  const sized = '<svg width="48px" height="48" viewBox="0 0 48 48"/>';
  assert.equal(withSize(sized), sized);
});

test("long names break between words", () => {
  assert.equal(wrapIconName("Application Load Balancer"), "Application\nLoad Balancer");
  assert.equal(wrapIconName("S3"), "S3");
});

test("an icon selected with its name counts as one icon", () => {
  const image = { id: "i", type: "image", groupIds: ["g"] };
  const name = { id: "n", type: "text", groupIds: ["g"], customData: { iconLabel: true } };
  assert.deepEqual(iconNamesOf([image, name]), [name]);
  assert.deepEqual(iconNamesOf([image]), []);
  assert.deepEqual(iconNamesOf([image, { ...name, groupIds: ["other"] }]), [], "another text is not its name");
  assert.deepEqual(iconNamesOf([image, { ...name, customData: {} }]), []);
  assert.deepEqual(iconNamesOf([name]), [], "a name selected on its own is a text");
});

test("basic icons and one-color logos can be recolored, color logos cannot", () => {
  assert.equal(isStyleableIconData({ iconMetadata: { source: "basic" } }), true);
  assert.equal(isStyleableIconData({ iconMetadata: { source: "logos", oneColor: true } }), true);
  assert.equal(isStyleableIconData({ iconMetadata: { source: "logos" } }), false);
});

test("the packs are downloaded when the library opens, not with the app", () => {
  assert.match(read("src/features/icon-library/packs/loadIconPacks.js"), /import\("\.\/basicPack\.json"\), import\("\.\/logoPack\.json"\)/);
  assert.doesNotMatch(read("src/App.jsx") + read("src/features/icon-library/useIconPacks.js"), /from ".*(awsArchitectureLibrary|Pack\.json)/);
});

test("the panel: a dialog beside the dock with search, close, saved and accessible icon buttons", () => {
  const panel = read("src/IconLibraryPanel.jsx");
  const css = read("src/styles/icon-library-panel.css");
  assert.match(panel, /aria-label="Icon Library" role="dialog" aria-modal="false"/);
  for (const label of ['aria-label="Search icons"', 'aria-label="Close icon library"', 'aria-label="Icon results"', "`Add ${icon.name} to canvas`", "`Save ${icon.name}`", "Insert starter mind map"]) assert.ok(panel.includes(label), label);
  assert.match(panel, /onError=\{handleArtworkError\}/);
  assert.match(css, /left: calc\(var\(--ch-edge, 14px\) \+ var\(--safe-left, 0px\) \+ 66px\);\s*width: 336px;/);
  assert.match(css, /\.icon-lib-grid \{[^}]*grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
});

test("no logo is drawn all in white: it would be invisible on a light canvas", () => {
  for (const { file, dark } of json("logoPack")) {
    if (dark) continue; // drawn (mostly) in black
    const paints = [...read(`public/icon-packs/logos/${file}.svg`).matchAll(/(?:fill|stroke|stop-color)[=:]\s*"?(#[0-9a-f]{3,6}|white)\b/gi)].map((m) => m[1].toLowerCase());
    assert.ok(!paints.length || paints.some((paint) => !["#fff", "#ffffff", "white"].includes(paint)), file);
  }
});

test("the Basic pack has the shapes, the usual ones first, most of them filled as well", () => {
  const shapes = shapesOf(packs.basic);
  const all = new Map(shapes.map((icon) => [icon.name, icon]));
  assert.deepEqual(shapes.slice(0, 8).map((icon) => icon.name), ["Rectangle", "Rounded Rectangle", "Square", "Circle", "Ellipse", "Triangle", "Triangle Right", "Star"]);
  for (const name of ["Trapezoid", "Heptagon", "Semicircle", "Ring", "Six Point Star", "Cube", "Star Filled", "Rectangle Filled"]) assert.ok(all.has(name), name);
  assert.equal(all.size, shapes.length, "every name once");
  assert.equal(all.get("Star").id, "lucide-star", "what was there keeps its id");
  assert.ok(shapes.every((icon) => icon.category === "Shapes" && !/NaN|undefined/.test(icon.src)));
  for (const query of ["rectangle", "triangle", "star", "hexagon"]) assert.equal(leading(query).toLowerCase(), `basic: ${query}`);
  const filled = decodeURIComponent(all.get("Star Filled").src.split(",")[1]);
  const red = recolorSvgMonochrome(filled, "#ff0000");
  assert.ok(red.ok); assert.ok(!red.svg.replace(/<(svg|g)[^>]*>/g, "").includes("#1e1e1e"));
  assert.match(red.svg, /<path[^>]*fill="#ff0000"/);
});
