// What each template draws. Pure: every drawing is `(run) => { skeleton, ties, icons, files, notes }`, where `run` makes its
// ids new and `notes` are sticky notes, `[{ x, y, data }]`, which the canvas paints itself.
import { INK, MUTED, TONES, arrowPart, cardPart, textPart } from "../../devops/diagramParts.js";
import { parseSqlSchema } from "../../sql-studio/sqlSchema.js";
import { buildSqlScene } from "../../sql-studio/sqlDiagramScene.js";
import { NOTE_COLORS } from "../../canvas/note/noteModel.js";
import { card, drawArchitecture } from "./architectureDrawing.js";

const aws = (group, name) => `/aws-icons/Arch_${group}/32/Arch_${name}_32.svg`;
const NET = "Networking-Content-Delivery", EVENTS = "Application-Integration", DATA = "Databases";
const CLOUD = "/aws-icons/AWS-Cloud_32.svg";
const LAMBDA = aws("Compute", "AWS-Lambda");
const k8s = (kind) => `/kubernetes-icons/k8s--${kind}.svg`;

const SYSTEMS = {
  "aws-web-app": {
    boxes: [
      { title: "AWS", about: "eu-west-1 · in front of the network", icon: CLOUD, tone: "other", cards: [
        card("dns", 0, "entry", aws(NET, "Amazon-Route-53"), "Route 53", "shop.example.com"),
        card("cdn", 1, "entry", aws(NET, "Amazon-CloudFront"), "CloudFront", "CDN", "Caches pages, images"),
        card("files", 2, "storage", aws("Storage", "Amazon-Simple-Storage-Service"), "S3", "Static files"),
      ] },
      { title: "VPC", about: "10.0.0.0/16 · two availability zones", icon: aws(NET, "Amazon-Virtual-Private-Cloud"), tone: "entry", cards: [
        card("balancer", 2, "service", aws(NET, "Elastic-Load-Balancing"), "Load balancer", "Public subnets", "HTTPS 443"),
        card("app", 3, "workload", aws("Compute", "Amazon-EC2-Auto-Scaling"), "EC2 Auto Scaling", "App servers", "2 to 6 instances", "Private subnets"),
        card("cache", 4, "config", aws(DATA, "Amazon-ElastiCache"), "ElastiCache", "Sessions"),
        card("db", 4, "storage", aws(DATA, "Amazon-RDS"), "RDS PostgreSQL", "Main database", "Standby in zone B"),
      ] },
    ],
    links: [["dns", "cdn"], ["cdn", "files"], ["cdn", "balancer"], ["balancer", "app"], ["app", "cache"], ["app", "db"]],
  },
  "serverless-api": {
    boxes: [{ title: "Serverless API", about: "No servers to look after; pay per request", icon: CLOUD, tone: "other", cards: [
      card("app", 0, "other", "user", "Client", "Web and app"),
      card("auth", 1, "access", aws("Security-Identity", "Amazon-Cognito"), "Cognito", "Sign-in", "Gives out tokens"),
      card("api", 1, "entry", aws(NET, "Amazon-API-Gateway"), "API Gateway", "/orders", "GET, POST", "Checks the token"),
      card("read", 2, "workload", LAMBDA, "Lambda", "list-orders"),
      card("write", 2, "workload", LAMBDA, "Lambda", "create-order"),
      card("db", 3, "storage", aws(DATA, "Amazon-DynamoDB"), "DynamoDB", "orders", "Key: customer, date"),
      card("bus", 3, "config", aws(EVENTS, "Amazon-EventBridge"), "EventBridge", "order.created"),
      { ...card("mail", 3, "workload", LAMBDA, "Lambda", "send-receipt"), under: "bus" },
    ] }],
    links: [["app", "auth", true], ["app", "api"], ["api", "read"], ["api", "write"], ["read", "db"], ["write", "db"], ["write", "bus"], ["bus", "mail"]],
  },
  "event-driven": {
    boxes: [{ title: "Order events", about: "Services only know the events, not each other", icon: "split", tone: "config", cards: [
      card("shop", 0, "other", "user", "Client", "Shop"),
      card("orders", 1, "workload", "node", "Service", "orders", "Saves the order first"),
      card("topic", 2, "config", "kafka", "Kafka topic", "order.events", "6 partitions", "Kept 7 days"),
      card("payments", 3, "service", "java", "Consumer", "payments"),
      card("stock", 3, "service", "go", "Consumer", "stock"),
      card("mail", 3, "service", "python", "Consumer", "notifications"),
      card("paydb", 4, "storage", "postgres", "PostgreSQL", "payments"),
      card("stockdb", 4, "storage", "postgres", "PostgreSQL", "stock"),
      card("dead", 4, "access", "bell", "Dead letters", "order.failed", "Retry by hand"),
    ] }],
    links: [["shop", "orders"], ["orders", "topic"], ["topic", "payments"], ["topic", "stock"], ["topic", "mail"], ["payments", "paydb"], ["stock", "stockdb"], ["mail", "dead", true]],
  },
  kubernetes: {
    boxes: [{ title: "shop", about: "Namespace · one address, two apps", icon: k8s("namespace"), tone: "workload", cards: [
      card("ingress", 0, "entry", k8s("ingress"), "Ingress", "shop.example.com", "/ → web", "/api → api"),
      card("web", 1, "service", k8s("service"), "Service", "web", "Port 80"),
      card("api", 1, "service", k8s("service"), "Service", "api", "Port 8080"),
      card("webpods", 2, "workload", k8s("deployment"), "Deployment", "web", "2 pods · nginx"),
      card("apipods", 2, "workload", k8s("deployment"), "Deployment", "api", "3 to 10 pods"),
      card("config", 3, "config", k8s("configmap"), "ConfigMap", "api-settings"),
      card("secret", 3, "access", k8s("secret"), "Secret", "db-password"),
      card("db", 3, "storage", k8s("statefulset"), "StatefulSet", "postgres", "1 pod · 20 GB disk"),
    ] }],
    links: [["ingress", "web"], ["ingress", "api"], ["web", "webpods"], ["api", "apipods"], ["apipods", "config", true], ["apipods", "secret", true], ["apipods", "db"]],
  },
  "url-shortener": {
    boxes: [{ title: "URL shortener", about: "100 reads for every write: keep reads in the cache", icon: "globe", tone: "entry", cards: [
      card("user", 0, "other", "user", "Client", "Browser"),
      card("balancer", 1, "entry", "nginx", "Load balancer", "sho.rt"),
      card("redirect", 2, "workload", "go", "Service", "redirect", "GET /abc123 → 302"),
      card("create", 2, "workload", "go", "Service", "create", "POST /links"),
      card("clicks", 3, "access", "clickhouse", "Analytics", "clicks"),
      card("cache", 3, "config", "redis", "Cache", "Hot links", "code → URL, 24 h"),
      card("keys", 3, "service", "key", "Key service", "Unused codes", "7 characters, base 62"),
      card("db", 4, "storage", "cassandra", "Database", "links", "code, url, owner"),
    ] }],
    links: [["user", "balancer"], ["balancer", "redirect"], ["balancer", "create"], ["redirect", "clicks", true], ["redirect", "cache"], ["cache", "db"], ["create", "keys"], ["keys", "db"]],
  },
  "chat-app": {
    boxes: [{ title: "Chat app", about: "A message is stored first, then sent to who is online", icon: "chat", tone: "service", cards: [
      card("app", 0, "other", "user", "Client", "Phone and web"),
      card("gateway", 1, "entry", "node", "WebSocket", "gateway", "50k connections each"),
      card("presence", 2, "config", "redis", "Presence", "Who is online"),
      card("messages", 2, "workload", "go", "Service", "messages", "In order per chat"),
      card("db", 3, "storage", "cassandra", "Database", "messages", "Key: chat, time"),
      card("bus", 3, "config", "nats", "Pub/sub", "deliver"),
      { ...card("push", 3, "access", "bell", "Push", "APNs and FCM", "Only when offline"), under: "bus" },
    ] }],
    links: [["app", "gateway"], ["gateway", "presence"], ["gateway", "messages"], ["messages", "db"], ["messages", "bus"], ["bus", "push"]],
  },
  "video-upload": {
    boxes: [{ title: "Video upload", about: "The upload never waits for the encoding", icon: "film", tone: "workload", cards: [
      card("user", 0, "other", "user", "Client", "Creator"),
      card("raw", 1, "storage", "minio", "Object storage", "Originals"),
      card("api", 1, "entry", "node", "Service", "upload-api", "Gives a signed link"),
      card("queue", 2, "config", "rabbitmq", "Queue", "encode jobs"),
      card("workers", 3, "workload", "docker", "Workers", "ffmpeg", "1080p, 720p, 480p", "Grow with the queue"),
      card("out", 4, "storage", "minio", "Object storage", "Finished videos"),
      { ...card("cdn", 4, "entry", "globe", "CDN", "Viewers"), under: "out" },
      card("meta", 4, "storage", "postgres", "Database", "videos", "status, length, owner"),
    ] }],
    links: [["user", "raw"], ["user", "api"], ["api", "queue"], ["raw", "workers"], ["queue", "workers"], ["workers", "out"], ["workers", "meta"], ["out", "cdn"]],
  },
};

/* ------------------------------------------------------------------ shapes with words in the middle */

const word = (x, y, text, size = 14, color = MUTED, extra) => textPart(x, y, text, size, color, extra);
const shape = (id, type, [x, y, width, height], text, tone, fontSize = 18, extra = {}) => ({
  ...cardPart({ x, y, width, height }, tone), id, type, roundness: type === "ellipse" ? null : type === "diamond" ? { type: 2 } : { type: 3, value: 14 },
  label: { text, fontSize, fontFamily: 4, strokeColor: INK }, ...extra,
});
const rule = (x, y, dx, dy, extra) => ({ type: "line", x, y, points: [[0, 0], [dx, dy]], width: dx, height: dy, strokeColor: MUTED, strokeWidth: 1, roughness: 0, ...extra });

function flowchart(run) {
  const id = (name) => `tpl-${run}-${name}`;
  const skeleton = [word(80, 40, "Refund request", 28, INK), word(80, 78, "Who decides what, and where it ends", 15)];
  const shapes = [
    ["start", "ellipse", [80, 190, 170, 76], "Request\ncomes in", "entry"], ["days", "diamond", [330, 153, 220, 150], "Within\n30 days?", "config"],
    ["amount", "diamond", [660, 153, 220, 150], "Over\n€ 100?", "config"], ["manager", "rectangle", [990, 60, 200, 84], "Manager looks at it", "workload"],
    ["approved", "diamond", [1270, 27, 190, 150], "Approved?", "config"], ["pay", "rectangle", [990, 312, 200, 84], "Pay the money back", "workload"],
    ["done", "ellipse", [1290, 316, 150, 76], "Done", "storage"], ["no", "rectangle", [340, 420, 200, 84], "Say no,\noffer a voucher", "access"],
  ];
  shapes.forEach(([name, ...rest]) => skeleton.push(shape(id(name), ...rest)));
  const ties = [
    ["start", "days", [[250, 228], [330, 228]]], ["days", "amount", [[550, 228], [660, 228]]], ["days", "no", [[440, 303], [440, 420]]],
    ["amount", "manager", [[770, 153], [770, 102], [990, 102]]], ["amount", "pay", [[770, 303], [770, 354], [990, 354]]],
    ["manager", "approved", [[1190, 102], [1270, 102]]], ["approved", "pay", [[1365, 177], [1365, 236], [1090, 236], [1090, 312]]],
    ["approved", "no", [[1460, 102], [1510, 102], [1510, 554], [440, 554], [440, 504]]],
    ["pay", "done", [[1190, 354], [1290, 354]]], ["no", "done", [[540, 462], [1365, 462], [1365, 392]]],
  ].map(([from, to, path], index) => {
    skeleton.push(arrowPart(id(`arrow-${index}`), path, MUTED));
    return { id: id(`arrow-${index}`), from: id(from), to: id(to) };
  });
  const [YES, NO] = [TONES.storage[0], TONES.access[0]];
  [[588, 202, "Yes", YES], [452, 350, "No", NO], [782, 76, "Yes", YES], [782, 326, "No", NO], [1220, 210, "Yes", YES], [1472, 76, "No", NO]]
    .forEach(([x, y, text, color]) => skeleton.push(word(x, y, text, 16, color)));
  return { skeleton, ties };
}

function sequence(run) {
  const x = (index) => 170 + index * 290;
  const skeleton = [word(80, 30, "Sign in with a code", 28, INK)];
  [["Browser", "other"], ["Web app", "workload"], ["Sign-in service", "entry"], ["Database", "storage"]].forEach(([name, tone], index) => {
    const groupIds = [`tpl-${run}-lane-${index}`]; // a column moves as one
    skeleton.push(rule(x(index), 156, 0, 540, { strokeStyle: "dashed", groupIds }));
    if (index === 1 || index === 2) {
      const bars = index === 1 ? [[190, 490]] : [[250, 130], [490, 130]];
      bars.forEach(([y, height]) => skeleton.push(cardPart({ x: x(index) - 7, y, width: 14, height }, tone, { roundness: null, groupIds })));
    }
    skeleton.push(shape(`tpl-${run}-who-${index}`, "rectangle", [x(index) - 90, 92, 180, 64], name, tone, 20, { groupIds }));
  });
  [[0, 1, 200, "Opens the page"], [1, 2, 260, "Asks for a code"], [2, 3, 310, "Stores it for 10 minutes"], [2, 0, 370, "Sends the code by email", true], [0, 1, 440, "Types the code"],
    [1, 2, 500, "Is it right?"], [2, 3, 550, "Looks it up"], [2, 1, 610, "Yes, here is a token", true], [1, 0, 665, "Signed in", true]].forEach(([from, to, y, text, answer], index) => {
    const step = to > from ? 7 : -7;
    const [start, end] = [x(from) + (from ? step : 0), x(to) - (to && to < 3 ? step : 0)];
    const groupIds = [`tpl-${run}-call-${index}`];
    skeleton.push(arrowPart(`tpl-${run}-arrow-${index}`, [[start, y], [end, y]], answer ? MUTED : INK, { dashed: Boolean(answer), extra: { groupIds } }));
    skeleton.push(word(Math.min(start, end) + 16, y - 24, `${index + 1}  ${text}`, 15, INK, { groupIds }));
  });
  return { skeleton };
}

const SCHEMA = `CREATE TABLE customers (id INT PRIMARY KEY, email VARCHAR(120) UNIQUE NOT NULL, name VARCHAR(80));
CREATE TABLE products (id INT PRIMARY KEY, title VARCHAR(120) NOT NULL, price DECIMAL(10,2) NOT NULL, stock INT NOT NULL);
CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT NOT NULL REFERENCES customers(id), status VARCHAR(20) NOT NULL, placed_at TIMESTAMP);
CREATE TABLE order_items (order_id INT REFERENCES orders(id), product_id INT REFERENCES products(id), quantity INT NOT NULL, PRIMARY KEY (order_id, product_id));
CREATE TABLE payments (id INT PRIMARY KEY, order_id INT NOT NULL REFERENCES orders(id), amount DECIMAL(10,2) NOT NULL, paid_at TIMESTAMP);`;

function retrospective() {
  const skeleton = [word(80, 30, "Sprint retrospective", 28, INK), word(80, 68, "5 minutes to write, 15 to talk, pick two actions", 15)];
  const [yellow, pink, green, blue] = NOTE_COLORS.map(([color]) => color);
  const notes = [];
  [["Went well", "storage", green, ["Shipped search on time", "Pairing on the hard parts", "Fewer bugs after release"]], ["Did not go well", "access", pink, ["Tests were slow", "Goals changed halfway"]],
    ["Try next", "workload", blue, ["Demo every Friday", "Smaller tasks", "One person on support"]], ["Actions", "config", yellow, ["Cut test time in half (Sam)", "Freeze goals on Monday (Ana)"]]].forEach(([title, tone, color, texts], column) => {
    const x = 80 + column * 448;
    skeleton.push(cardPart({ x, y: 116, width: 428, height: 416 }, tone), word(x + 22, 130, title, 24, TONES[tone][0]));
    texts.forEach((text, index) => notes.push({ x: x + 14 + (index % 2) * 200, y: 172 + Math.floor(index / 2) * 176, data: { text, color, width: 200, height: 170 } }));
  });
  return { skeleton, notes };
}

function userJourney() {
  const skeleton = [word(80, 30, "Buying the first ticket", 28, INK), word(80, 68, "Mia, 24, on her phone in the tram", 15)];
  const width = 236;
  const left = (index) => 160 + index * (width + 18);
  [["Step", 136], ["Does", 222], ["Feels", 356], ["Idea", 520]].forEach(([text, y]) => skeleton.push(word(80, y, text, 17)));
  const moods = [["Finds us", "workload", "Sees a friend's story", 0.35, "Open the link faster"], ["Looks around", "service", "Scrolls the events", 0.2, "Filter by date"], ["Picks a seat", "entry", "Zooms into the plan", 0.75, "Bigger plan on phones"],
    ["Pays", "config", "Types the card number", 0.9, "Add Apple Pay"], ["Gets the ticket", "storage", "Saves it to the wallet", 0.08, "Share with friends"]].map(([step, tone, does, mood, idea], index) => {
    const x = left(index);
    skeleton.push(shape(undefined, "rectangle", [x, 116, width, 60], step, tone, 20), shape(undefined, "rectangle", [x, 196, width, 70], does, "other", 16), shape(undefined, "rectangle", [x, 492, width, 70], idea, "config", 16, { strokeStyle: "dashed" }));
    return [x + width / 2, 304 + mood * 130, mood < 0.5 ? "storage" : "access"];
  });
  const [x, y] = moods[0];
  const points = moods.map(([px, py]) => [px - x, py - y]);
  const heights = points.map((point) => point[1]);
  skeleton.push(rule(left(0), 369, left(4) + width - left(0), 0, { strokeStyle: "dashed" }));
  skeleton.push({ type: "line", x, y, points, width: points[4][0], height: Math.max(...heights) - Math.min(...heights), strokeColor: TONES.workload[0], strokeWidth: 3, roughness: 0, roundness: { type: 2 } });
  moods.forEach(([px, py, tone]) => skeleton.push({ ...cardPart({ x: px - 13, y: py - 13, width: 26, height: 26 }, tone), type: "ellipse", roundness: null, strokeWidth: 2.5 }));
  return { skeleton };
}

function roadmap() {
  const skeleton = [word(80, 30, "Roadmap", 28, INK), word(80, 68, "Three teams, six months", 15)];
  const [left, month] = [200, 200];
  ["January", "February", "March", "April", "May", "June"].forEach((name, index) => {
    skeleton.push(rule(left + index * month, 124, 0, 420, { strokeColor: "#cbd5e1" }), word(left + index * month + 12, 126, name, 18, INK));
  });
  [["App", "workload", [[0, 2, "New checkout", 0], [2, 2, "Offline tickets", 0], [1, 2.5, "Faster start", 1], [4.2, 1.8, "Widgets", 1]]], ["Platform", "entry", [[0, 3, "Move to one database", 0], [3, 3, "Public API", 0], [2, 1.8, "Usage limits", 1]]],
    ["Growth", "config", [[0.5, 1.5, "Referral codes", 0], [2.5, 2, "Email series", 0], [4, 2, "Launch in Spain", 1]]]].forEach(([team, tone, bars], index) => {
    const y = 170 + index * 126;
    skeleton.push(word(80, y + 38, team, 20, TONES[tone][0]));
    bars.forEach(([from, length, text, lane]) => skeleton.push(shape(undefined, "rectangle", [left + from * month + 6, y + lane * 56, length * month - 12, 46], text, tone, 16)));
  });
  const [x, pink] = [left + 4 * month, TONES.access[0]];
  skeleton.push({ type: "diamond", x: x - 11, y: 96, width: 22, height: 22, strokeColor: pink, backgroundColor: pink, fillStyle: "solid", strokeWidth: 1, roughness: 0 }, word(x + 18, 96, "Big release", 15, pink));
  return { skeleton };
}

function designInterview() {
  const skeleton = [word(80, 30, "Design a …", 28, INK), word(80, 68, "45 minutes: 5 for questions, 5 for numbers, 25 for the drawing, 10 for trade-offs", 15)];
  [["1  Questions", "workload", ["Who uses it, and how many?", "What must it do? What can wait?", "How fast? How often may it fail?", "Is old data ever wrong to show?"]],
    ["2  Numbers", "storage", ["Users a day × requests each", "Reads for every write", "Size of one item × items a year", "Busiest hour = average × 3"]],
    ["3  Parts", "entry", ["Client → load balancer → service", "Which data store, and why?", "What to cache, for how long?", "What can happen later, in a queue?"]],
    ["4  Trade-offs", "config", ["What breaks first at 10× traffic?", "What if one part is down?", "What did you give up, and why?", "What would you watch and measure?"]]].forEach(([title, tone, lines], index) => {
    const [x, y] = [80 + (index % 2) * 560, 116 + Math.floor(index / 2) * 260];
    skeleton.push(cardPart({ x, y, width: 536, height: 236 }, tone), word(x + 24, y + 18, title, 24, TONES[tone][0]));
    skeleton.push(word(x + 24, y + 66, lines.map((line) => `•  ${line}`).join("\n"), 18, INK, { lineHeight: 1.9 }));
  });
  return { skeleton };
}

const DRAWINGS = {
  ...Object.fromEntries(Object.entries(SYSTEMS).map(([id, system]) => [id, (run) => drawArchitecture(system, run)])),
  flowchart, sequence, retrospective, "user-journey": userJourney, roadmap, "design-interview": designInterview,
  database: (run) => buildSqlScene(parseSqlSchema(SCHEMA), { newId: () => run }),
};

/** `{ skeleton, ties, icons, files, notes }` of a template, or null when there is none with that id. */
export function templateDrawing(id, run = Math.random().toString(36).slice(2, 13)) {
  return Object.hasOwn(DRAWINGS, id) ? { ties: [], icons: [], files: [], notes: [], ...DRAWINGS[id](run) } : null;
}
