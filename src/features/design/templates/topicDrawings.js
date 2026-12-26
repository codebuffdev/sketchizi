// Drawings about AI, networks and databases: systems as boxes with arrows, and boards with a worked example. Pure.
import { card, system } from "./architectureDrawing.js";
import { board } from "./boardParts.js";

const names = (...titles) => titles.map((title, index) => [title, ["workload", "storage", "config"][index]]);

export const TOPIC_SYSTEMS = {
  "rag": system("Ask your documents", "Find the right pieces first, then let the model answer from them", "search", "entry", [
    card("docs", 0, 0, "other", "file", "Your files", "Documents"),
    card("user", 0, 1, "other", "user", "Client", "Question"),
    card("model", 0, 2, "entry", "spark", "Language model", "Answer", "Names its sources"),
    card("split", 1, 0, "service", "split", "Prepare", "Cut in pieces", "With a little overlap"),
    card("search", 1, 1, "workload", "search", "Service", "Find the best 5", "By meaning and by word", "Only what they may see"),
    card("prompt", 1, 2, "workload", "file", "Prompt", "Question + pieces"),
    card("embed", 2, 0, "service", "gear", "Embedding model", "Text → numbers"),
    card("index", 2, 1, "storage", "database", "Vector index", "Pieces by meaning"),
  ], [["docs", "split"], ["split", "embed"], ["embed", "index"], ["user", "search"], ["search", "index"], ["search", "prompt"], ["prompt", "model"], ["model", "user"]]),
  "ai-agent": system("AI agent", "A model in a loop: decide, use a tool, look at the result, go on", "spark", "entry", [
    card("user", 0, 1, "other", "user", "Client", "Goal"),
    card("answer", 0, 2, "other", "file", "When done", "Result"),
    card("memory", 1, 0, "storage", "database", "Memory", "Notes so far", "Short, or it loses track"),
    card("agent", 1, 1, "entry", "spark", "Language model", "What is next?", "Again until it is done"),
    card("limits", 1, 2, "access", "shield", "After each step", "Done, or too much?", "Steps, money, time"),
    card("search", 2, 0, "service", "search", "Tool", "Search"),
    card("code", 2, 1, "service", "gear", "Tool", "Run code", "In a closed box"),
    card("apps", 2, 2, "service", "server", "Tool", "Your apps", "Least rights it needs"),
  ], [["user", "agent"], ["agent", "memory"], ["agent", "limits"], ["agent", "search"], ["agent", "code"], ["agent", "apps"], ["limits", "answer"]]),
  "agent-team": system("Team of agents", "One plans and hands out, the others each do one thing", "split", "service", [
    card("user", 0, 1, "other", "user", "Client", "Big task"),
    card("result", 0, 2, "other", "file", "When it is good", "Result"),
    card("notes", 1, 0, "storage", "file", "Shared", "Plan and findings"),
    card("lead", 1, 1, "entry", "spark", "Lead agent", "Plan, hand out", "Clear task, clear answer"),
    card("review", 1, 2, "access", "shield", "Reviewer", "Is it right?", "Fresh eyes, own prompt"),
    card("research", 2, 0, "workload", "search", "Agent", "Look things up"),
    card("write", 2, 1, "workload", "file", "Agent", "Write"),
    card("check", 2, 2, "workload", "gear", "Agent", "Run the tests"),
  ], [["user", "lead"], ["lead", "notes"], ["lead", "research"], ["lead", "write"], ["lead", "check"], ["lead", "review"], ["review", "result"]]),
  "prompt-router": system("Prompt router", "Easy questions go to a small model, hard ones to a large one", "split", "workload", [
    card("user", 0, 0, "other", "user", "Client", "Message"),
    card("guard", 0, 1, "access", "shield", "Check", "Allowed?", "Length, private data"),
    card("examples", 1, 0, "storage", "file", "Examples", "What goes where"),
    card("router", 1, 1, "workload", "split", "Small, fast model", "Which kind?", "Answers with one word"),
    card("log", 1, 2, "storage", "database", "Log", "Choice, cost", "Shows wrong turns"),
    card("small", 2, 0, "entry", "spark", "Easy", "Small model"),
    card("large", 2, 1, "entry", "spark", "Hard", "Large model"),
    card("human", 2, 2, "other", "user", "Not sure", "A person"),
  ], [["user", "guard"], ["guard", "router"], ["examples", "router"], ["router", "log", true], ["router", "small"], ["router", "large"], ["router", "human", true]]),
  "draft-and-check": system("Draft and check", "One model writes, another one judges, until it is good enough", "shield", "storage", [
    card("task", 0, 1, "other", "user", "Client", "Task"),
    card("rules", 1, 0, "config", "file", "Written down", "What is good?", "Yes or no questions"),
    card("writer", 1, 1, "entry", "spark", "Model", "Writer"),
    card("rounds", 1, 2, "access", "stop", "Limit", "At most 3 rounds", "Then ask a person"),
    card("done", 2, 0, "storage", "file", "All yes", "Result"),
    card("judge", 2, 1, "workload", "shield", "Model or test", "Judge"),
    card("notes", 2, 2, "service", "chat", "Some no", "What to change"),
  ], [["task", "writer"], ["writer", "judge"], ["rules", "judge"], ["judge", "done"], ["judge", "notes"], ["notes", "rounds"], ["rounds", "writer"]]),
  "llm-gateway": system("Models in production", "One door to all models: checks, limits, logs", "server", "workload", [
    card("apps", 0, 0, "other", "server", "Clients", "Your apps"),
    card("gateway", 0, 1, "entry", "nginx", "Gateway", "One address", "Keeps the model keys"),
    card("budget", 0, 2, "config", "money", "Limits", "Budget per team"),
    card("cache", 1, 0, "config", "redis", "Cache", "Same question again"),
    card("checks", 1, 1, "access", "shield", "Before and after", "Checks", "Private data, attacks"),
    card("log", 1, 2, "storage", "database", "Log", "Prompt, answer, cost"),
    card("first", 2, 0, "service", "spark", "Provider A", "First choice"),
    card("second", 2, 1, "service", "spark", "Provider B", "When A is down"),
    card("scores", 2, 2, "workload", "chart", "Each day", "Score a sample", "Gets worse? You see it"),
  ], [["apps", "gateway"], ["gateway", "budget"], ["gateway", "checks"], ["checks", "cache"], ["checks", "log"], ["checks", "first"], ["checks", "second", true], ["log", "scores"]]),
  "train-a-model": system("Train a model", "From raw data to a model in use, and round again", "gear", "config", [
    card("raw", 0, 0, "other", "database", "Source", "Raw data"),
    card("clean", 0, 1, "service", "gear", "Prepare", "Clean, label", "Most of the work"),
    card("split", 0, 2, "service", "split", "Split", "Train and test", "Never mix the two"),
    card("registry", 1, 0, "storage", "file", "Registry", "Model, version 7", "With its data and code"),
    card("test", 1, 1, "access", "shield", "Test", "Better than now?"),
    card("train", 1, 2, "workload", "gear", "GPUs", "Train", "Try some settings"),
    card("serve", 2, 0, "entry", "server", "Service", "Predictions", "First to 5% of users"),
    card("watch", 2, 1, "workload", "chart", "Monitor", "Still right?", "The world changes"),
    card("again", 2, 2, "other", "database", "New data", "Next round"),
  ], [["raw", "clean"], ["clean", "split"], ["split", "train"], ["split", "test", true], ["train", "test"], ["test", "registry"], ["registry", "serve"], ["serve", "watch"], ["watch", "again"]]),

  "dns-lookup": system("DNS lookup", "From a name to an address, one question at a time", "search", "entry", [
    card("own", 0, 0, "config", "file", "First look", "Own cache"),
    card("laptop", 0, 1, "other", "user", "Client", "www.example.com?"),
    card("site", 0, 2, "workload", "server", "At last", "Web server", "203.0.113.10"),
    card("cache", 1, 0, "config", "database", "Cache", "Asked before?", "Kept as long as the TTL"),
    card("resolver", 1, 1, "entry", "search", "Provider or public", "Resolver", "Asks for you"),
    card("root", 2, 0, "storage", "globe", "Root server", "Who does .com?"),
    card("top", 2, 1, "storage", "globe", ".com server", "Who does example?"),
    card("zone", 2, 2, "storage", "globe", "example.com server", "www is …10", "The one that knows"),
  ], [["laptop", "own"], ["laptop", "resolver"], ["laptop", "site"], ["resolver", "cache"], ["resolver", "root"], ["resolver", "top"], ["resolver", "zone"]]),
  "home-network": system("Home network", "Many devices behind one public address (NAT)", "server", "service", [
    card("laptop", 0, 0, "other", "user", "Wi-Fi", "Laptop", "192.168.1.10"),
    card("phone", 0, 1, "other", "user", "Wi-Fi", "Phone", "192.168.1.11"),
    card("printer", 0, 2, "other", "file", "Cable", "Printer", "192.168.1.12"),
    card("table", 1, 0, "config", "file", "NAT table", "Who asked what?", ".10 port 51000 → 40001", ".11 port 51000 → 40002"),
    card("router", 1, 1, "service", "split", "Router", "192.168.1.1", "Outside: 203.0.113.5"),
    card("dhcp", 1, 2, "service", "key", "DHCP", "Hands out addresses", "New device? Next free one"),
    card("site", 2, 0, "workload", "server", "Internet", "Web server", "Sees only 203.0.113.5"),
    card("provider", 2, 1, "entry", "globe", "Line", "Internet provider"),
  ], [["laptop", "router"], ["phone", "router"], ["printer", "router"], ["router", "table"], ["router", "dhcp"], ["router", "provider"], ["provider", "site"]]),
  "office-vlans": system("Office network", "One set of switches, several networks that cannot see each other (VLANs)", "server", "workload", [
    card("internet", 0, 0, "other", "globe", "Outside", "Internet"),
    card("firewall", 0, 1, "access", "shield", "Firewall", "Rules between VLANs", "Guests: internet only"),
    card("core", 0, 2, "workload", "split", "Core switch", "Trunk to all", "Each frame has a tag"),
    card("wifi", 1, 0, "service", "globe", "Access point", "Wi-Fi", "One name per VLAN"),
    card("floor", 1, 1, "workload", "split", "Switch", "Floor 1"),
    card("room", 1, 2, "workload", "split", "Switch", "Server room"),
    card("guests", 2, 0, "config", "user", "VLAN 20", "Guests", "10.0.20.0/24"),
    card("staff", 2, 1, "storage", "user", "VLAN 10", "Staff", "10.0.10.0/24"),
    card("servers", 2, 2, "entry", "server", "VLAN 30", "Servers", "10.0.30.0/24"),
  ], [["internet", "firewall"], ["firewall", "core"], ["core", "floor"], ["core", "room"], ["floor", "wifi"], ["wifi", "guests"], ["floor", "staff"], ["room", "servers"]]),
  "dmz": system("Two firewalls", "What the world may reach stands apart from what it may not (DMZ)", "shield", "access", [
    card("visitors", 0, 0, "other", "globe", "Outside", "Internet"),
    card("outer", 0, 1, "access", "shield", "Outer firewall", "Ports 443 and 25"),
    card("log", 0, 2, "storage", "file", "Log", "Who knocked?"),
    card("mail", 1, 0, "config", "mail", "In between", "Mail relay"),
    card("proxy", 1, 1, "config", "nginx", "In between", "Reverse proxy", "Holds no data"),
    card("inner", 1, 2, "access", "shield", "Inner firewall", "Only from the proxy", "Only to one port"),
    card("backup", 2, 0, "storage", "file", "Inside", "Backups"),
    card("db", 2, 1, "storage", "postgres", "Inside", "Database", "Only the app gets in"),
    card("app", 2, 2, "workload", "server", "Inside", "App servers"),
  ], [["visitors", "outer"], ["outer", "log", true], ["outer", "mail"], ["outer", "proxy"], ["proxy", "inner"], ["inner", "app"], ["app", "db"], ["db", "backup", true]]),
  "vpn": system("VPN", "A sealed tunnel through a network you do not trust", "key", "storage", [
    card("laptop", 0, 0, "other", "user", "In a café", "Laptop"),
    card("client", 0, 1, "storage", "key", "On the laptop", "VPN client", "Seals each packet"),
    card("wifi", 0, 2, "access", "globe", "Not trusted", "Open Wi-Fi", "Sees where to, not what"),
    card("signin", 1, 0, "access", "shield", "Sign-in", "Who is it?", "Key and a second step"),
    card("server", 1, 1, "storage", "key", "In the office", "VPN server", "Opens the packets"),
    card("internet", 1, 2, "access", "globe", "Not trusted", "Internet"),
    card("names", 2, 0, "workload", "search", "Inside", "Office DNS"),
    card("files", 2, 1, "workload", "file", "Inside", "Files"),
    card("apps", 2, 2, "workload", "server", "Inside", "Apps"),
  ], [["laptop", "client"], ["client", "wifi"], ["wifi", "internet"], ["internet", "server"], ["server", "signin"], ["server", "names"], ["server", "files"], ["server", "apps"]]),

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
};

const LAYERS = [["7  Application", "HTTP, DNS, mail", "entry"], ["6  Presentation", "formats, encryption", "entry"], ["5  Session", "who is talking", "entry"], ["4  Transport", "TCP, UDP: ports", "workload"],
  ["3  Network", "IP: routers", "storage"], ["2  Data link", "Ethernet, Wi-Fi: switches", "config"], ["1  Physical", "cables, light, radio", "access"]];

export const TOPIC_BOARDS = {
  "neural-network": board("Neural network", "Numbers go in on the left, a decision comes out on the right", [
    ["Each line has a weight. A node adds up", "number × weight and bends the result."],
    ["Guess, measure how wrong it was, move each", "weight a little the right way. Repeat."],
    ["Perfect on known data, bad on new data?", "It learned by heart: more data, smaller net."],
  ], ({ graph, centre, text }) => {
    const layers = [[3, 120, "workload", "in"], [4, 260, "service", "hidden"], [4, 400, "service", "hidden"], [2, 540, "storage", "out"]];
    const nodes = {}, links = [];
    layers.forEach(([count, x, tone, name], layer) => {
      for (let index = 0; index < count; index += 1) {
        nodes[`${layer}${index}`] = [x, 320 + (index - (count - 1) / 2) * 88, tone, ""];
        if (layer === 3) text(x + 32, 308 + (index - 0.5) * 88, ["cat", "dog"][index], tone);
        if (layer) for (let from = 0; from < layers[layer - 1][0]; from += 1) links.push([`${layer - 1}${from}`, `${layer}${index}`]);
      }
      centre(x, 520, name, tone);
    });
    graph(nodes, links, 46);
  }, names("What it does", "How it learns", "Watch out")),
  "inside-llm": board("Inside a language model", "It guesses the next piece of text, over and over", [
    ["Each word looks at the ones before it and", "takes what matters: \"it\" finds \"cat\"."],
    ["Low temperature: nearly always the top one.", "High: more variety, more mistakes."],
    ["It knows what is likely, not what is true.", "Give it sources, and check."],
  ], ({ row, text, box, arrow }) => {
    row(80, 126, ["The", "cat", "sat", "on", "the"], {}, 84);
    text(510, 150, "tokens", undefined, 16);
    arrow([[287, 208], [287, 226]]); box(80, 230, 414, 42, "each token becomes a list of numbers", "workload", 16);
    arrow([[287, 274], [287, 292]]); box(80, 296, 414, 42, "attention: look at the words before", "entry", 16); box(80, 344, 414, 42, "a small network for each word", "entry", 16);
    text(510, 330, "× many\nlayers", "entry", 16);
    arrow([[287, 388], [287, 406]]);
    [["mat", 62], ["sofa", 21], ["roof", 9]].forEach(([word, share], index) => { text(80, 418 + index * 42, word, index ? undefined : "storage"); box(150, 412 + index * 42, share * 4.4, 32, "", index ? "other" : "storage"); text(162 + share * 4.4, 418 + index * 42, `${share}%`, index ? undefined : "storage", 16); });
  }, names("Attention", "Choosing the word", "Watch out")),

  "network-layers": board("Network layers", "Seven jobs, one on top of the other (OSI)", [
    ["Each layer packs the one above into its own", "envelope. The other side unpacks them."],
    ["Start at the bottom: cable, address, route,", "port, name. Then blame the app."],
    ["The internet lives with four: link, internet,", "transport, application (5 to 7 in one)."],
  ], ({ box, text }) => LAYERS.forEach(([name, what, tone], index) => { box(80, 126 + index * 61, 210, 54, name, tone, 18); text(310, 141 + index * 61, what, tone); }), names("How it works", "Finding a fault", "In real life")),
  "tcp-handshake": board("TCP handshake", "Three messages, then both know the other one listens", [
    ["Both pick a start number and say which byte", "they expect next. So nothing is lost or mixed."],
    ["No answer in time: send it again.", "Too much for the other side: slow down."],
    ["It takes a round trip before any data.", "Calls and games often use UDP instead."],
  ], ({ sequence }) => sequence([["Client", "workload"], ["Server", "storage"]], [[0, 1, "SYN: I start at 100", "workload"], [1, 0, "SYN + ACK: I start at 300, next 101", "storage"], [0, 1, "ACK: next 301", "workload"], [0, 1, "20 bytes, from 101", "config"], [1, 0, "ACK: next 121", "storage"], [0, 1, "FIN: I am done", "access"]]), names("The numbers", "When it goes wrong", "Good to know")),
  "tls-handshake": board("TLS handshake", "How a browser and a server agree on a secret in the open (HTTPS)", [
    ["The certificate shows whose server it is,", "signed by someone the browser trusts."],
    ["Both make the same key from the two halves.", "Who listens has the halves, not the key."],
    ["Version 1.3 needs one round trip.", "The name of the site is often still visible."],
  ], ({ sequence }) => sequence([["Browser", "workload"], ["Server", "storage"]], [[0, 1, "hello, my half of a key", "workload"], [1, 0, "my half, certificate, signature", "storage"], [0, 1, "checked: finished", "workload"], [0, 1, "sealed: GET /", "config", true], [1, 0, "sealed: 200 and the page", "config", true]]), names("Who are you?", "The secret", "Good to know")),
  "subnets": board("Subnets", "Cut 192.168.10.0/24 into four equal parts", [
    ["The number after / is how many bits are fixed.", "One bit more: half the addresses."],
    ["First address: the network itself. Last one:", "everybody (broadcast). So minus 2."],
    ["Leave room to grow, and never use the same", "range in two networks you may join."],
  ], ({ box, text, table }) => {
    box(80, 126, 512, 44, "/24: .0 – .255", "workload", 17);
    [[".0 – .63", "storage"], [".64 – .127", "service"], [".128 – .191", "config"], [".192 – .255", "entry"]].forEach(([part, tone], index) => box(80 + index * 128, 178, 124, 44, part, tone, 16));
    text(80, 242, "the first /26", "storage");
    [[".0", "network", "access"], [".1 – .62", "62 devices", "storage"], [".63", "broadcast", "access"]].reduce((x, [address, what, tone], index) => { const width = index === 1 ? 260 : 122; box(x, 272, width, 44, address, tone, 16); text(x + 8, 322, what, tone, 15); return x + width + 4; }, 80);
    table(80, 362, [100, 220, 160], [["size", "mask", "devices"], ["/24", "255.255.255.0", "254"], ["/25", "255.255.255.128", "126"], ["/26", "255.255.255.192", "62"], ["/27", "255.255.255.224", "30"]], { 3: "storage" }, 38);
  }, names("How it works", "Two are taken", "Watch out")),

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
};
