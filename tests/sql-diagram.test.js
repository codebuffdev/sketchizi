import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildSqlScene, isJoinTable, planSqlColumns, tableRows } from "../src/features/sql-studio/sqlDiagramScene.js";
import { checkSqlSchema } from "../src/features/sql-studio/sqlFindings.js";
import { parseSqlSchema } from "../src/features/sql-studio/sqlSchema.js";
import { SQL_STARTER } from "../src/features/sql-studio/sqlStarter.js";
import { describeLink } from "../src/features/sql-studio/sqlWords.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const shop = parseSqlSchema(SQL_STARTER);
const inside = (point, rect) => point[0] > rect.x + 1 && point[0] < rect.x + rect.width - 1 && point[1] > rect.y + 1 && point[1] < rect.y + rect.height - 1;
/** No card lies on another, and no arrow runs through a card. */
function assertReadable({ skeleton }) {
  const cards = skeleton.filter((element) => element.type === "rectangle" && element.id);
  cards.forEach((a, i) => cards.slice(i + 1).forEach((b) => assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.id} on ${b.id}`)));
  skeleton.filter((element) => element.type === "arrow").forEach((arrow) => {
    const points = arrow.points.map(([x, y]) => [arrow.x + x, arrow.y + y]);
    points.slice(1).forEach((end, i) => {
      for (let t = 0; t <= 1; t += 0.02) {
        const point = [points[i][0] + (end[0] - points[i][0]) * t, points[i][1] + (end[1] - points[i][1]) * t];
        assert.ok(!cards.some((card) => inside(point, card)), `${arrow.id} runs through a table`);
      }
    });
  });
}

test("the example is correct SQL and shows every kind of link", () => {
  assert.deepEqual(checkSqlSchema(shop), []);
  assert.equal(shop.tables.length, 7);
  assert.ok(isJoinTable(shop, shop.tables.find((table) => table.id === "order_items")));
  assert.ok(shop.links.some((link) => link.single) && shop.links.some((link) => link.optional) && shop.links.some((link) => link.from === link.to));
});

test("a table stands right of the ones it points to", () => {
  const columns = planSqlColumns(shop, new Map(shop.tables.map((table) => [table.id, 200])));
  shop.links.filter((link) => link.from !== link.to).forEach((link) => assert.ok(columns.get(link.from) > columns.get(link.to), `${link.from} → ${link.to}`));
  const circle = parseSqlSchema("CREATE TABLE a (id int PRIMARY KEY, b_id int REFERENCES b(id)); CREATE TABLE b (id int PRIMARY KEY, a_id int REFERENCES a(id)); CREATE TABLE alone (id int PRIMARY KEY);");
  const placed = planSqlColumns(circle, new Map([["a", 100], ["b", 100], ["alone", 100]]));
  assert.notEqual(placed.get("a"), placed.get("b"));
  assert.equal(placed.get("alone"), null);
  assertReadable(buildSqlScene(circle));
});

test("each arrow starts at the row of its column and ends at the row it points to", () => {
  const { skeleton, ties } = buildSqlScene(shop);
  assertReadable({ skeleton });
  const arrows = skeleton.filter((element) => element.type === "arrow");
  assert.equal(arrows.length, shop.links.length);
  assert.equal(ties.length, shop.links.length - 1, "the loop of a table to itself is grouped with it instead");
  const loop = arrows.find((arrow) => arrow.id.includes("-own-"));
  assert.ok(loop.groupIds.length);
  const ids = new Set(skeleton.map((element) => element.id));
  ties.forEach((tie) => assert.ok(ids.has(tie.id) && ids.has(tie.from) && ids.has(tie.to)));
  // Two keys of one table leave from two rows.
  const items = ties.filter((tie) => skeleton.find((element) => element.id === tie.from)?.height && ties.filter((other) => other.from === tie.from).length === 2);
  const starts = new Set(items.map((tie) => { const arrow = arrows.find((item) => item.id === tie.id); return `${tie.from}:${arrow.y}`; }));
  assert.equal(starts.size, items.length);
  assert.ok(arrows.some((arrow) => arrow.startArrowhead === "cardinality_one") && arrows.some((arrow) => arrow.startArrowhead === "cardinality_many"));
  arrows.forEach((arrow) => assert.equal(arrow.strokeStyle === "dashed", arrow.endArrowhead === "cardinality_zero_or_one"));
});

test("a wide table shows its first columns and every key", () => {
  const schema = parseSqlSchema(`CREATE TABLE b (id int PRIMARY KEY); CREATE TABLE wide (id int PRIMARY KEY, ${Array.from({ length: 30 }, (_, i) => `c${i} text`).join(", ")}, b_id int REFERENCES b(id));`);
  const { rows, hidden } = tableRows(schema, schema.tables[1]);
  assert.equal(rows.length + hidden, 32);
  assert.ok(rows.length <= 16);
  assert.deepEqual(rows[rows.length - 1], { name: "b_id", type: "int ?", keys: ["FK"] });
});

test("a large schema, several schemas and an empty one can all be drawn", () => {
  const many = Array.from({ length: 60 }, (_, i) => `CREATE TABLE t${i} (id int PRIMARY KEY, ${i ? `p_id int NOT NULL REFERENCES t${Math.floor((i - 1) / 6)}(id), first_id int REFERENCES t0(id),` : ""} name text);`).join("\n");
  assertReadable(buildSqlScene(parseSqlSchema(many)));
  const two = buildSqlScene(parseSqlSchema("CREATE TABLE auth.users (id int PRIMARY KEY); CREATE TABLE shop.orders (id int PRIMARY KEY, user_id int REFERENCES auth.users(id));"));
  assertReadable(two);
  assert.equal(two.skeleton.filter((element) => element.type === "rectangle" && !element.id).length, 2, "a box for each schema");
  assert.ok(buildSqlScene(parseSqlSchema("")).skeleton);
  assert.ok(buildSqlScene(parseSqlSchema("CREATE TABLE copy AS SELECT * FROM a;")).skeleton.length > 2);
});

test("a link is explained in plain words", () => {
  const link = { from: "orders", to: "users", single: false, optional: false, onDelete: "CASCADE" };
  assert.equal(describeLink(link), "Each row of orders belongs to one row of users. A row of users can have many. Deleting a row of users also deletes its rows in orders.");
  assert.match(describeLink({ ...link, single: true, optional: true, onDelete: "" }), /one row, or none, of users\. A row of users has at most one\. A row of users cannot be deleted while it has any\./);
});

test("the SQL studio can be found where the other two are", async () => {
  const [app, tools, commands, studio] = await Promise.all(["src/App.jsx", "src/components/app/MoreTools.jsx", "src/features/commands/commandRegistry.js", "src/features/sql-studio/ui/SqlStudio.jsx"].map(read));
  assert.match(app, /const SqlStudio = lazy\(/);
  assert.match(app, /\{sqlStudioOpen && <SqlStudio /);
  assert.match(app, /setSqlStudioOpen\(id === "sql"\)/);
  assert.match(tools, /\["sql", "SQL Studio"/);
  assert.match(commands, /openSqlStudio\?\.\(\)/);
  assert.match(studio, /<StudioSwitch active="sql" onSwitch=\{onSwitch\} \/>/);
});

test("an imported file is kept when a studio is closed, not only what was typed", async () => {
  for (const [path, text] of [["sql-studio/ui/SqlStudio", "sql !== SQL_STARTER"], ["docker-compose/ui/DockerComposeStudio", "yamlText !== STARTER"], ["kubernetes-studio/ui/KubernetesStudio", "yamlText !== STARTER"]]) {
    assert.ok((await read(`src/features/${path}.jsx`)).includes(`if (${text} || readStudioDraft(`), path);
  }
});
