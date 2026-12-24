// What is wrong or worth knowing in a set of tables, in the shape the studios' Validation tab shows. Pure.

const lower = (name) => name.toLowerCase();
const ORDER = { error: 0, warning: 1, info: 2 };
const FAMILIES = [["a number", /^(tinyint|smallint|mediumint|int|int[248]|bigint|(small|big)?serial)\b/], ["a text", /^(n?var)?char|^n?text|^citext|^string/], ["a uuid", /^(uuid|uniqueidentifier)/]];
const familyOf = (type) => FAMILIES.find(([, pattern]) => pattern.test(type))?.[0] || "";
const SIZES = [[1, /^tinyint/], [2, /^(smallint|int2|smallserial)/], [3, /^mediumint/], [8, /^(bigint|int8|bigserial)/], [4, /^(int|int4|integer|serial)\b/]];
const sizeOf = (type) => SIZES.find(([, pattern]) => pattern.test(type))?.[0] || 0;

/** `[{ id, severity, message, remediation, resource, table, line }]`, the worst first. `resource` is "orders" or "orders.user_id". */
export function checkSqlSchema({ tables, links, errors, dialect }) {
  const findings = [];
  const add = (severity, message, remediation, table, line, column = "") => findings.push({
    id: `sql:${findings.length}`, severity, message, remediation, table, line, resource: column ? `${table}.${column}` : table,
  });
  errors.forEach(({ line, message }) => add("error", message, "", `Line ${line + 1}`, line));
  const byId = new Map(tables.map((table) => [table.id, table]));
  const columnOf = (table, name) => table.columns.find((column) => lower(column.name) === lower(name));
  const startsWith = (names, columns) => columns.every((name) => names.slice(0, columns.length).some((other) => lower(other) === lower(name)));

  tables.forEach((table) => {
    if (table.columns.length && !table.primaryKey.length) add("warning", "No primary key", "Without one, two rows can be exactly the same and nothing can point to one of them. Give the table a PRIMARY KEY, usually a column called id.", table.id, table.line);
    table.primaryKey.filter((name) => table.columns.length && !columnOf(table, name)).forEach((name) => add("error", "The primary key names a column that does not exist", "Check the spelling, or add the column to the table.", table.id, table.line, name));
    table.columns.forEach((column) => {
      if (/^(float|real|double)/.test(column.type) && /price|amount|total|cost|balance|salary|fee/i.test(column.name)) add("warning", "Money in a column that rounds", "float and double cannot hold 0.10 exactly, so sums drift by a cent. Use numeric(12,2) or decimal(12,2).", table.id, column.line, column.name);
    });
  });
  links.forEach((link) => {
    const from = byId.get(link.from);
    const to = byId.get(link.to);
    const place = link.columns.join(", ");
    const missing = link.columns.filter((name) => from.columns.length && !columnOf(from, name));
    if (missing.length) { add("error", "A foreign key uses a column that does not exist", "Check the spelling, or add the column to the table.", from.id, link.line, missing[0]); return; }
    if (!to) { add("error", `Points to ${link.target}, which is not in this file`, `Add the CREATE TABLE of ${link.target}, or check the spelling. The diagram leaves this link out.`, from.id, link.line, place); return; }
    const gone = link.toColumns.filter((name) => to.columns.length && !columnOf(to, name));
    if (gone.length) { add("error", `Points to ${to.id}.${gone[0]}, a column that does not exist`, "Check the spelling, or add the column to that table.", from.id, link.line, place); return; }
    const keys = [to.primaryKey, ...to.uniques];
    if (to.columns.length && link.toColumns.length && !keys.some((key) => key.length === link.toColumns.length && startsWith(key, link.toColumns))) add("error", "Points to a column that is not unique", `A foreign key must point to a primary key or a UNIQUE column, so that it means exactly one row of ${to.id}.`, from.id, link.line, place);
    link.columns.forEach((name, i) => {
      const [a, b] = [columnOf(from, name)?.type || "", columnOf(to, link.toColumns[i] || "")?.type || ""];
      if (familyOf(a) && familyOf(b) && familyOf(a) !== familyOf(b)) add("error", `Holds ${familyOf(a)}, but points to ${familyOf(b)}`, `${from.id}.${name} is ${a} and ${to.id}.${link.toColumns[i]} is ${b}. Give both the same type.`, from.id, link.line, name);
      else if (sizeOf(a) && sizeOf(b) && sizeOf(a) < sizeOf(b)) add("warning", "Smaller than the number it points to", `${from.id}.${name} is ${a} and ${to.id}.${link.toColumns[i]} is ${b}. Once the numbers get large they no longer fit. Give both the same type.`, from.id, link.line, name);
    });
    // MySQL makes this index by itself.
    if (dialect !== "mysql" && ![from.primaryKey, ...from.uniques, ...from.indexes].some((key) => key.length >= link.columns.length && startsWith(key, link.columns))) add("info", "A foreign key without an index", "Finding the rows that belong together, and deleting the row they point to, reads the whole table. Add CREATE INDEX ON table (column).", from.id, link.line, place);
  });
  return findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}
