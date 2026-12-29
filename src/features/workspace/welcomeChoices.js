// What the welcome page offers, and the example drawing beside it. Pure data: WelcomePage.jsx draws it.
// Colors are CSS variables of startup-canvas-chooser.css, so that every example follows the theme.
import { DEVOPS_STUDIOS } from "../devops/devopsStudio.js";

const INK = "var(--pv-ink)", SOFT = "var(--w-soft)", BASE = "var(--w-raised)", EDGE = "var(--pv-edge)", PAPER = "var(--pv-paper)", PALE = "var(--pv-pale)", NOTE = "var(--pv-note)";
const OWN = "rgb(var(--accent))", TEST = "var(--pv-test)", HOT = "var(--pv-hot)";

const text = (x, y, t, more = {}) => ({ x, y, t, anchor: "middle", size: 16, weight: 500, fill: INK, ...more });
const left = (x, y, t, more = {}) => text(x, y, t, { anchor: "start", ...more });
const line = (d, stroke = OWN, width = 2.5) => ({ d, stroke, width });
const box = (x, y, w, h, stroke = OWN, r = 8, fill = BASE) => ({ x, y, w, h, stroke, r, fill });
const curve = (x1, y1, x2, y2) => `M${x1} ${y1} C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;

/** Boxes with a name and, where given, a second line: [x, y, width, height, name, second line, color]. */
function nodes(list) {
  return {
    boxes: list.map(([x, y, w, h, , , stroke]) => box(x, y, w, h, stroke)),
    texts: list.flatMap(([x, y, w, h, name, sub, stroke]) => [
      text(x + w / 2, y + h / 2 + (sub ? -4 : 6), name, { weight: 600 }),
      ...(sub ? [text(x + w / 2, y + h / 2 + 17, sub, { size: 14, fill: stroke || SOFT })] : []),
    ]),
  };
}

/** The file on the left, the diagram it becomes on the right. */
function fromFile(file, code, list, lines) {
  const drawn = nodes(list);
  return {
    lines: lines.map((d) => line(d)),
    boxes: [box(24, 60, 316, 400, PALE, 10, PAPER), ...drawn.boxes],
    texts: [
      left(46, 94, file, { size: 15, weight: 600, fill: OWN }),
      ...code.map((row, i) => left(46 + (row.length - row.trimStart().length) * 8.4, 130 + i * 27, row.trim(), { size: 14, weight: 400, mono: true })),
      ...drawn.texts,
    ],
  };
}

const column = (x, name, cards) => ({
  boxes: [box(x, 50, 226, 420, PALE, 12, PAPER), ...cards.map((_, i) => box(x + 14, 104 + i * 80, 198, 66, name === "Doing" ? OWN : EDGE))],
  texts: [left(x + 18, 84, name, { weight: 600, size: 17, fill: OWN }), ...cards.map((card, i) => left(x + (name === "Done" ? 58 : 30), 143 + i * 80, card, { size: 15, fill: name === "Done" ? SOFT : INK }))],
  marks: name === "Done" ? cards.map((_, i) => line(`M${x + 28} ${138 + i * 80} l6 6 l11 -13`)) : [],
});
const columns = [
  column(44, "To do", ["Write release notes", "Record the demo", "Invite testers", "Book the venue"]),
  column(287, "Doing", ["Fix export sizes", "Review pricing"]),
  column(530, "Done", ["Pick a date", "Draft the plan", "Set up the form"]),
];

const BLANK = [
  {
    mode: "infinite", label: "Infinity", tag: "Freeform", description: "A freeform canvas with no page boundaries.", start: "Start blank canvas",
    icon: "M12 12 C10 9 8.3 7.5 6.3 7.5 a4.5 4.5 0 0 0 0 9 C8.3 16.5 10 15 12 12 C14 9 15.7 7.5 17.7 7.5 a4.5 4.5 0 0 1 0 9 C15.7 16.5 14 15 12 12",
    example: "Example: a sign-up flow sketched beside loose notes",
    art: {
      lines: ["M226 196 C262 184 286 184 316 194", "M304 184 L318 195 L302 202", "M408 230 V272", "M399 262 L408 273 L417 262", "M296 330 C280 262 520 262 516 326 C512 396 290 400 296 330", "M400 384 C396 412 372 432 338 436", "M350 426 L336 436 L351 445"].map((d) => line(d)),
      boxes: [box(70, 80, 156, 230, EDGE, 14), box(90, 160, 116, 30, EDGE, 5, PAPER), box(90, 204, 116, 30, EDGE, 5, PAPER), box(90, 256, 116, 34, OWN, 6, OWN), box(330, 160, 156, 70), box(330, 296, 150, 64), box(520, 298, 200, 130, OWN, 4, NOTE), box(120, 390, 204, 88, OWN, 4, NOTE)],
      texts: [
        text(148, 126, "Sign up", { weight: 600, size: 18 }), text(148, 279, "Continue", { size: 15, weight: 600, fill: "var(--pv-on)" }), text(408, 201, "Check email", { weight: 600 }), text(405, 334, "Welcome", { weight: 600 }),
        left(540, 338, "Ask for a name"), left(540, 362, "later? Fewer fields"), left(540, 386, "means less drop-off"), left(138, 428, "This screen matters"), left(138, 452, "the most"),
      ],
    },
  },
  {
    mode: "thinking", label: "Brainstorming", tag: "Ideas", description: "Collect ideas, connect them and sort them out.", start: "Start brainstorming",
    icon: "M8 9.5 h8 v5 h-8 z M8 12 H3 M16 12 H21 M9.5 9.5 L6 4 M14.5 9.5 L18 4 M9.5 14.5 L6 20 M14.5 14.5 L18 20",
    example: "Example: ideas for a launch week, grouped by theme",
    art: {
      lines: [curve(310, 262, 220, 114), curve(310, 262, 220, 260), curve(310, 262, 220, 406), curve(490, 262, 580, 84), curve(490, 262, 580, 196), curve(490, 262, 580, 322), curve(490, 262, 580, 434)].map((d) => line(d)),
      ...nodes([[310, 232, 180, 60, "Launch week"], [70, 90, 150, 48, "Audience"], [70, 236, 150, 48, "Channels"], [70, 382, 150, 48, "Risks"], [580, 60, 160, 48, "Demo video"], [580, 172, 160, 48, "Blog post"], [580, 298, 160, 48, "Early access"], [580, 410, 160, 48, "Feedback form"]]),
    },
  },
  {
    mode: "system-design", label: "System Design", tag: "Architecture", description: "Architect systems, simulate load & export stacks.", start: "Start a system design",
    icon: "M9 3 h6 v5 h-6 z M3 16 h6 v5 h-6 z M15 16 h6 v5 h-6 z M12 8 V12 M6 16 V12 H18 V16",
    example: "Example: three API servers under simulated load, one running hot",
    art: {
      lines: [line("M140 260 H210"), line(curve(350, 260, 430, 124)), line("M350 260 H430", HOT, 4), line(curve(350, 260, 430, 396)), line(curve(580, 124, 650, 180)), line(curve(580, 260, 650, 180)), line(curve(580, 260, 650, 340)), line(curve(580, 396, 650, 340))],
      ...nodes([[30, 230, 110, 60, "Client"], [210, 230, 140, 60, "Load balancer"], [430, 90, 150, 68, "API 1", "42% load"], [430, 226, 150, 68, "API 2", "91% load", HOT], [430, 362, 150, 68, "API 3", "38% load"], [650, 150, 120, 60, "Cache"], [650, 310, 120, 60, "Postgres"]]),
    },
  },
  {
    mode: "network", label: "Network", tag: "Routing", description: "Connect routers and PCs, then test the routes.", start: "Start a network",
    icon: "M12 3 a4 4 0 1 0 .01 0 M12 11 V15 M5 18 V15 H19 V18 M3 18 h4 v3 h-4 z M10 18 h4 v3 h-4 z M17 18 h4 v3 h-4 z M12 15 V18",
    example: "Example: testing the route from PC 1 to PC 4",
    art: {
      lines: ["M400 96 V160", "M220 346 C220 390 310 380 310 420", "M580 346 C580 390 490 380 490 420"].map((d) => line(d)),
      dashes: ["M130 420 C130 380 220 390 220 346", "M220 290 C220 240 370 260 370 220", "M430 220 C430 260 580 240 580 290", "M580 346 C580 390 670 380 670 420"].map((d) => line(d, TEST)),
      ...nodes([[320, 40, 160, 56, "Internet"], [320, 160, 160, 60, "Router", "10.0.0.1"], [140, 290, 160, 56, "Switch A"], [500, 290, 160, 56, "Switch B"], [60, 420, 140, 62, "PC 1", "10.0.1.2"], [240, 420, 140, 62, "PC 2", "10.0.1.3"], [420, 420, 140, 62, "PC 3", "10.0.2.2"], [600, 420, 140, 62, "PC 4", "10.0.2.3"]]),
    },
  },
  {
    mode: "todo", label: "Todo", tag: "Tasks", description: "Plan and track tasks for your canvas.", start: "Open your tasks",
    icon: "M4 5 h16 v14 h-16 z M8 12 l3 3 l5 -6",
    example: "Example: release tasks moving across a board",
    art: { boxes: columns.flatMap((part) => part.boxes), texts: columns.flatMap((part) => part.texts), marks: columns.flatMap((part) => part.marks) },
  },
  {
    mode: "markdown", label: "Notebook", tag: "Notes", description: "Write notes, tick off lists and draw on the page.", start: "Start a notebook",
    icon: "M7 3 h12 v18 h-12 z M4 7 h5 M4 12 h5 M4 17 h5 M12 8 h4 M12 12 h4",
    example: "Example: meeting notes with a checklist and a quick sketch",
    art: {
      boxes: [box(150, 30, 500, 460, OWN, 10, PAPER), ...[250, 290, 330].map((y) => box(192, y, 18, 18, OWN, 4))],
      marks: [
        ...[150, 190, 230, 270, 310, 350, 390, 430].map((y) => line(`M190 ${y} H610`, PALE, 1.5)), ...[90, 175, 260, 345, 430].map((y) => line(`M136 ${y} H166`)),
        line("M196 259 l4 5 l8 -10"), line("M196 299 l4 5 l8 -10"), line("M440 420 V350 M440 420 H590 M450 408 C480 404 496 372 520 376 C546 380 552 350 584 344", OWN, 3),
      ],
      texts: [
        left(190, 96, "Tuesday check-in", { weight: 600, size: 26 }), left(190, 142, "Sign-ups are climbing since the new welcome page.", { size: 17 }), left(190, 182, "Keep the page short and test it with five people.", { size: 17 }),
        left(222, 264, "Share the draft", { size: 17, fill: SOFT }), left(222, 304, "Collect comments", { size: 17, fill: SOFT }), left(222, 344, "Book test sessions", { size: 17 }), text(515, 446, "Sign-ups by week", { size: 15, fill: SOFT }),
      ],
    },
  },
];

const stack = ["M580 148 V226", "M580 294 V372"];
const FILES = {
  docker: {
    example: "Services in compose.yaml become connected boxes",
    art: fromFile("compose.yaml", ["services:", "  web:", "    build: ./web", "    depends_on: [api]", "  api:", "    build: ./api", "    depends_on: [db]", "  db:", "    image: postgres:17"], [[480, 80, 200, 68, "web", "./web"], [480, 226, 200, 68, "api", "./api"], [480, 372, 200, 68, "db", "postgres:17"]], stack),
  },
  kubernetes: {
    example: "Manifests or a Helm chart become a map of your cluster",
    art: fromFile("deployment.yaml", ["kind: Service", "metadata:", "  name: shop", "spec:", "  selector:", "    app: shop", "---", "kind: Deployment", "spec:", "  replicas: 3"], [[480, 70, 200, 60, "Service", "shop"], [480, 220, 200, 60, "Deployment", "3 replicas"], [400, 380, 104, 56, "Pod"], [528, 380, 104, 56, "Pod"], [656, 380, 104, 56, "Pod"]], ["M580 130 V220", "M580 280 C580 330 452 330 452 380", "M580 280 V380", "M580 280 C580 330 708 330 708 380"]),
  },
  sql: {
    example: "Tables and foreign keys become a database diagram",
    art: fromFile("schema.sql", ["create table users (", "  id int primary key", ");", "create table orders (", "  id int primary key,", "  user_id int", "    references users", ");", "create table items (", "  order_id int", "    references orders", ");"], [[400, 100, 150, 80, "users", "id"], [600, 220, 160, 80, "orders", "id, user_id"], [400, 340, 150, 80, "items", "id, order_id"]], ["M550 140 C640 140 680 160 680 220", "M680 300 C680 360 640 380 550 380"]),
  },
  terraform: {
    example: "Resources in your .tf files become a cloud diagram",
    art: fromFile("main.tf", ['resource "aws_vpc"', '  "main" {}', 'resource "aws_subnet"', '  "app" {', "  vpc_id = …", "}", 'resource "aws_instance"', '  "web" {', "  subnet_id = …", "}"], [[480, 80, 200, 68, "VPC", "main"], [480, 226, 200, 68, "Subnet", "app"], [480, 372, 200, 68, "Instance", "web"]], stack),
  },
  actions: {
    example: "Jobs in a workflow file become a pipeline",
    art: fromFile("deploy.yml", ["on: push", "jobs:", "  lint:", "  test:", "  build:", "    needs: [lint, test]", "  deploy:", "    needs: build"], [[380, 130, 110, 56, "lint"], [380, 334, 110, 56, "test"], [530, 232, 110, 56, "build"], [670, 232, 110, 56, "deploy"]], [curve(490, 158, 530, 260), curve(490, 362, 530, 260), "M640 260 H670"]),
  },
};

export const WELCOME_CHOICES = Object.freeze([
  ...BLANK,
  ...DEVOPS_STUDIOS.map(([mode, label, description]) => ({ mode, label, description, start: "Choose a file", fromFile: true, ...FILES[mode] })),
]);
export const welcomeChoice = (mode) => WELCOME_CHOICES.find((choice) => choice.mode === mode);

/** The choice that made a tab: its icon and color stand for it in the list of recent ones. */
export const choiceForTabMode = (mode) => welcomeChoice(mode) || welcomeChoice("infinite");
