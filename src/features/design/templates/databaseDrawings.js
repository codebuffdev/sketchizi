// Drawings about databases: systems as boxes with arrows, and boards with a worked example. Pure.
import { card, system } from "./architectureDrawing.js";
import { board, names } from "./boardParts.js";

export const DATABASE_SYSTEMS = {
  "db-replication": system("Replication", "One takes the writes, copies answer the reads", "database", "storage", [
    card("app", 0, 0, "other", "server", "Client", "App"),
    card("proxy", 0, 1, "entry", "split", "Proxy", "Read or write?", "Just wrote? Read there too"),
    card("pool", 1, 0, "workload", "split", "Reads", "Pick a copy", "Skips one that lags"),
    card("primary", 1, 1, "storage", "postgres", "Writes", "Primary"),
    card("archive", 1, 2, "config", "file", "Backup", "Log of all changes", "Back to any minute"),
    card("copies", 2, 0, "storage", "postgres", "Copies, a little late", "Replicas 1 and 2"),
    card("standby", 2, 1, "access", "postgres", "Copy, never late", "Standby", "Takes over"),
    card("reports", 2, 2, "service", "chart", "Copy, a little late", "For reports", "Slow questions go here"),
  ], [["app", "proxy"], ["proxy", "pool"], ["proxy", "primary"], ["pool", "copies"], ["primary", "copies"], ["primary", "archive"], ["primary", "standby"], ["primary", "reports"]]),
  "sharding": system("Sharding", "Too big for one server: cut the rows by a key", "split", "config", [
    card("app", 0, 0, "other", "server", "Client", "App", "Always knows the user"),
    card("router", 0, 1, "entry", "split", "Router", "Which shard?", "Range or hash of the key"),
    card("map", 0, 2, "config", "file", "Shard map", "Key → server", "Change it to move data"),
    card("a", 1, 0, "storage", "database", "Shard 1", "Users A – H"),
    card("b", 1, 1, "storage", "database", "Shard 2", "Users I – P"),
    card("c", 1, 2, "storage", "database", "Shard 3", "Users Q – Z"),
    card("a2", 2, 0, "service", "database", "Copy", "Replica of 1"),
    card("b2", 2, 1, "service", "database", "Copy", "Replica of 2"),
    card("c2", 2, 2, "service", "database", "Copy", "Replica of 3"),
  ], [["app", "router"], ["router", "map", true], ["router", "a"], ["router", "b"], ["router", "c"], ["a", "a2"], ["b", "b2"], ["c", "c2"]]),
  "cache-aside": system("Cache beside the database", "Look in the cache; not there? Ask the database and keep it", "redis", "access", [
    card("app", 0, 0, "other", "user", "Client", "Product 42?"),
    card("api", 0, 1, "workload", "server", "Service", "API", "1. cache   2. database", "3. put it in the cache"),
    card("cache", 1, 0, "config", "redis", "Cache", "product:42", "Gone after 10 minutes"),
    card("db", 1, 1, "storage", "postgres", "Database", "Products"),
    card("lock", 1, 2, "access", "key", "Many ask at once?", "Only one may load"),
    card("clean", 2, 0, "service", "gear", "Worker", "Delete old copy", "Delete, not update"),
    card("changes", 2, 1, "service", "queue", "Stream", "Changed rows"),
  ], [["app", "api"], ["api", "cache"], ["api", "db"], ["api", "lock", true], ["db", "changes"], ["changes", "clean"], ["clean", "cache"]]),
  "star-schema": system("Star schema", "For reports: facts in the middle, what you group by around it", "chart", "entry", [
    card("customer", 0, 1, "service", "user", "Dimension", "Customer", "key, name, city, since"),
    card("date", 1, 0, "service", "file", "Dimension", "Date", "key, day, month, holiday"),
    card("sales", 1, 1, "entry", "database", "Facts", "Sales", "4 keys, one to each side", "amount, price, discount"),
    card("product", 1, 2, "service", "file", "Dimension", "Product", "key, name, brand, group"),
    card("store", 2, 1, "service", "pin", "Dimension", "Store", "key, city, country, size"),
  ], [["sales", "date"], ["sales", "product"], ["sales", "customer"], ["sales", "store"]]),
  "saga": system("Saga", "One order across three services: when a step fails, undo the ones before", "queue", "config", [
    card("order", 0, 0, "other", "user", "Client", "Order"),
    card("saga", 0, 1, "entry", "split", "Order service", "One step at a time", "Every step can run twice"),
    card("state", 0, 2, "storage", "postgres", "Database", "Where are we?", "Goes on after a crash"),
    card("stock", 1, 0, "workload", "server", "1. Stock", "Set aside"),
    card("pay", 1, 1, "workload", "money", "2. Payment", "Take the money"),
    card("ship", 1, 2, "workload", "pin", "3. Delivery", "Book a van"),
    card("back", 2, 0, "access", "stop", "Undo, second", "Put it back"),
    card("refund", 2, 1, "access", "stop", "Undo, first", "Refund"),
    card("fail", 2, 2, "other", "bell", "Fails", "No van today", "Starts the undoing"),
  ], [["order", "saga"], ["saga", "state"], ["saga", "stock"], ["saga", "pay"], ["saga", "ship"], ["ship", "fail"], ["fail", "refund", true], ["refund", "back", true]]),
};

export const DATABASE_BOARDS = {
  "b-tree": board("Index (B-tree)", "Find 50 without reading the whole table", [
    ["Pages with sorted keys. Each step picks one", "page below; 3 or 4 steps for a billion rows."],
    ["WHERE, JOIN and ORDER BY on this column,", "and ranges: the leaves are linked."],
    ["Each index makes every write slower. An index", "on (a, b) hardly helps for b alone."],
  ], ({ box, text, arrow, table }) => {
    box(260, 126, 160, 46, "40  |  70", "config");
    [["10  20  30", "other"], ["40  50  60", "storage"], ["70  80  90", "other"]].forEach(([keys, tone], index) => box(80 + index * 184, 240, 152, 46, keys, tone));
    arrow([[290, 174], [156, 236]]); arrow([[340, 174], [340, 236]], "storage"); arrow([[390, 174], [524, 236]]);
    arrow([[234, 263], [262, 263]]); arrow([[418, 263], [446, 263]]);
    text(350, 200, "40 – 69", "storage", 15); arrow([[340, 288], [340, 344]], "storage"); text(354, 306, "the row is here", "storage", 16);
    table(170, 350, [90, 140, 110], [["id", "name", "city"], ["20", "Ana", "Porto"], ["50", "Ben", "Oslo"], ["70", "Cleo", "Rome"], ["10", "Dan", "Lyon"]], { 2: "storage" }, 38);
  }, names("How it works", "It helps with", "Watch out")),
  "normal-forms": board("Split a table", "Write every fact down once (normal forms)", [
    ["1. One value in a cell.  2. All about the", "whole key.  3. All about nothing but the key."],
    ["Ana moves? Change one row, not one per", "order. And no two answers about her city."],
    ["Reports may keep copies on purpose, to", "read faster. Then say who updates them."],
  ], ({ text, table, arrow }) => {
    text(80, 122, "before", "access"); table(80, 150, [90, 100, 110, 110, 100], [["order", "name", "city", "item", "price"], ["1", "Ana", "Porto", "pen", "2"], ["2", "Ana", "Porto", "cup", "8"], ["3", "Ben", "Oslo", "pen", "2"]], { "1-2": "access", "2-2": "access", "1-4": "access", "3-4": "access" });
    arrow([[335, 292], [335, 330]], "storage");
    text(80, 336, "after", "storage");
    table(80, 366, [40, 64, 74], [["id", "name", "city"], ["1", "Ana", "Porto"], ["2", "Ben", "Oslo"]], { 0: "storage" });
    table(272, 366, [60, 60, 60], [["order", "who", "item"], ["1", "1", "7"], ["2", "1", "8"], ["3", "2", "7"]], { 0: "storage" });
    table(466, 366, [36, 52, 52], [["id", "item", "price"], ["7", "pen", "2"], ["8", "cup", "8"]], { 0: "storage" });
  }, names("Three rules", "Why", "Watch out")),
  "joins": board("Joins", "Put two tables side by side", [
    ["INNER: only rows with a partner.", "LEFT: all of the left, empty when none."],
    ["RIGHT: all of the right one; the cup shows.", "FULL: everything from both."],
    ["A customer with 2 orders comes twice: sums", "grow. An empty key never finds a partner."],
  ], ({ text, table }) => {
    text(80, 122, "customers", "workload"); table(80, 150, [60, 100], [["id", "name"], ["1", "Ana"], ["2", "Ben"], ["3", "Cleo"]], { 1: "storage" });
    text(340, 122, "orders", "workload"); table(340, 150, [110, 110], [["customer", "item"], ["1", "book"], ["1", "pen"], ["–", "cup"]], { 1: "storage", 2: "storage" });
    text(80, 306, "INNER JOIN", "storage"); table(80, 336, [100, 100], [["name", "item"], ["Ana", "book"], ["Ana", "pen"]], { 0: "storage" });
    text(340, 306, "LEFT JOIN", "config"); table(340, 336, [110, 110], [["name", "item"], ["Ana", "book"], ["Ana", "pen"], ["Ben", "–"], ["Cleo", "–"]], { 0: "config", 3: "config", 4: "config" });
  }, names("The usual two", "The other two", "Watch out")),
  "lost-update": board("Lost update", "Two people change one balance at the same time", [
    ["100 + 50 − 30 should be 120, but it is 70:", "the second write never saw the first."],
    ["Let the database count:", "SET balance = balance + 50"],
    ["Lock the row while you work: FOR UPDATE.", "Or a version: write only if it is still 7."],
  ], ({ sequence }) => sequence([["Ana", "workload"], ["Balance: 100", "storage"], ["Ben", "config"]], [[0, 1, "read: 100", "workload"], [2, 1, "read: 100", "config"], [0, 1, "+ 50: write 150", "workload"], [2, 1, "− 30: write 70", "access"], [1, 0, "now 70, not 120", "access", true]]), names("What went wrong", "Best way", "Other ways")),
  "which-database": board("Which database?", "Start from what you ask, not from the product", [
    ["PostgreSQL or MySQL. One of them is enough", "for most apps, for years."],
    ["Which questions, how often, how fresh?", "What may never be wrong or lost?"],
    ["Each extra database is one more to run, back", "up and keep in step."],
  ], ({ box, text, arrow }) => [["orders, money, links", "Relational", "PostgreSQL", "workload"], ["things of any shape", "Document", "MongoDB", "storage"], ["one key, very fast", "Key-value", "Redis", "access"], ["values over time", "Time series", "InfluxDB", "service"],
    ["friends of friends", "Graph", "Neo4j", "entry"], ["words in text", "Search", "Elasticsearch", "config"], ["things that are alike", "Vector", "pgvector", "other"]].forEach(([need, kind, example, tone], index) => {
    const y = 126 + index * 61;
    text(80, y + 14, need, undefined, 16); arrow([[250, y + 26], [282, y + 26]], tone); box(290, y, 140, 52, kind, tone, 18); text(446, y + 14, example, tone, 16);
  }), names("Start with", "Ask first", "Watch out")),
  "sql-order": board("The order SQL runs in", "Not the order you write it", [
    ["WHERE does not know a name you give in", "SELECT: it runs before. ORDER BY does."],
    ["Single rows: WHERE. Whole groups: HAVING.", "The earlier, the less work after it."],
    ["SELECT, FROM, WHERE, GROUP BY, HAVING,", "ORDER BY, LIMIT."],
  ], ({ box, text }) => [["FROM orders", "1,000 rows", "workload"], ["WHERE paid = true", "800 rows", "workload"], ["GROUP BY city", "40 groups", "storage"], ["HAVING count(*) > 10", "12 groups", "storage"], ["SELECT city, count(*)", "2 columns", "entry"], ["ORDER BY count(*) DESC", "sorted", "config"], ["LIMIT 5", "5 rows", "config"]].forEach(([line, left, tone], index) => {
    const y = 126 + index * 61;
    box(80, y, 54, 54, index + 1, tone); box(142, y, 290, 54, line, tone, 17); text(448, y + 15, left, tone, 16);
  }), names("This explains", "Where to filter", "How you write it")),
  "relations": board("One, many, many to many", "Where does the key go?", [
    ["Say it both ways: a customer has many", "orders, an order has one customer."],
    ["The key sits on the \"many\" side. Many on", "both sides: a table in between."],
    ["Put an index on each key. Decide what", "happens to the orders when a customer goes."],
  ], ({ box, text, centre, arrow }) => {
    const pair = (y, title, left, right, key) => {
      text(80, y, title[0], title[1]); box(80, y + 30, 150, 50, left, title[1], 18); box(442, y + 30, 150, 50, right, title[1], 18); text(80, y + 90, key, undefined, 16);
    };
    pair(122, ["one to one", "service"], "person", "passport", "passport.person_id, and only once (UNIQUE)");
    arrow([[234, 177], [438, 177]], "service"); centre(250, 160, "1", "service", 16); centre(406, 160, "1", "service", 16);
    pair(270, ["one to many", "workload"], "customer", "order", "order.customer_id");
    arrow([[234, 325], [438, 325]], "workload"); centre(250, 308, "1", "workload", 16); centre(392, 308, "many", "workload", 16);
    pair(418, ["many to many", "storage"], "student", "course", "enrolled.student_id + enrolled.course_id");
    box(266, 448, 140, 50, "enrolled", "config", 18); arrow([[234, 473], [262, 473]], "storage"); arrow([[438, 473], [410, 473]], "storage");
  }, names("Find out which", "The rule", "Do not forget")),
  "transaction": board("Transaction (ACID)", "Ana sends Ben 50: all of it happens, or nothing", [
    ["Atomic: a crash in the middle undoes all.", "Consistent: the rules hold, no balance < 0."],
    ["Isolated: the others see the old numbers", "until COMMIT, never half of it."],
    ["Durable: after COMMIT it survives a power", "cut. It was written to a log first."],
  ], ({ table, text }) => {
    table(80, 126, [222, 80, 80, 130], [["", "Ana", "Ben", "others see"], ["before", "100", "20", "100, 20"], ["BEGIN", "100", "20", "100, 20"], ["Ana − 50", "50", "20", "100, 20"], ["Ben + 50", "50", "70", "100, 20"], ["COMMIT", "50", "70", "50, 70"]], { "3-1": "config", "4-2": "config", 5: "storage" }, 48);
    text(80, 436, "or: the power goes out after \"Ana − 50\"", "access");
    table(80, 470, [222, 80, 80, 130], [["after the restart", "100", "20", "100, 20"]], { 0: "access" }, 48);
  }, names("A and C", "I", "D")),
  "isolation-levels": board("Isolation levels", "What can surprise you while others are writing?", [
    ["You read twice: a row is different, or there", "are more rows. Or it was never committed."],
    ["Read committed for most. Serializable for", "money, seats, stock."],
    ["Serializable may say no: then try again. In", "PostgreSQL, repeatable read hides new rows."],
  ], ({ table, text }) => {
    const [yes, no] = ["can be", "no"];
    table(80, 126, [170, 114, 114, 114], [["", "not committed", "row changed", "new rows"], ["read uncommitted", yes, yes, yes], ["read committed", no, yes, yes], ["repeatable read", no, no, yes], ["serializable", no, no, no]],
      Object.fromEntries([[1, 1, 1], [0, 1, 1], [0, 0, 1], [0, 0, 0]].flatMap((line, r) => line.map((bad, c) => [`${r + 1}-${c + 1}`, bad ? "access" : "storage"]))), 62);
    text(80, 456, "PostgreSQL starts with read committed,\nMySQL (InnoDB) with repeatable read.", undefined, 17); text(80, 520, "safer downwards, but more waiting or retrying", "config", 16);
  }, names("Three surprises", "Which one?", "Watch out")),
  "deadlock": board("Deadlock", "Ana and Ben each wait for what the other one has", [
    ["The database finds the cycle and ends one", "of them with an error. The other goes on."],
    ["Lock in the same order everywhere, such as", "the smallest id first. Keep it short."],
    ["Run the ended one again, from the start.", "Often? Look for the two orders in the log."],
  ], ({ graph, centre, text }) => {
    graph({ Ana: [170, 200, "workload"], one: [490, 200, "other", "row 1"], Ben: [490, 440, "config"], two: [170, 440, "other", "row 2"] }, [["Ana", "one", "workload", "", true], ["Ben", "one", "access", "", true], ["Ben", "two", "config", "", true], ["Ana", "two", "access", "", true]], 92);
    centre(330, 184, "1. has", "workload"); centre(330, 424, "2. has", "config"); text(184, 308, "3. waits for", "access"); text(394, 308, "4. waits for", "access");
    centre(330, 520, "a full circle: nobody can go on", "access");
  }, names("What happens", "Avoid it", "And then")),
  "safe-migration": board("Change a table without a stop", "Rename the column name to full_name while people use the app", [
    ["Old and new app run side by side for a", "while. Both have to work with the table."],
    ["Copy 1,000 rows at a time and rest. Build", "the index without a lock (CONCURRENTLY)."],
    ["Each step alone can be taken back. Only", "the last one cannot: wait a week or two."],
  ], ({ box, text, centre }) => {
    centre(425, 134, "name", undefined, 16); centre(537, 134, "full_name", undefined, 16);
    [["1. Add the column", "read, write", "empty", "other"], ["2. Write to both", "read, write", "write", "config"], ["3. Copy old rows", "read, write", "write", "config"], ["4. Read the new one", "write", "read, write", "workload"], ["5. Drop the old one", "gone", "read, write", "storage"]].forEach(([step, before, after, tone], index) => {
      const y = 156 + index * 78;
      box(80, y, 280, 66, step, tone, 18); box(372, y, 106, 66, before, before === "gone" ? "access" : "other", 15); box(484, y, 106, 66, after, after === "empty" ? "other" : tone, 15);
    });
    text(80, 126, "step", undefined, 16);
  }, names("Why so many steps?", "Gently", "The way back")),
  "slow-query": board("Slow query", "Ask for the plan first: EXPLAIN ANALYZE", [
    ["Turn on the log for slow queries. One that", "runs often can cost more than a slow one."],
    ["Read the plan from the inside out and look", "for the step that takes the most time."],
    ["Test with as many rows as in real life.", "With 100 rows everything is fast."],
  ], ({ box, text, arrow }) => [["reads the whole table", "Index on WHERE", "storage"], ["guess 10, really 90,000", "Run ANALYZE", "workload"], ["sorts on disk", "Index in that order", "storage"], ["same query 100 times", "One JOIN (N + 1)", "config"], ["OFFSET 100000", "Go on after last id", "entry"], ["SELECT *", "Only what you need", "service"]].forEach(([see, fix, tone], index) => {
    const y = 126 + index * 72;
    text(80, y + 18, see, undefined, 17); arrow([[300, y + 30], [342, y + 30]], tone); box(352, y, 240, 60, fix, tone, 18);
  }), names("Find it", "Read the plan", "Watch out")),
};
