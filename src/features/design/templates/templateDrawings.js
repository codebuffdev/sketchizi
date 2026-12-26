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
      { title: "AWS", about: "eu-west-1 · at the edge", icon: CLOUD, tone: "other", cards: [
        card("dns", 0, 0, "entry", aws(NET, "Amazon-Route-53"), "Route 53", "shop.example.com"),
        card("cdn", 0, 1, "entry", aws(NET, "Amazon-CloudFront"), "CloudFront", "CDN", "Caches pages, images"),
        card("files", 0, 2, "storage", aws("Storage", "Amazon-Simple-Storage-Service"), "S3", "Static files"),
      ] },
      { title: "VPC", about: "10.0.0.0/16 · two availability zones", icon: aws(NET, "Amazon-Virtual-Private-Cloud"), tone: "entry", side: true, cards: [
        card("balancer", 1, 1, "service", aws(NET, "Elastic-Load-Balancing"), "Load balancer", "Public subnets", "HTTPS 443"),
        card("app", 1, 2, "workload", aws("Compute", "Amazon-EC2-Auto-Scaling"), "EC2 Auto Scaling", "App servers", "2 to 6 instances", "Private subnets"),
        card("cache", 2, 1, "config", aws(DATA, "Amazon-ElastiCache"), "ElastiCache", "Sessions"),
        card("db", 2, 2, "storage", aws(DATA, "Amazon-RDS"), "RDS PostgreSQL", "Main database", "Standby in zone B"),
      ] },
    ],
    links: [["dns", "cdn"], ["cdn", "files"], ["cdn", "balancer"], ["balancer", "app"], ["app", "cache"], ["app", "db"]],
  },
  "serverless-api": {
    boxes: [{ title: "Serverless API", about: "No servers to look after; pay per request", icon: CLOUD, tone: "other", cards: [
      card("auth", 0, 0, "access", aws("Security-Identity", "Amazon-Cognito"), "Cognito", "Sign-in", "Gives out tokens"),
      card("app", 0, 1, "other", "user", "Client", "Web and app"),
      card("api", 0, 2, "entry", aws(NET, "Amazon-API-Gateway"), "API Gateway", "/orders", "GET, POST", "Checks the token"),
      card("read", 1, 0, "workload", LAMBDA, "Lambda", "list-orders"),
      card("write", 1, 1, "workload", LAMBDA, "Lambda", "create-order"),
      card("db", 2, 0, "storage", aws(DATA, "Amazon-DynamoDB"), "DynamoDB", "orders", "Key: customer, date"),
      card("bus", 2, 1, "config", aws(EVENTS, "Amazon-EventBridge"), "EventBridge", "order.created"),
      card("mail", 2, 2, "workload", LAMBDA, "Lambda", "send-receipt"),
    ] }],
    links: [["app", "auth", true], ["app", "api"], ["api", "read"], ["api", "write"], ["read", "db"], ["write", "db"], ["write", "bus"], ["bus", "mail"]],
  },
  "event-driven": {
    boxes: [{ title: "Order events", about: "Services only know the events, not each other", icon: "split", tone: "config", cards: [
      card("shop", 0, 0, "other", "user", "Client", "Shop"),
      card("orders", 0, 1, "workload", "node", "Service", "orders", "Saves the order first"),
      card("topic", 0, 2, "config", "kafka", "Kafka topic", "order.events", "6 partitions", "Kept 7 days"),
      card("payments", 1, 0, "service", "java", "Consumer", "payments"),
      card("stock", 1, 1, "service", "go", "Consumer", "stock"),
      card("mail", 1, 2, "service", "python", "Consumer", "notifications"),
      card("paydb", 2, 0, "storage", "postgres", "PostgreSQL", "payments"),
      card("stockdb", 2, 1, "storage", "postgres", "PostgreSQL", "stock"),
      card("dead", 2, 2, "access", "bell", "Dead letters", "order.failed", "Retry by hand"),
    ] }],
    links: [["shop", "orders"], ["orders", "topic"], ["topic", "payments"], ["topic", "stock"], ["topic", "mail"], ["payments", "paydb"], ["stock", "stockdb"], ["mail", "dead", true]],
  },
  kubernetes: {
    boxes: [{ title: "shop", about: "Namespace · one address, two apps", icon: k8s("namespace"), tone: "workload", cards: [
      card("web", 0, 0, "service", k8s("service"), "Service", "web", "Port 80"),
      card("ingress", 0, 1, "entry", k8s("ingress"), "Ingress", "shop.example.com", "/ → web", "/api → api"),
      card("api", 0, 2, "service", k8s("service"), "Service", "api", "Port 8080"),
      card("webpods", 1, 0, "workload", k8s("deployment"), "Deployment", "web", "2 pods · nginx"),
      card("apipods", 1, 2, "workload", k8s("deployment"), "Deployment", "api", "3 to 10 pods"),
      card("config", 2, 0, "config", k8s("configmap"), "ConfigMap", "api-settings"),
      card("secret", 2, 1, "access", k8s("secret"), "Secret", "db-password"),
      card("db", 2, 2, "storage", k8s("statefulset"), "StatefulSet", "postgres", "1 pod · 20 GB disk"),
    ] }],
    links: [["ingress", "web"], ["ingress", "api"], ["web", "webpods"], ["api", "apipods"], ["apipods", "config", true], ["apipods", "secret", true], ["apipods", "db"]],
  },
  "url-shortener": {
    boxes: [{ title: "URL shortener", about: "100 reads for every write: keep reads in the cache", icon: "globe", tone: "entry", cards: [
      card("user", 0, 0, "other", "user", "Client", "Browser"),
      card("balancer", 0, 1, "entry", "nginx", "Load balancer", "sho.rt"),
      card("redirect", 1, 0, "workload", "go", "Service", "redirect", "GET /abc123 → 302"),
      card("create", 1, 1, "workload", "go", "Service", "create", "POST /links"),
      card("keys", 1, 2, "service", "key", "Key service", "Unused codes", "7 characters, base 62"),
      card("clicks", 2, 0, "access", "clickhouse", "Analytics", "clicks"),
      card("cache", 2, 1, "config", "redis", "Cache", "Hot links", "code → URL, 24 h"),
      card("db", 2, 2, "storage", "cassandra", "Database", "links", "code, url, owner"),
    ] }],
    links: [["user", "balancer"], ["balancer", "redirect"], ["balancer", "create"], ["redirect", "clicks", true], ["redirect", "cache"], ["cache", "db"], ["create", "keys"], ["keys", "db"]],
  },
  "chat-app": {
    boxes: [{ title: "Chat app", about: "A message is stored first, then sent to who is online", icon: "chat", tone: "service", cards: [
      card("app", 0, 0, "other", "user", "Client", "Phone and web"),
      card("gateway", 0, 1, "entry", "node", "WebSocket", "gateway", "50k connections each"),
      card("presence", 1, 0, "config", "redis", "Presence", "Who is online"),
      card("messages", 1, 1, "workload", "go", "Service", "messages", "In order per chat"),
      card("db", 2, 0, "storage", "cassandra", "Database", "messages", "Key: chat, time"),
      card("bus", 2, 1, "config", "nats", "Pub/sub", "deliver"),
      card("push", 2, 2, "access", "bell", "Push", "APNs and FCM", "Only when offline"),
    ] }],
    links: [["app", "gateway"], ["gateway", "presence"], ["gateway", "messages"], ["messages", "db"], ["messages", "bus"], ["bus", "push"]],
  },
  "video-upload": {
    boxes: [{ title: "Video upload", about: "The upload never waits for the encoding", icon: "film", tone: "workload", cards: [
      card("raw", 0, 0, "storage", "minio", "Object storage", "Originals"),
      card("user", 0, 1, "other", "user", "Client", "Creator"),
      card("api", 0, 2, "entry", "node", "Service", "upload-api", "Gives a signed link"),
      card("workers", 1, 1, "workload", "docker", "Workers", "ffmpeg", "1080p, 720p, 480p", "Grow with the queue"),
      card("queue", 1, 2, "config", "rabbitmq", "Queue", "encode jobs"),
      card("cdn", 2, 0, "entry", "globe", "CDN", "Viewers"),
      card("out", 2, 1, "storage", "minio", "Object storage", "Finished videos"),
      card("meta", 2, 2, "storage", "postgres", "Database", "videos", "status, length, owner"),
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
    ["start", "ellipse", [80, 147, 170, 76], "Request\ncomes in", "entry"], ["days", "diamond", [325, 120, 210, 130], "Within\n30 days?", "config"],
    ["amount", "diamond", [615, 120, 210, 130], "Over\n€ 100?", "config"], ["manager", "rectangle", [900, 143, 200, 84], "Manager looks at it", "workload"],
    ["no", "rectangle", [330, 328, 200, 84], "Say no,\noffer a voucher", "access"], ["pay", "rectangle", [620, 328, 200, 84], "Pay the money back", "workload"],
    ["approved", "diamond", [895, 305, 210, 130], "Approved?", "config"], ["done", "ellipse", [505, 440, 140, 60], "Done", "storage"],
  ];
  shapes.forEach(([name, ...rest]) => skeleton.push(shape(id(name), ...rest)));
  const ties = [
    ["start", "days", [[250, 185], [325, 185]]], ["days", "amount", [[535, 185], [615, 185]]], ["days", "no", [[430, 250], [430, 328]]],
    ["amount", "manager", [[825, 185], [900, 185]]], ["amount", "pay", [[720, 250], [720, 328]]], ["manager", "approved", [[1000, 227], [1000, 305]]],
    ["approved", "pay", [[895, 370], [820, 370]]], ["approved", "no", [[1000, 435], [1000, 535], [270, 535], [270, 370], [330, 370]]],
    ["no", "done", [[430, 412], [430, 470], [505, 470]]], ["pay", "done", [[720, 412], [720, 470], [645, 470]]],
  ].map(([from, to, path], index) => {
    skeleton.push(arrowPart(id(`arrow-${index}`), path, MUTED));
    return { id: id(`arrow-${index}`), from: id(from), to: id(to) };
  });
  const [YES, NO] = [TONES.storage[0], TONES.access[0]];
  [[557, 159, "Yes", YES], [442, 276, "No", NO], [845, 159, "Yes", YES], [732, 276, "No", NO], [845, 344, "Yes", YES], [1012, 450, "No", NO]]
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
    const [x, y] = [80 + (column % 2) * 648, 116 + Math.floor(column / 2) * 260];
    skeleton.push(cardPart({ x, y, width: 628, height: 240 }, tone), word(x + 22, y + 14, title, 24, TONES[tone][0]));
    texts.forEach((text, index) => notes.push({ x: x + 14 + index * 200, y: y + 56, data: { text, color, width: 200, height: 170 } }));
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
