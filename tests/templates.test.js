import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { TEMPLATES, TEMPLATE_GROUPS, groupTemplates, listTemplates } from "../src/features/design/templates/templateList.js";
import { templateDrawing } from "../src/features/design/templates/templateDrawings.js";
import { DECISION, ROLES, decisionTotals, weekDates } from "../src/features/design/templates/planningBoards.js";
import { layoutDiagram } from "../src/features/devops/diagramLayout.js";
import { commonTable, gridDistances } from "../src/features/design/templates/dsaPatterns.js";
import { withSvgSize } from "../src/features/devops/diagramParts.js";

// Cards with arrows between them, not a board of words.
const isSystem = (id) => id !== "database" && templateDrawing(id).ties.length > 0 && templateDrawing(id).icons.length > 0;
const boxOf = (element) => [element.x, element.y, element.x + element.width, element.y + element.height];
const overlap = ([a, b, c, d], [e, f, g, h]) => a < g && e < c && b < h && f < d;

test("every template has its own id, a group and a drawing", () => {
  assert.equal(new Set(TEMPLATES.map((template) => template.id)).size, TEMPLATES.length);
  const groups = TEMPLATE_GROUPS.map(([id]) => id);
  for (const { id, group } of TEMPLATES) {
    assert.ok(groups.includes(group), id);
    assert.ok(templateDrawing(id).skeleton.length >= 10, id);
  }
  assert.equal(templateDrawing("nothing"), null);
  assert.equal(templateDrawing("toString"), null);
});

test("drawings are complete: placed shapes, arrows tied to shapes that exist, icons that exist", () => {
  for (const { id } of TEMPLATES) {
    const { skeleton, ties, icons, files } = templateDrawing(id);
    const ids = skeleton.map((element) => element.id).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length, `${id}: ids`);
    for (const element of skeleton) assert.ok(Number.isFinite(element.x) && Number.isFinite(element.y), `${id}: ${element.type}`);
    for (const tie of ties) assert.ok([tie.id, tie.from, tie.to].every((part) => ids.includes(part)), `${id}: ${tie.id}`);
    const known = new Set([...icons, ...files].map((file) => file.fileId || file.id));
    for (const element of skeleton) if (element.fileId) assert.ok(known.has(element.fileId), `${id}: ${element.fileId}`);
    for (const { src } of icons) if (!src.startsWith("data:")) assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), `${id}: ${src}`);
  }
});

test("in the systems no card lies on another one, and each is connected", () => {
  for (const { id } of TEMPLATES.filter((template) => isSystem(template.id))) {
    const { skeleton, ties } = templateDrawing(id);
    const cards = skeleton.filter((element) => element.type === "rectangle" && element.id);
    cards.forEach((card, index) => cards.slice(index + 1).forEach((other) => assert.ok(!overlap(boxOf(card), boxOf(other)), `${id}: ${card.id} on ${other.id}`)));
    for (const card of cards) assert.ok(ties.some((tie) => tie.from === card.id || tie.to === card.id), `${id}: ${card.id}`);
  }
});

test("drawings fit their card, which is twice as wide as high, so that they are not small in it", () => {
  for (const { id } of TEMPLATES) {
    const spots = templateDrawing(id).skeleton.flatMap((element) => (element.points ? element.points.map(([x, y]) => [element.x + x, element.y + y])
      : element.type === "text" ? [[element.x, element.y]] : [[element.x, element.y], [element.x + element.width, element.y + element.height]]));
    const size = (axis) => Math.max(...spots.map((spot) => spot[axis])) - Math.min(...spots.map((spot) => spot[axis]));
    const ratio = size(0) / size(1);
    assert.ok(ratio > 1.5 && ratio < 2.6, `${id}: ${ratio.toFixed(2)}`);
  }
});

test("cards with a row stand on shared lines, and arrows within a column run straight between neighbours", () => {
  const card = (id, column, row, height) => ({ id, column, row, height });
  const { cards } = layoutDiagram([{ id: "box", header: 80, cards: [card("a", 0, 0, 60), card("b", 0, 1, 100), card("c", 1, 0.5, 60)] }], [], { rowGap: 40 });
  const middle = (id) => cards.get(id).y + cards.get(id).height / 2;
  assert.equal(cards.get("b").y - cards.get("a").y - 60, 40);
  assert.equal(middle("c"), (middle("a") + middle("b")) / 2);
  for (const { id } of TEMPLATES.filter((template) => isSystem(template.id))) {
    const { skeleton, ties } = templateDrawing(id);
    const byId = new Map(skeleton.map((element) => [element.id, element]));
    for (const tie of ties) {
      const [from, to, arrow] = [tie.from, tie.to, tie.id].map((key) => byId.get(key));
      if (from.x !== to.x) continue;
      assert.equal(arrow.width, 0, tie.id);
      assert.ok(arrow.height >= 56 && arrow.height < 100, `${tie.id} passes another card`);
    }
  }
});

test("two of the same template have different ids", () => {
  const ids = (drawing) => drawing.skeleton.map((element) => element.id).filter(Boolean);
  for (const { id } of TEMPLATES) {
    const first = new Set(ids(templateDrawing(id)));
    assert.ok(ids(templateDrawing(id)).every((other) => !first.has(other)), id);
  }
});

test("system design has its own category, with the well-known questions in it", () => {
  assert.equal(TEMPLATE_GROUPS[0][1], "System design");
  const ids = TEMPLATES.filter((template) => template.group === "system-design").map((template) => template.id);
  assert.deepEqual(ids, ["design-interview", "estimates", "scale-up", "rate-limiter", "consistent-hashing", "key-value-store", "unique-id", "url-shortener", "web-crawler", "notification-system",
    "news-feed", "chat-app", "search-autocomplete", "video-upload", "file-sync", "nearby-places", "nearby-friends", "maps", "message-queue", "monitoring", "ad-clicks", "hotel-booking",
    "email-service", "object-storage", "leaderboard", "payment-system", "digital-wallet", "stock-exchange"]);
  const found = (query) => groupTemplates(TEMPLATES, { query }).flatMap((group) => group.templates.map((template) => template.id));
  for (const [query, id] of [["youtube", "video-upload"], ["snowflake", "unique-id"], ["s3", "object-storage"], ["google drive", "file-sync"], ["quadtree", "nearby-places"]]) assert.ok(found(query).includes(id), query);
});

test("the examples of the patterns are right", () => {
  assert.deepEqual(gridDistances(["..#", ".#.", "..."], [0, 0]), [[0, 1, null], [1, null, 5], [2, 3, 4]]);
  assert.equal(commonTable("PLANT", "PAINT")[5][5], 4);
  const count = (group) => TEMPLATES.filter((template) => template.group === group).length;
  assert.deepEqual(["dsa-patterns", "ai", "networking", "databases", "cloud", "planning"].map(count), [25, 17, 17, 17, 18, 19]);
});

test("the planning examples keep their own rules", () => {
  assert.deepEqual(decisionTotals(DECISION), [45, 41, 38]);
  for (const [task, ...letters] of ROLES) assert.equal(letters.filter((letter) => letter === "O").length, 1, task);
});

test("a week plan has the dates of its week, from Monday to Sunday", () => {
  for (const day of [28, 31]) assert.deepEqual(weekDates(new Date(2026, 11, day)), { days: ["28 Dec", "29 Dec", "30 Dec", "31 Dec", "1 Jan", "2 – 3 Jan"], whole: "28 Dec – 3 Jan 2027" });
  assert.equal(weekDates(new Date(2026, 11, 27, 23, 59)).whole, "21 – 27 Dec 2026", "Sunday is the last day");
  assert.equal(weekDates(new Date(2026, 11, 27), 1).whole, "28 Dec – 3 Jan 2027");
  assert.equal(weekDates(new Date(2026, 0, 28)).days[5], "31 Jan – 1 Feb");
});

test("search takes every word, in names, descriptions and keywords, and combines with the group", () => {
  const found = (options) => groupTemplates(TEMPLATES, options).flatMap((group) => group.templates.map((template) => template.id));
  assert.equal(found({}).length, TEMPLATES.length);
  assert.deepEqual(found({ query: "K8S" }), ["kubernetes"]);
  assert.deepEqual(found({ query: "erd" }), ["database"]);
  assert.deepEqual(found({ query: "system video" }), ["video-upload"]);
  assert.deepEqual(found({ query: "video", group: "planning" }), []);
  assert.ok(groupTemplates(TEMPLATES, { group: "planning" }).every((group) => group.id === "planning"));
});

test("templates saved on this device come first", () => {
  const before = globalThis.localStorage;
  const stored = JSON.stringify([{ id: "personal.1", name: "Mine", description: "My own", elements: [] }]);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: { getItem: () => stored } });
  try {
    assert.equal(listTemplates()[0].name, "Mine");
    assert.equal(groupTemplates(listTemplates())[0].label, "Your templates");
  } finally { Object.defineProperty(globalThis, "localStorage", { configurable: true, writable: true, value: before }); }
});

test("a picture with only a viewBox gets its size from it, any other stays as it is", () => {
  assert.equal(withSvgSize('<svg xmlns="x" viewBox="0 0 18 17.5"><g stroke-width="0"/></svg>'), '<svg width="18" height="17.5" xmlns="x" viewBox="0 0 18 17.5"><g stroke-width="0"/></svg>');
  for (const same of ['<svg width="32" height="32" viewBox="0 0 32 32"/>', "<svg/>"]) assert.equal(withSvgSize(same), same);
});
