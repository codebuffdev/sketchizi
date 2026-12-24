import test from "node:test";
import assert from "node:assert/strict";
import { parseSqlSchema } from "../src/features/sql-studio/sqlSchema.js";
import { checkSqlSchema } from "../src/features/sql-studio/sqlFindings.js";

const names = (schema) => schema.tables.map((table) => table.id);
const table = (schema, id) => schema.tables.find((item) => item.id === id);
const columns = (schema, id) => table(schema, id).columns.map((column) => `${column.name} ${column.type}${column.required ? "" : "?"}`);
const links = (schema) => schema.links.map((link) => `${link.from}.${link.columns.join("+")} ${link.single ? "1" : "n"}-${link.optional ? "0" : "1"} ${link.to}.${link.toColumns.join("+")}`);

test("PostgreSQL as pg_dump writes it: keys and links come later, data is passed over", () => {
  const schema = parseSqlSchema(`
SET statement_timeout = 0;
CREATE FUNCTION public.touch() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN; CREATE TABLE no (id int); END; $$;
CREATE TYPE public.mood AS ENUM ('ok', 'bad;');
CREATE TABLE public.users (
    id bigint NOT NULL,
    email character varying(255) NOT NULL,
    "full name" text DEFAULT 'a, b (c)'::character varying,
    state public.mood,
    tags text[] DEFAULT '{}'::text[],
    seen timestamp(3) with time zone,
    created_at timestamp without time zone DEFAULT now() NOT NULL
);
ALTER TABLE public.users OWNER TO me;
CREATE TABLE public.orders (id bigint NOT NULL, user_id bigint NOT NULL, coupon_id bigint, total numeric(10,2) NOT NULL);
CREATE TABLE public.orders_2024 PARTITION OF public.orders FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');
COPY public.users (id, email) FROM stdin;
1\tit's CREATE TABLE (
\\.
ALTER TABLE ONLY public.users ADD CONSTRAINT users_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_user_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX users_email ON public.users USING btree (email);
CREATE INDEX by_name ON public.users USING btree (lower(email));
`);
  assert.deepEqual(names(schema), ["users", "orders"]);
  assert.equal(schema.dialect, "postgres");
  assert.deepEqual(columns(schema, "users"), ["id bigint", "email varchar(255)", "full name text?", "state mood?", "tags text[]?", "seen timestamptz(3)?", "created_at timestamp"]);
  assert.deepEqual(table(schema, "users").primaryKey, ["id"]);
  assert.deepEqual(table(schema, "users").uniques, [["email"]]);
  assert.deepEqual(links(schema), ["orders.user_id n-1 users.id"]);
  assert.equal(schema.links[0].onDelete, "CASCADE");
  assert.deepEqual(schema.errors, []);
});

test("MySQL: backticks, indexes in the table, comments and a column called key", () => {
  const schema = parseSqlSchema("/*!40101 SET NAMES utf8 */;\nUSE `shop`;\nDROP TABLE IF EXISTS `users`;\n# a note\nCREATE TABLE IF NOT EXISTS `users` (\n `id` int(11) unsigned NOT NULL AUTO_INCREMENT,\n key varchar(40) CHARACTER SET utf8 NOT NULL COMMENT 'it\\'s, fine',\n `kind` enum('a','b') DEFAULT 'a',\n `at` datetime DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,\n PRIMARY KEY (`id`), UNIQUE KEY `uk` (`key`(10)), KEY `by_kind` (`kind`)\n) ENGINE=InnoDB;\nCREATE TABLE `profiles` (`user_id` int unsigned PRIMARY KEY, CONSTRAINT `fk` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)) ENGINE=InnoDB;");
  assert.equal(schema.name, "shop");
  assert.equal(schema.dialect, "mysql");
  assert.deepEqual(columns(schema, "users"), ["id int(11) unsigned", "key varchar(40)", "kind enum?", "at datetime?"]);
  assert.deepEqual(table(schema, "users").uniques, [["key"]]);
  assert.deepEqual(table(schema, "users").indexes, [["kind"]]);
  assert.deepEqual(links(schema), ["profiles.user_id 1-1 users.id"]);
});

test("SQL Server: square brackets, GO, no semicolons, WITH CHECK", () => {
  const schema = parseSqlSchema("CREATE TABLE [dbo].[Users]([Id] [int] IDENTITY(1,1) NOT NULL, [Name] [nvarchar](max) NULL,\n CONSTRAINT [PK] PRIMARY KEY CLUSTERED ([Id] ASC) WITH (PAD_INDEX = OFF) ON [PRIMARY]) ON [PRIMARY]\nGO\nCREATE TABLE [sales].[Orders]([Id] uniqueidentifier NOT NULL PRIMARY KEY, [UserId] int NULL)\nALTER TABLE [sales].[Orders] WITH CHECK ADD CONSTRAINT [FK] FOREIGN KEY([UserId]) REFERENCES [dbo].[Users] ([Id])\nGO\nALTER TABLE sales.Orders ADD Note nvarchar(20) NULL, Paid bit NOT NULL\n");
  assert.equal(schema.dialect, "sqlserver");
  assert.deepEqual(names(schema), ["Users", "sales.Orders"]);
  assert.deepEqual(columns(schema, "Users"), ["Id int", "Name nvarchar(max)?"]);
  assert.deepEqual(columns(schema, "sales.Orders"), ["Id uniqueidentifier", "UserId int?", "Note nvarchar(20)?", "Paid bit"]);
  assert.deepEqual(links(schema), ["sales.Orders.UserId n-0 Users.Id"]);
});

test("links written with the column, to a primary key that is not named, to the table itself", () => {
  const schema = parseSqlSchema("create table people (id integer primary key autoincrement, boss_id integer references people on delete set null, code text unique not null);\ncreate table seats (person_id int not null references PEOPLE(id) on delete cascade, room text not null, primary key (person_id, room))");
  assert.equal(schema.dialect, "sqlite");
  assert.deepEqual(links(schema), ["people.boss_id n-0 people.id", "seats.person_id n-1 people.id"]);
  assert.deepEqual(schema.links.map((link) => link.onDelete), ["SET NULL", "CASCADE"]);
  assert.deepEqual(table(schema, "people").uniques, [["code"]]);
  assert.ok(table(schema, "people").columns[2].required);
});

test("a file of migrations gives the tables as they are at its end", () => {
  const schema = parseSqlSchema(`
CREATE TABLE a (id int PRIMARY KEY, old text, wrong text, b_id int);
CREATE TABLE b (id int PRIMARY KEY);
CREATE TABLE c (id int PRIMARY KEY);
ALTER TABLE a ADD COLUMN extra text NOT NULL, DROP COLUMN wrong, ADD CONSTRAINT ab FOREIGN KEY (b_id) REFERENCES b(id);
ALTER TABLE a RENAME COLUMN old TO new;
ALTER TABLE a ALTER COLUMN new TYPE varchar(20), ALTER COLUMN new SET NOT NULL;
ALTER TABLE a RENAME COLUMN b_id TO bee_id;
ALTER TABLE b RENAME TO bees;
ALTER TABLE bees RENAME COLUMN id TO key;
DROP TABLE c;`);
  assert.deepEqual(names(schema), ["a", "bees"]);
  assert.deepEqual(columns(schema, "a"), ["id int", "new varchar(20)", "bee_id int?", "extra text"]);
  assert.deepEqual(links(schema), ["a.bee_id n-0 bees.key"]);
});

test("text that is still being typed never throws, and the tables around it stay", () => {
  const whole = "CREATE TABLE a (id int PRIMARY KEY, name varchar(20) DEFAULT 'x');\nCREATE TABLE b (id int, a_id int REFERENCES a(id) ON DELETE CASCADE, FOREIGN KEY (id) REFERENCES a);\nALTER TABLE b ADD CONSTRAINT x UNIQUE (id);\nCREATE INDEX i ON b (id);";
  for (let end = 0; end <= whole.length; end += 1) checkSqlSchema(parseSqlSchema(whole.slice(0, end)));
  const broken = parseSqlSchema("CREATE TABLE a (id int PRIMARY KEY,\nCREATE TABLE b (id int PRIMARY KEY);");
  assert.deepEqual(names(broken), ["a", "b"]);
  assert.deepEqual(broken.errors, [{ line: 0, message: "This bracket is never closed." }]);
  for (const odd of [null, undefined, "", "(((", "'", "CREATE TABLE", "CREATE TABLE ()", "ALTER TABLE x ADD", "SELECT 1"]) assert.equal(parseSqlSchema(odd).tables.length, 0, String(odd));
});

test("findings: missing tables and columns, no key, types that do not match, a missing index", () => {
  const found = (sql) => checkSqlSchema(parseSqlSchema(sql)).map((finding) => `${finding.severity} ${finding.resource}: ${finding.message}`);
  assert.deepEqual(found("CREATE TABLE a (id int PRIMARY KEY, b_id int REFERENCES b(id));"), ["error a.b_id: Points to b, which is not in this file"]);
  assert.deepEqual(found("CREATE TABLE b (id uuid PRIMARY KEY); CREATE TABLE a (b_id bigint PRIMARY KEY REFERENCES b(id));"), ["error a.b_id: Holds a number, but points to a uuid"]);
  assert.deepEqual(found("CREATE TABLE b (id bigint PRIMARY KEY); CREATE TABLE a (id int PRIMARY KEY, b_id int REFERENCES b);"), ["warning a.b_id: Smaller than the number it points to", "info a.b_id: A foreign key without an index"]);
  assert.deepEqual(found("CREATE TABLE b (id int PRIMARY KEY, code int); CREATE TABLE a (code int PRIMARY KEY REFERENCES b(code));"), ["error a.code: Points to a column that is not unique"]);
  assert.deepEqual(found("CREATE TABLE a (price float);"), ["warning a: No primary key", "warning a.price: Money in a column that rounds"]);
  assert.deepEqual(found("CREATE TABLE a (id int PRIMARY KEY, b text, FOREIGN KEY (c) REFERENCES a);"), ["error a.c: A foreign key uses a column that does not exist"]);
  assert.deepEqual(found("CREATE TABLE b (id serial PRIMARY KEY); CREATE TABLE a (id serial PRIMARY KEY, b_id int NOT NULL REFERENCES b); CREATE INDEX ON a (b_id);"), []);
});
