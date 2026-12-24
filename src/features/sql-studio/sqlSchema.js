// Reads the tables, columns, keys and links out of SQL: CREATE TABLE, ALTER TABLE, CREATE UNIQUE INDEX and DROP TABLE, in
// the order they are written, so that a file of migrations gives the tables as they are at its end. Everything else in the
// file is passed over. Pure, and it never throws: what cannot be read is listed in `errors` and the rest is still there.
import { tokenizeSql } from "./sqlTokens.js";

const DEFAULT_SCHEMAS = new Set(["", "public", "dbo", "main"]);
/** Words that end the type of a column. */
const AFTER_TYPE = new Set(["NOT", "NULL", "DEFAULT", "PRIMARY", "UNIQUE", "REFERENCES", "CHECK", "CONSTRAINT", "COLLATE", "GENERATED", "AUTO_INCREMENT", "AUTOINCREMENT", "IDENTITY", "COMMENT", "ON", "CHARSET", "KEY", "AS", "STORED", "VIRTUAL", "PERSISTED", "INVISIBLE", "VISIBLE", "FIRST", "AFTER", "ROWGUIDCOL", "SPARSE", "DEFERRABLE", "INITIALLY", "USING", "ENCODE"]);
const SHORT_TYPES = [[/^character varying/, "varchar"], [/^character\b/, "char"], [/^(timestamp|time)(\(\d+\))? with time zone/, "$1tz$2"], [/^(timestamp|time)(\(\d+\))? without time zone/, "$1$2"], [/^double precision/, "double"], [/^integer/, "int"], [/^(enum|set)\(.*/, "$1"]];
const STARTS = new Set(["CREATE", "ALTER", "INSERT", "DROP", "COMMENT", "GRANT", "COPY", "SELECT", "UPDATE", "DELETE", "USE", "SET", "EXEC", "GO", "BEGIN", "COMMIT"]);
const ALTER_VERBS = new Set(["ADD", "DROP", "ALTER", "RENAME", "MODIFY", "CHANGE", "ENABLE", "DISABLE", "OWNER", "SET", "RESET", "ATTACH", "DETACH", "VALIDATE", "CLUSTER", "ENGINE", "AUTO_INCREMENT", "COMMENT", "CONVERT", "INHERIT", "NO", "REPLICA", "CHECK", "NOCHECK", "ORDER", "WITH"]);

const lower = (name) => name.toLowerCase();

/** Reads tokens one by one. */
class Reader {
  constructor(tokens) { this.tokens = tokens; this.at = 0; }
  get now() { return this.tokens[this.at]; }
  get done() { return this.at >= this.tokens.length; }
  peek(ahead = 0) { return this.tokens[this.at + ahead]; }
  /** Whether the next words are these. */
  is(...words) { return words.every((word, i) => { const token = this.peek(i); return token?.kind === "word" && token.value.toUpperCase() === word; }); }
  sign(value) { return this.now?.kind === "sign" && this.now.value === value; }
  take(...words) { if (!this.is(...words)) return false; this.at += words.length; return true; }
  takeSign(value) { if (!this.sign(value)) return false; this.at += 1; return true; }
  name() {
    const token = this.now;
    if (token?.kind !== "word" && token?.kind !== "name") return null;
    this.at += 1;
    return token;
  }
  /** shop.orders → { schema: "shop", name: "orders", line }; a database name in front is left out. */
  tableName() {
    const parts = [this.name()];
    if (!parts[0]) return null;
    while (this.sign(".")) { this.at += 1; const part = this.name(); if (part) parts.push(part); }
    const last = parts[parts.length - 1];
    return { schema: parts.length > 1 ? parts[parts.length - 2].value : "", name: last.value, line: last.line };
  }
  /** What is between this "(" and its ")", as a list of token lists cut at the commas; null when there is no "(". */
  group() {
    if (!this.takeSign("(")) return null;
    const parts = [[]];
    let depth = 0;
    for (; !this.done; this.at += 1) {
      const token = this.now;
      if (token.kind === "sign") {
        if (token.value === ")" && depth === 0) { this.at += 1; break; }
        if (token.value === "(") depth += 1;
        else if (token.value === ")") depth -= 1;
        else if (token.value === "," && depth === 0) { parts.push([]); continue; }
      }
      parts[parts.length - 1].push(token);
    }
    return parts.filter((part) => part.length);
  }
}

/** The names in "(a, b DESC, `c`(10))"; null when one of them is a calculation. */
function columnNames(parts) {
  const names = (parts || []).map((part) => (["word", "name"].includes(part[0].kind) && !(part[0].kind === "word" && part[1]?.value === "(" && part[2]?.kind !== "number") ? part[0].value : null));
  return names.length && names.every((name) => name !== null) ? names : null;
}

/** Cuts the file into statements: at ";", at a line with GO, and where a new one plainly starts without either. */
function statementsOf(tokens, errors) {
  const statements = [];
  let current = [];
  let open = [];
  const finish = () => {
    if (open.length && /^(CREATE|ALTER)$/i.test(current[0]?.value)) errors.push({ line: open[0], message: "This bracket is never closed." });
    if (current.length) statements.push(current);
    current = [];
    open = [];
  };
  const upper = (token) => (token?.kind === "word" ? token.value.toUpperCase() : "");
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    const word = token.first ? upper(token) : "";
    if (word === "GO" && (!tokens[i + 1] || tokens[i + 1].first)) { finish(); continue; }
    if (current.length && STARTS.has(word)) {
      const next = upper(tokens[i + 1]);
      const table = (word === "CREATE" || word === "ALTER") && ["TABLE", "TEMP", "TEMPORARY", "UNLOGGED"].includes(next);
      if (table || (!open.length && ((word === "CREATE" && next) || (word === "INSERT" && next === "INTO") || (word === "DROP" && next === "TABLE")))) finish();
    }
    if (token.kind === "sign") {
      if (token.value === ";" ) { finish(); continue; }
      if (token.value === "(") open.push(token.line);
      else if (token.value === ")") open.pop();
    }
    current.push(token);
  }
  finish();
  return statements;
}

function readType(reader) {
  const start = reader.at;
  let type = "";
  while (!reader.done) {
    const token = reader.now;
    const word = token.kind === "word" ? token.value.toUpperCase() : "";
    if (AFTER_TYPE.has(word) && !(word === "SET" && reader.at === start)) break;
    if (word === "CHARACTER" && reader.is("CHARACTER", "SET")) break;
    if (token.kind === "sign" && token.value === "(") {
      const inside = reader.group().map((part) => part.map((item) => (item.kind === "text" ? `'${item.value}'` : item.value)).join(" "));
      type += `(${inside.join(",")})`;
      continue;
    }
    if (token.kind === "sign" && !"[].".includes(token.value)) break;
    type += (type && !/[.[]$/.test(type) && token.kind !== "sign" ? " " : "") + token.value;
    reader.at += 1;
  }
  const plain = lower(type).replace(/^(pg_catalog|public|dbo|sys)\./, "");
  return SHORT_TYPES.reduce((value, [pattern, short]) => value.replace(pattern, short), plain);
}

/** After REFERENCES: the table, its columns, and what happens when its row is deleted. */
function readReference(reader) {
  const target = reader.tableName();
  if (!target) return null;
  const toColumns = reader.sign("(") ? columnNames(reader.group()) : null;
  let onDelete = "";
  for (; !reader.done && !reader.is("REFERENCES"); reader.at += 1) {
    if (reader.is("ON", "DELETE")) onDelete = [reader.peek(2), reader.peek(3)].map((token) => (token?.kind === "word" ? token.value.toUpperCase() : "")).join(" ").match(/^(CASCADE|RESTRICT|SET NULL|SET DEFAULT|NO ACTION)/)?.[0] || "";
    else if (reader.is("NOT", "NULL") || reader.is("DEFAULT") || reader.is("UNIQUE") || reader.is("PRIMARY", "KEY") || reader.is("CONSTRAINT") || reader.is("CHECK")) break;
  }
  return { target, toColumns, onDelete };
}

/** One column: name, type and what follows. `table` receives its keys and links. */
const AFTER_DEFAULT = ["NOT", "NULL", "PRIMARY", "UNIQUE", "REFERENCES", "CHECK", "CONSTRAINT", "COMMENT", "ON", "AUTO_INCREMENT", "COLLATE", "GENERATED"];
function readColumn(tokens, table) {
  const reader = new Reader(tokens);
  const name = reader.name();
  if (!name || reader.sign("(")) return null;
  const column = { name: name.value, type: readType(reader), required: false, line: name.line };
  let constraint = "";
  while (!reader.done) {
    if (reader.take("CONSTRAINT")) constraint = reader.name()?.value || "";
    else if (reader.take("NOT", "NULL")) column.required = true;
    else if (reader.take("PRIMARY", "KEY")) { table.primaryKey = [column.name]; column.required = true; }
    else if (reader.take("UNIQUE")) { table.uniques.push([column.name]); reader.take("KEY"); }
    else if (reader.take("REFERENCES")) {
      const reference = readReference(reader);
      if (reference) table.links.push({ ...reference, columns: [column.name], name: constraint, line: name.line });
    } else if (reader.take("DEFAULT")) {
      const start = reader.at;
      do { if (reader.sign("(")) reader.group(); else reader.at += 1; } while (!reader.done && !AFTER_DEFAULT.some((word) => reader.is(word)));
      column.fallback = tokens.slice(start, reader.at).map((token) => token.value).join(" ");
    } else if (reader.sign("(")) reader.group();
    else reader.at += 1;
  }
  if (/^(small|big)?serial/.test(column.type)) column.required = true;
  return column;
}

/** A rule of the table itself: a key, a link, an index. False when these tokens are a column instead. */
function readRule(tokens, table) {
  const reader = new Reader(tokens);
  const line = tokens[0]?.line;
  const name = reader.take("CONSTRAINT") ? (["PRIMARY", "FOREIGN", "UNIQUE", "CHECK"].some((word) => reader.is(word)) ? "" : reader.name()?.value || "") : "";
  const toGroup = () => { while (!reader.done && !reader.sign("(")) reader.at += 1; return columnNames(reader.group()); };
  if (reader.take("PRIMARY", "KEY")) { table.primaryKey = toGroup() || table.primaryKey; return true; }
  if (reader.take("FOREIGN", "KEY")) {
    const columns = toGroup();
    if (columns && reader.take("REFERENCES")) {
      const reference = readReference(reader);
      if (reference) table.links.push({ ...reference, columns, name, line });
    }
    return true;
  }
  if (reader.is("UNIQUE")) { const columns = toGroup(); if (columns) table.uniques.push(columns); return true; }
  if (["CHECK", "EXCLUDE", "LIKE", "FULLTEXT", "SPATIAL"].some((word) => reader.is(word)) || reader.is("PERIOD", "FOR")) return true;
  if (reader.is("KEY") || reader.is("INDEX")) {
    // `key varchar(255)` is a column, `KEY by_user (user_id)` is an index.
    const bracket = tokens.findIndex((token) => token.kind === "sign" && token.value === "(");
    if (bracket < 0 || !["word", "name"].includes(tokens[bracket + 1]?.kind) || bracket > 4) return false;
    const columns = toGroup();
    if (columns) table.indexes.push(columns);
    return true;
  }
  return Boolean(name);
}

const addPart = (tokens, table) => {
  if (!tokens.length || readRule(tokens, table)) return;
  const column = readColumn(tokens, table);
  if (!column) return;
  const known = table.columns.findIndex((other) => lower(other.name) === lower(column.name));
  if (known < 0) table.columns.push(column);
};

/** Cuts a list of tokens at the commas that are not inside brackets. */
function cutAtCommas(tokens) {
  const parts = [[]];
  let depth = 0;
  tokens.forEach((token) => {
    if (token.kind === "sign") {
      if (token.value === "(") depth += 1;
      else if (token.value === ")") depth -= 1;
      else if (token.value === "," && !depth) { parts.push([]); return; }
    }
    parts[parts.length - 1].push(token);
  });
  return parts.filter((part) => part.length);
}

function dialectOf(tokens, sql) {
  const words = new Set(tokens.filter((token) => token.kind === "word").map((token) => token.value.toUpperCase()));
  const has = (...list) => list.some((word) => words.has(word));
  if (has("AUTO_INCREMENT", "ENGINE", "MEDIUMTEXT", "LONGTEXT") || tokens.some((token) => token.kind === "name" && sql[token.start] === "`")) return "mysql";
  if (has("NVARCHAR", "DATETIME2", "UNIQUEIDENTIFIER", "CLUSTERED", "NEWID") || (has("IDENTITY") && !has("GENERATED")) || tokens.some((token) => token.kind === "name" && sql[token.start] === "[")) return "sqlserver";
  if (has("AUTOINCREMENT", "PRAGMA")) return "sqlite";
  if (has("SERIAL", "BIGSERIAL", "TIMESTAMPTZ", "JSONB", "BYTEA", "PLPGSQL", "CITEXT", "PG_CATALOG", "GEN_RANDOM_UUID", "UUID") || /::\s*\w/.test(sql)) return "postgres";
  return "";
}

/**
 * `{ name, dialect, tables, links, errors }`.
 * A table: `{ id, schema, name, line, columns: [{ name, type, required, line }], primaryKey, uniques, indexes }`.
 * A link: `{ from, to, columns, toColumns, optional, single, onDelete, line }`: `from` and `to` are table ids, `to` null when
 * the table is not in the file (`target` is its name); `single` when a row can be linked to only once.
 */
export function parseSqlSchema(sql) {
  const text = String(sql ?? "");
  const tokens = tokenizeSql(text).filter((token) => token.kind !== "comment");
  const errors = [];
  let tables = [];
  let databaseName = "";
  const schemaOf = (schema) => (DEFAULT_SCHEMAS.has(lower(schema)) ? "" : schema);
  const find = ({ schema, name }) => {
    const same = tables.filter((table) => lower(table.name) === lower(name));
    return same.find((table) => lower(table.schema) === lower(schemaOf(schema))) || (schema ? null : same[0]) || null;
  };

  statementsOf(tokens, errors).forEach((statement) => {
    const reader = new Reader(statement);
    const line = statement[0].line;
    if (reader.take("USE")) { databaseName = reader.name()?.value || databaseName; return; }
    if (reader.take("DROP", "TABLE")) {
      reader.take("IF", "EXISTS");
      do { const name = reader.tableName(); const gone = name && find(name); if (gone) tables = tables.filter((table) => table !== gone); } while (reader.takeSign(","));
      return;
    }
    if (reader.take("CREATE")) {
      reader.take("OR", "REPLACE");
      if (reader.take("DATABASE")) { reader.take("IF", "NOT", "EXISTS"); databaseName = reader.name()?.value || databaseName; return; }
      while (["GLOBAL", "LOCAL", "TEMP", "TEMPORARY", "UNLOGGED", "FOREIGN"].some((word) => reader.take(word)));
      if (reader.take("TABLE")) {
        reader.take("IF", "NOT", "EXISTS");
        const name = reader.tableName();
        if (!name) { errors.push({ line, message: "CREATE TABLE needs a name." }); return; }
        if (reader.is("PARTITION", "OF")) return; // a part of another table, not one of its own
        if (find(name) && lower(find(name).schema) === lower(schemaOf(name.schema))) { errors.push({ line: name.line, message: `The table ${name.name} is created twice. The first one is used.` }); return; }
        const table = { schema: schemaOf(name.schema), name: name.name, line: name.line, columns: [], primaryKey: [], uniques: [], indexes: [], links: [] };
        const like = reader.take("LIKE") ? reader.tableName() : null;
        const source = like && find(like);
        if (source) Object.assign(table, { columns: source.columns.map((column) => ({ ...column })), primaryKey: [...source.primaryKey], uniques: [...source.uniques], indexes: [...source.indexes] });
        if (reader.sign("(") && reader.peek(1)?.value?.toUpperCase?.() !== "SELECT") reader.group().forEach((part) => addPart(part, table));
        tables.push(table);
        return;
      }
      const unique = reader.take("UNIQUE");
      while (["CLUSTERED", "NONCLUSTERED"].some((word) => reader.take(word)));
      if (reader.take("INDEX")) {
        while (!reader.done && !reader.is("ON")) reader.at += 1;
        reader.take("ON");
        reader.take("ONLY");
        const name = reader.tableName();
        const table = name && find(name);
        if (!table) return;
        if (reader.take("USING")) reader.name();
        const columns = columnNames(reader.group());
        // One with WHERE is unique for some rows only.
        if (columns) (unique && !statement.some((token) => token.kind === "word" && token.value.toUpperCase() === "WHERE") ? table.uniques : table.indexes).push(columns);
      }
      return;
    }
    if (reader.take("ALTER", "TABLE")) {
      reader.take("IF", "EXISTS");
      reader.take("ONLY");
      const name = reader.tableName();
      if (!name) return;
      const table = find(name);
      while (reader.take("WITH")) reader.name(); // SQL Server: WITH CHECK ADD CONSTRAINT …
      let adding = false;
      cutAtCommas(statement.slice(reader.at)).forEach((part) => {
        const action = new Reader(part);
        if (action.take("ADD")) {
          adding = true;
          if (!table) { errors.push({ line: name.line, message: `ALTER TABLE changes ${name.name}, which is not in this file.` }); return; }
          action.take("COLUMN");
          action.take("IF", "NOT", "EXISTS");
          if (action.sign("(")) action.group().forEach((inside) => addPart(inside, table));
          else addPart(part.slice(action.at), table);
          return;
        }
        const word = part[0].kind === "word" ? part[0].value.toUpperCase() : "";
        if (adding && !ALTER_VERBS.has(word)) { if (table) addPart(part, table); return; }
        adding = false;
        if (table) changeTable(action, part, table, tables);
      });
    }
  });

  const several = new Set(tables.map((table) => lower(table.schema))).size > 1;
  tables.forEach((table) => { table.id = several && table.schema ? `${table.schema}.${table.name}` : table.name; });
  const columnOf = (table, name) => table.columns.find((column) => lower(column.name) === lower(name));
  const sameSet = (a, b) => a.length === b.length && a.every((name) => b.some((other) => lower(other) === lower(name)));
  const links = tables.flatMap((table) => table.links.map((link) => {
    // A name without a schema means the same schema first.
    const to = find({ ...link.target, schema: link.target.schema || table.schema }) || find(link.target);
    return {
      from: table.id, to: to?.id ?? null, target: link.target.name, columns: link.columns, toColumns: link.toColumns || (to ? to.primaryKey : []),
      optional: link.columns.some((name) => { const column = columnOf(table, name); return column && !column.required && !table.primaryKey.some((key) => lower(key) === lower(name)); }),
      single: [table.primaryKey, ...table.uniques].some((key) => key.length > 0 && sameSet(key, link.columns)),
      onDelete: link.onDelete, line: link.line,
    };
  }));
  return { name: databaseName, dialect: dialectOf(tokens, text), tables: tables.map(({ links: _own, ...table }) => table), links, errors };
}

/** DROP, RENAME, MODIFY, CHANGE and ALTER COLUMN of one table. */
function changeTable(action, part, table, tables) {
  const at = (name) => table.columns.findIndex((column) => lower(column.name) === lower(name));
  const pointingHere = () => tables.flatMap((other) => other.links).filter((link) => lower(link.target.name) === lower(table.name));
  const rename = (from, to) => {
    const same = (name) => (lower(name) === lower(from) ? to : name);
    if (at(from) >= 0) table.columns[at(from)].name = to;
    table.primaryKey = table.primaryKey.map(same);
    ["uniques", "indexes"].forEach((list) => { table[list] = table[list].map((names) => names.map(same)); });
    table.links.forEach((link) => { link.columns = link.columns.map(same); });
    pointingHere().forEach((link) => { link.toColumns = link.toColumns?.map(same) ?? null; });
  };
  const replace = (index, tokens) => { const column = index >= 0 && readColumn(tokens, table); if (column) table.columns[index] = column; };
  if (action.take("DROP")) {
    if (action.take("PRIMARY", "KEY")) { table.primaryKey = []; return; }
    const rule = action.take("CONSTRAINT") || action.take("FOREIGN", "KEY");
    if (!rule && ["INDEX", "KEY", "CHECK", "PARTITION"].some((word) => action.is(word))) return;
    if (!rule) action.take("COLUMN");
    action.take("IF", "EXISTS");
    const name = action.name()?.value;
    if (!name) return;
    const has = (names) => names.some((other) => lower(other) === lower(name));
    if (rule) { table.links = table.links.filter((link) => lower(link.name) !== lower(name)); return; }
    table.columns = table.columns.filter((column) => lower(column.name) !== lower(name));
    table.links = table.links.filter((link) => !has(link.columns));
    if (has(table.primaryKey)) table.primaryKey = [];
    ["uniques", "indexes"].forEach((list) => { table[list] = table[list].filter((names) => !has(names)); });
  } else if (action.take("RENAME")) {
    if (action.is("CONSTRAINT") || action.is("INDEX") || action.is("KEY")) return;
    if (action.take("TO") || action.take("AS")) {
      const name = action.name()?.value || table.name;
      pointingHere().forEach((link) => { link.target = { ...link.target, name }; });
      table.name = name;
      return;
    }
    action.take("COLUMN");
    const from = action.name()?.value;
    if (from && action.take("TO")) rename(from, action.name()?.value || from);
  } else if (action.take("CHANGE")) {
    action.take("COLUMN");
    const from = action.name()?.value;
    const index = from ? at(from) : -1;
    if (index >= 0 && action.now) { rename(from, action.now.value); replace(index, part.slice(action.at)); }
  } else if (action.take("MODIFY")) {
    action.take("COLUMN");
    replace(action.now ? at(action.now.value) : -1, part.slice(action.at));
  } else if (action.take("ALTER")) {
    action.take("COLUMN");
    const start = action.at;
    const column = table.columns[at(action.name()?.value || "")];
    if (!column) return;
    if (action.take("SET", "NOT", "NULL")) column.required = true;
    else if (action.take("DROP", "NOT", "NULL")) column.required = false;
    else if (action.take("TYPE") || action.take("SET", "DATA", "TYPE")) column.type = readType(action) || column.type;
    else if (!action.is("SET") && !action.is("DROP") && !action.is("ADD")) replace(at(column.name), part.slice(start)); // SQL Server
  }
}
