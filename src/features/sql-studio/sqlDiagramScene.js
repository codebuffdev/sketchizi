// The drawing made from SQL: a card for each table with its columns, and an arrow from each foreign key to the row it points
// to. Tables that others point to stand left of them, so it reads "users → their orders → the lines of each order".
import { layoutDiagram } from "../devops/diagramLayout.js";
import { INK, MUTED, TONES, arrowPart, boxPart, cardPart, fitText, measureText, textPart } from "../devops/diagramParts.js";
import { productIcon } from "../devops/productIcons.js";
import { sqlTour } from "./sqlTour.js";

export const DIALECT_NAMES = Object.freeze({ postgres: "PostgreSQL", mysql: "MySQL", sqlserver: "SQL Server", sqlite: "SQLite" });
const HEAD = 52;
const ROW = 24;
const MAX_ROWS = 16;
/** One colour for each table that is pointed to, so that its arrows can be followed. */
const LINK_COLORS = ["#2563eb", "#c026d3", "#0f766e", "#ea580c", "#7c3aed", "#be123c", "#4d7c0f", "#0369a1", "#a16207", "#475569"];
const KEY_COLORS = { PK: "#b45309", FK: "#0369a1" };
const lower = (name) => name.toLowerCase();
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const iconUrl = (color, art) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="-4 -4 32 32"><rect x="-4" y="-4" width="32" height="32" rx="7" fill="${color}"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${art}</g></svg>`)}`;
const ART = {
  database: '<ellipse cx="12" cy="6.5" rx="7" ry="2.7"/><path d="M5 6.5v11c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-11M5 12c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7"/>',
  table: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/>',
  join: '<circle cx="7" cy="12" r="3.2"/><circle cx="17" cy="12" r="3.2"/><path d="M10.2 12h3.6"/>',
};
export const TABLE_ICONS = Object.freeze({ table: iconUrl(TONES.workload[0], ART.table), join: iconUrl(TONES.config[0], ART.join) });

/** The foreign keys of a table that are drawn or named: the ones whose table is in the file. */
const linksOf = (schema, table) => schema.links.filter((link) => link.from === table.id && link.to);
/** A table that only connects two others, such as order_items or user_roles: its key is made of foreign keys. */
export function isJoinTable(schema, table) {
  const own = linksOf(schema, table);
  const covered = new Set(own.flatMap((link) => link.columns.map(lower)));
  return table.primaryKey.length > 1 && new Set(own.map((link) => link.to)).size > 1 && table.primaryKey.every((name) => covered.has(lower(name)));
}

/** The rows of a card: the first columns, and every key wherever it stands. `[{ name, type, keys }]` and how many are left out. */
export function tableRows(schema, table) {
  const foreign = new Set(schema.links.filter((link) => link.from === table.id).flatMap((link) => link.columns.map(lower)));
  const primary = new Set(table.primaryKey.map(lower));
  const all = table.columns.map((column) => ({
    name: column.name, type: `${column.type}${column.required || primary.has(lower(column.name)) ? "" : " ?"}`.trim(),
    keys: [primary.has(lower(column.name)) && "PK", foreign.has(lower(column.name)) && "FK"].filter(Boolean),
  }));
  if (all.length <= MAX_ROWS) return { rows: all, hidden: 0 };
  let free = Math.max(0, MAX_ROWS - 1 - all.filter((row) => row.keys.length).length);
  const rows = all.filter((row) => { if (row.keys.length) return true; free -= 1; return free >= 0; });
  return { rows, hidden: all.length - rows.length };
}

/**
 * The column of each table: Map id → number, null for one without links. A table stands right of those it points to, as near
 * to the ones that point to it as possible; a column that would get very tall is cut into several.
 */
export function planSqlColumns(schema, heights) {
  const parents = new Map(schema.tables.map((table) => [table.id, [...new Set(linksOf(schema, table).map((link) => link.to))].filter((id) => id !== table.id)]));
  const level = new Map();
  const back = new Set(); // links that would close a circle
  const visit = (id, path) => {
    if (level.has(id)) return level.get(id);
    path.add(id);
    let own = 0;
    parents.get(id).forEach((parent) => {
      if (path.has(parent)) { back.add(`${id}>${parent}`); return; }
      own = Math.max(own, visit(parent, path) + 1);
    });
    path.delete(id);
    level.set(id, own);
    return own;
  };
  parents.forEach((_, id) => visit(id, new Set()));
  const children = new Map([...parents.keys()].map((id) => [id, []]));
  parents.forEach((list, id) => list.forEach((parent) => { if (!back.has(`${id}>${parent}`)) children.get(parent).push(id); }));
  [...level.keys()].sort((a, b) => level.get(b) - level.get(a)).forEach((id) => {
    if (children.get(id).length) level.set(id, Math.max(level.get(id), Math.min(...children.get(id).map((child) => level.get(child))) - 1));
  });
  const linked = (id) => parents.get(id).length > 0 || [...parents.values()].some((list) => list.includes(id));
  const columns = new Map(schema.tables.map((table) => [table.id, null]));
  const placed = schema.tables.map((table) => table.id).filter(linked);
  const total = placed.reduce((sum, id) => sum + heights.get(id) + 34, 0);
  const tallest = Math.max(1100, Math.sqrt(total * 300)); // about as high as a wide screen is
  let next = 0;
  for (let depth = 0; depth <= Math.max(0, ...placed.map((id) => level.get(id))); depth += 1) {
    const mine = placed.filter((id) => level.get(id) === depth);
    if (!mine.length) continue;
    const height = mine.reduce((sum, id) => sum + heights.get(id) + 34, 0);
    const parts = Math.max(1, Math.ceil(height / tallest));
    // Tables that point to the same one stay together.
    if (parts > 1) mine.sort((a, b) => String(parents.get(a)[0] || "").localeCompare(String(parents.get(b)[0] || "")));
    let used = 0;
    mine.forEach((id) => { columns.set(id, next + Math.min(parts - 1, Math.floor((used / height) * parts))); used += heights.get(id) + 34; });
    next += parts;
  }
  return columns;
}

/** `{ skeleton, files, ties }` for convertToExcalidrawElements(…, { regenerateIds: false }), addFiles and attachArrows. */
export function buildSqlScene(schema, { newId = () => Math.random().toString(36).slice(2, 13), now = Date.now(), measure = measureText, grow = null } = {}) {
  const { tables, links } = schema;
  const cards = new Map(tables.map((table) => {
    const { rows, hidden } = tableRows(schema, table);
    const join = isJoinTable(schema, table);
    const keyWidth = rows.some((row) => row.keys.length > 1) ? 58 : 32;
    const nameWidth = Math.min(230, Math.ceil(Math.max(0, ...rows.map((row) => measure(row.name, 15)))));
    const typeWidth = Math.min(170, Math.ceil(Math.max(0, ...rows.map((row) => measure(row.type, 14)))));
    const title = Math.ceil(measure(table.name, 20)) + (join ? 10 + Math.ceil(measure("joins", 13)) : 0);
    const width = Math.min(520, Math.max(200, 14 + keyWidth + nameWidth + 26 + typeWidth + 16, 54 + title + 16));
    return [table.id, { table, rows, hidden, join, keyWidth, nameWidth, typeWidth, width, height: HEAD + (rows.length + (hidden ? 1 : 0)) * ROW + (rows.length ? 12 : 0) }];
  }));
  const rowAt = (id, name) => {
    const card = cards.get(id);
    const row = card.rows.findIndex((item) => name && lower(item.name) === lower(name));
    return row < 0 ? HEAD / 2 : HEAD + 5 + row * ROW + ROW / 2;
  };
  const columns = planSqlColumns(schema, new Map([...cards].map(([id, card]) => [id, card.height])));
  const drawn = links.filter((link) => link.to && link.to !== link.from).map((link) => ({ ...link, fromAt: rowAt(link.from, link.columns[0]), toAt: rowAt(link.to, link.toColumns[0]) }));
  const own = links.filter((link) => link.to === link.from);

  // One box for the file, or one for each schema when there are several.
  const schemas = [...new Set(tables.map((table) => table.schema))];
  const header = 96;
  const boxes = schemas.map((name) => ({
    id: `schema:${name}`, header,
    cards: tables.filter((table) => table.schema === name).map((table) => ({ id: table.id, column: columns.get(table.id) ?? 0, loose: columns.get(table.id) === null, width: cards.get(table.id).width, height: cards.get(table.id).height })),
  }));
  const plan = layoutDiagram(boxes, drawn, { left: 80, top: 80, grow });

  const run = newId();
  // Every id is new: a second diagram on the same canvas must not take over the parts of the first.
  const elementIds = new Map([...cards.keys()].map((id, index) => [id, `sql-${run}-table-${index}`]));
  const skeleton = [];
  const files = new Map();
  const add = (element, data = {}) => skeleton.push({ roughness: 0, ...element, customData: { sqlDiagram: true, ...data } });
  const picture = (key, dataURL) => {
    const id = `sql-icon-${key}`;
    files.set(id, { id, dataURL, mimeType: "image/svg+xml", created: now });
    return id;
  };

  const idsOf = (step) => ({ ...step, show: step.show.map((id) => elementIds.get(id)), links: step.links.map((pair) => pair.map((id) => elementIds.get(id))) });
  const reading = [...plan.cards].sort(([, a], [, b]) => Number(Boolean(a.loose)) - Number(Boolean(b.loose)) || a.column - b.column || a.y - b.y).map(([id]) => id);
  const tour = sqlTour(schema, { order: reading, isJoin: (table) => isJoinTable(schema, table) }).map(idsOf);
  const logo = productIcon(schema.dialect);
  boxes.forEach((box, index) => {
    const rect = plan.boxes.get(box.id);
    const mine = new Set(box.cards.map((card) => card.id));
    const linkCount = links.filter((link) => link.to && mine.has(link.from)).length;
    const about = [plural(box.cards.length, "table"), linkCount && plural(linkCount, "link"), DIALECT_NAMES[schema.dialect]].filter(Boolean).join(" · ");
    const title = schemas.length > 1 ? schemas[index] || schema.name || "Default schema" : schema.name || schemas[0] || "Database";
    add(boxPart(rect, "#64748b"), index === 0 && tour.length ? { tour } : {});
    add({ type: "image", x: rect.x + 36, y: rect.y + 24, width: 40, height: 40, fileId: picture(logo?.id || "database", logo?.url || iconUrl(TONES.storage[0], ART.database)), status: "saved", scale: [1, 1] });
    add(textPart(rect.x + 90, rect.y + 16, fitText(title, 26, rect.width - 150, measure), 26, INK));
    add(textPart(rect.x + 90, rect.y + 48, fitText(about, 14, rect.width - 110, measure), 14, MUTED));
    const loose = plan.loose.get(box.id);
    if (loose !== undefined && box.cards.some((card) => !card.loose)) add(textPart(rect.x + 38, loose - 30, "Not linked", 15, MUTED));
  });
  if (drawn.length) {
    const rect = plan.boxes.get(boxes[0].id);
    const legend = ["Three-pronged end: many rows · Bar: one row", links.some((link) => link.optional) ? "Dashed, ?: may be empty" : ""].filter(Boolean);
    const width = Math.max(...legend.map((line) => measure(line, 13)));
    const titleEnd = 90 + 260;
    if (rect.width - width - 36 > titleEnd) legend.forEach((line, i) => add(textPart(rect.x + rect.width - 36 - width, rect.y + 24 + i * 19, line, 13, MUTED)));
  }

  const colorOf = new Map([...new Set(drawn.map((link) => link.to))].map((id, index) => [id, LINK_COLORS[index % LINK_COLORS.length]]));
  const ends = (link) => ({ startArrowhead: link.single ? "cardinality_one" : "cardinality_many", endArrowhead: link.optional ? "cardinality_zero_or_one" : "cardinality_one" });
  const ties = [];
  drawn.forEach((link, index) => {
    if (!plan.paths[index]) return;
    const id = `sql-${run}-arrow-${index}`;
    add(arrowPart(id, plan.paths[index], colorOf.get(link.to), { dashed: link.optional, extra: ends(link) }));
    ties.push({ id, from: elementIds.get(link.from), to: elementIds.get(link.to) });
  });

  cards.forEach((card, tableId) => {
    const { table, rows, hidden, join, keyWidth, nameWidth, typeWidth } = card;
    const rect = plan.cards.get(tableId);
    const id = elementIds.get(tableId);
    const groupIds = [`${id}-group`];
    const tone = join ? "config" : columns.get(tableId) === null ? "other" : "workload";
    const right = rect.x + rect.width - 16;
    add(cardPart(rect, tone, { id, groupIds }));
    add({ type: "image", x: rect.x + 12, y: rect.y + 11, width: 30, height: 30, fileId: picture(join ? "join" : "table", TABLE_ICONS[join ? "join" : "table"]), status: "saved", scale: [1, 1], groupIds });
    const badge = join ? measure("joins", 13) : 0;
    add(textPart(rect.x + 52, rect.y + 11, fitText(table.name, 20, right - rect.x - 52 - (badge ? badge + 10 : 0), measure), 20, INK, { groupIds }));
    if (join) add(textPart(right - badge, rect.y + 17, "joins", 13, TONES.config[0], { groupIds }));
    if (!rows.length) return;
    add({ type: "line", x: rect.x, y: rect.y + HEAD, points: [[0, 0], [rect.width, 0]], width: rect.width, height: 0, strokeColor: TONES[tone][0], strokeWidth: 1, opacity: 35, groupIds });
    const top = rect.y + HEAD + 5;
    rows.forEach((row, i) => row.keys.forEach((key, k) => add(textPart(rect.x + 14 + k * 26, top + i * ROW + 3, key, 12, KEY_COLORS[key], { groupIds }))));
    // One text for all names and one for all types: a few elements per table keep a large schema fast.
    const words = [...rows.map((row) => fitText(row.name, 15, nameWidth + 1, measure)), ...(hidden ? [`+ ${plural(hidden, "more column")}`] : [])];
    const typeX = Math.max(rect.x + 14 + keyWidth + nameWidth + 26, right - typeWidth);
    add(textPart(rect.x + 14 + keyWidth, top, words.join("\n"), 15, INK, { groupIds, lineHeight: ROW / 15 }));
    if (rows.some((row) => row.type)) add(textPart(typeX, top, rows.map((row) => fitText(row.type, 14, typeWidth + 1, measure) || " ").join("\n"), 14, MUTED, { groupIds, lineHeight: ROW / 14 }));
  });

  // A table that points to itself, such as a boss who is an employee: a loop beside the card that moves with it.
  own.forEach((link, index) => {
    const rect = plan.cards.get(link.from);
    const [from, to] = [rect.y + rowAt(link.from, link.columns[0]), rect.y + rowAt(link.to, link.toColumns[0])];
    if (Math.abs(from - to) < 1) return;
    const x = rect.x - 26 - (index % 2) * 8;
    add(arrowPart(`sql-${run}-own-${index}`, [[rect.x, from], [x, from], [x, to], [rect.x, to]], TONES.other[0], { dashed: link.optional, extra: { ...ends(link), groupIds: [`${elementIds.get(link.from)}-group`] } }));
  });
  return { skeleton, files: [...files.values()], ties, cardIds: elementIds };
}
