// Boards for planning work: filled in with an example, to be written over. Pure.
import { INK, MUTED, TONES, arrowPart, cardPart } from "../../devops/diagramParts.js";
import { NOTE_COLORS } from "../../canvas/note/noteModel.js";
import { heading, middle, rule, shape, word } from "./boardParts.js";

const [YELLOW, PINK, GREEN, BLUE, ORANGE, PURPLE] = NOTE_COLORS.map(([color]) => color);
const color = (tone) => TONES[tone][0];
const box = (x, y, width, height, text, tone = "other", size = 16, extra) => shape(undefined, "rectangle", [x, y, width, height], text, tone, size, extra);
const note = (x, y, text, paper, width = 200, height = 170) => ({ x, y, data: { text, color: paper, width, height } });
const bullets = (lines) => lines.map((line) => `•  ${line}`).join("\n");
/** A field with its name on top and lines under it. */
const field = (x, y, width, height, title, tone, lines, size = 17) => [
  cardPart({ x, y, width, height }, tone), word(x + 20, y + 14, title, 21, color(tone)), word(x + 20, y + 54, lines.join("\n"), size, INK, { lineHeight: 1.75 }),
];

/** Fields side by side, `columns` in a row. */
const fields = (title, about, columns, width, height, list) => () => ({
  skeleton: [...heading(title, about), ...list.flatMap(([name, tone, lines], index) => (
    field(80 + (index % columns) * (width + 18), 112 + Math.floor(index / columns) * (height + 18), width, height, name, tone, [bullets(lines)], 20)
  ))],
});

function kanban(run) {
  const skeleton = heading("Task board", "Pull a card to the right when there is room; finish before you start something new");
  [["Ideas", "other", "", [["Dark mode", "Nobody yet"], ["Import from Excel", "Nobody yet"], ["Weekly email", "Nobody yet"], ["Gift cards", "Nobody yet"]]],
    ["To do", "entry", "at most 5", [["Search by date", "Mia"], ["Bigger seat plan", "Leo"], ["Fix the logo", "Mia"]]],
    ["Doing", "workload", "at most 3", [["Apple Pay", "Ana"], ["Faster start", "Sam"]]],
    ["Check", "config", "at most 2", [["Ticket by email", "Ana looks"]]],
    ["Done", "storage", "", [["Sign in with a code", "Friday"], ["New home page", "Thursday"], ["Refunds", "Tuesday"]]]].forEach(([name, tone, limit, cards], column) => {
    const x = 80 + column * 260;
    skeleton.push(cardPart({ x, y: 112, width: 244, height: 464 }, tone), word(x + 18, 124, name, 22, color(tone)));
    if (limit) skeleton.push(word(x + 158, 131, limit, 14));
    cards.forEach(([title, who], index) => {
      const y = 170 + index * 98, groupIds = [`tpl-${run}-task-${column}-${index}`]; // a card moves as one
      skeleton.push(cardPart({ x: x + 14, y, width: 216, height: 84 }, "other", { strokeColor: color(tone), backgroundColor: "#ffffff", groupIds }), word(x + 30, y + 14, title, 18, INK, { groupIds }), word(x + 30, y + 48, who, 14, MUTED, { groupIds }));
    });
  });
  return { skeleton };
}

function timeline() {
  const [left, week, top] = [330, 102, 158];
  const skeleton = heading("Project timeline", "Ten weeks, who does what, and what has to be ready first");
  const rows = [["Talk to 10 users", "Mia", 0, 2, "entry"], ["First sketches", "Mia", 1, 2, "entry"], ["Set up the server", "Sam", 1, 1.5, "service"], ["Build the app", "Ana, Leo", 3, 4, "workload"],
    ["Payments", "Sam", 4, 2.5, "workload"], ["Test with 20 people", "Mia", 6.5, 1.5, "config"], ["Fix what we found", "All", 7.5, 1.5, "config"], ["Tell the world", "Leo", 8, 2, "storage"]];
  const bottom = top + rows.length * 52;
  for (let index = 0; index <= 10; index += 1) {
    skeleton.push(rule(left + index * week, 118, 0, bottom - 118, { strokeColor: "#cbd5e1" }));
    if (index < 10) skeleton.push(middle(left + (index + 0.5) * week, 134, `Week ${index + 1}`, 15, MUTED));
  }
  rows.forEach(([task, who, from, length, tone], index) => {
    const y = top + index * 52;
    skeleton.push(word(80, y + 4, task, 17, INK), word(80, y + 27, who, 13), box(left + from * week + 3, y + 7, length * week - 6, 38, "", tone, 15, { backgroundColor: color(tone), label: undefined }));
  });
  const today = left + 4.4 * week;
  skeleton.push(rule(today, top, 0, bottom + 12 - top, { strokeColor: color("access"), strokeWidth: 2, strokeStyle: "dashed" }), middle(today, bottom + 26, "Today", 16, color("access")));
  [[3, "Sketches chosen"], [8, "Goes live"]].forEach(([at, name]) => {
    skeleton.push({ ...cardPart({ x: left + at * week - 10, y: bottom - 4, width: 20, height: 20 }, "entry"), type: "diamond", roundness: null, backgroundColor: color("entry") }, middle(left + at * week, bottom + 28, name, 15, color("entry")));
  });
  return { skeleton };
}

function goals() {
  const skeleton = heading("Goals for the quarter", "A goal says where to go; the numbers under it say whether you are there (OKR)");
  [["People find us", "entry", [["Visitors a month", "8,000 → 20,000", 60], ["From search", "20% → 40%", 35], ["Newsletter readers", "500 → 2,000", 80]]],
    ["Buying is easy", "workload", [["Finish the order", "52% → 70%", 45], ["Time to buy", "4 min → 90 s", 70], ["Questions a week", "60 → 20", 25]]],
    ["It never lets us down", "storage", [["Time online", "99.5% → 99.9%", 90], ["Page opens in", "3 s → 1 s", 50], ["Bugs open for a week", "14 → 3", 65]]]].forEach(([goal, tone, results], column) => {
    const x = 80 + column * 434;
    skeleton.push(cardPart({ x, y: 112, width: 416, height: 420 }, tone), word(x + 24, 128, goal, 24, color(tone)));
    results.forEach(([name, change, done], index) => {
      const y = 184 + index * 112;
      const percent = `${done}%`;
      skeleton.push(word(x + 24, y, name, 18, INK), word(x + 24, y + 28, change, 15), word(x + 346, y + 10, percent, 20, color(tone)));
      skeleton.push(cardPart({ x: x + 24, y: y + 60, width: 368, height: 14 }, "other", { roundness: { type: 3, value: 7 }, backgroundColor: "#ffffff" }), cardPart({ x: x + 24, y: y + 60, width: 3.68 * done, height: 14 }, tone, { roundness: { type: 3, value: 7 }, backgroundColor: color(tone) }));
    });
  });
  return { skeleton };
}

function impactEffort() {
  const skeleton = heading("What first?", "Put every idea where it belongs, then start at the top left");
  const notes = [];
  [["Do it now", "storage", GREEN, ["Remember the last search", "Bigger buttons"]], ["Plan it well", "workload", BLUE, ["Offline tickets", "App for the door"]],
    ["When there is time", "config", YELLOW, ["New icons", "Birthday email"]], ["Leave it", "access", PINK, ["Own payment system"]]].forEach(([title, tone, paper, texts], index) => {
    const [x, y] = [130 + (index % 2) * 572, 112 + Math.floor(index / 2) * 252];
    skeleton.push(cardPart({ x, y, width: 556, height: 236 }, tone), word(x + 20, y + 12, title, 22, color(tone)));
    texts.forEach((text, place) => notes.push(note(x + 60 + place * 230, y + 52, text, paper)));
  });
  const bottom = 616;
  skeleton.push(arrowPart(undefined, [[108, bottom], [108, 112]], MUTED), arrowPart(undefined, [[108, bottom], [1262, bottom]], MUTED));
  skeleton.push(word(60, 126, "Helps\na lot", 15), word(60, 546, "Helps\na bit", 15), word(130, bottom + 10, "Little work", 15), word(1174, bottom + 10, "Much work", 15));
  return { skeleton, notes };
}

export const DECISION = Object.freeze({
  options: ["Cabin in the woods", "City hotel", "At the office"],
  rows: [["Room for 12 people", 3, [5, 4, 3]], ["Price", 3, [4, 2, 5]], ["Easy to get to", 2, [2, 5, 5]], ["Away from work", 2, [5, 4, 1]], ["Things to do", 1, [4, 5, 2]]],
});
/** What each option gets: its points, times how much they count. */
export const decisionTotals = ({ options, rows }) => options.map((_, index) => rows.reduce((sum, [, weight, points]) => sum + weight * points[index], 0));

function decision() {
  const skeleton = heading("Where do we hold the team days?", "Agree on what counts before you give points; 1 is bad, 5 is great");
  const totals = decisionTotals(DECISION), best = totals.indexOf(Math.max(...totals));
  const [columns, height] = [[300, 130, 230, 230, 230], 58];
  const row = (index, cells, tone, size) => cells.reduce((x, cell, column) => {
    skeleton.push(box(x, 116 + index * height, columns[column] - 6, height - 6, String(cell), tone(column), size));
    return x + columns[column];
  }, 80);
  row(0, ["What matters", "Counts", ...DECISION.options], (column) => (column === best + 2 ? "storage" : "entry"), 17);
  DECISION.rows.forEach(([name, weight, points], index) => row(index + 1, [name, `× ${weight}`, ...points], (column) => (column === best + 2 ? "storage" : column === 1 ? "config" : "other"), 18));
  row(DECISION.rows.length + 1, ["Together", "", ...totals], (column) => (column === best + 2 ? "storage" : "workload"), 22);
  skeleton.push(word(80, 116 + 7 * height + 14, `We take: ${DECISION.options[best]}. Would we be sorry about that tomorrow? Then something that matters is missing above.`, 16, color("storage")));
  return { skeleton };
}

function leanCanvas() {
  const skeleton = heading("Business on one page", "A bike repair service that comes to you (lean canvas)");
  const [wide, high] = [254, 372];
  const at = (column) => 80 + column * (wide + 10);
  const half = (high - 10) / 2;
  [[0, 0, 1, high, "Problem", "access", ["Repair shops are full", "for weeks", "", "Bringing a broken bike", "there is a hassle", "", "Today: a friend helps,", "or the bike stays home"]],
    [1, 0, 1, half, "Solution", "workload", ["We come to your door", "Book a time online", "Fixed prices"]], [1, half + 10, 1, half, "What we count", "config", ["Repairs a day", "Fixed the first time?", "Who comes back?"]],
    [2, 0, 1, high, "Why us", "entry", ["Riding again tomorrow,", "without leaving home", "", "In short: the repair shop", "that rings your bell"]],
    [3, 0, 1, half, "Hard to copy", "entry", ["Parts for 300 models", "in one van", "Data on what breaks"]], [3, half + 10, 1, half, "How they find us", "service", ["Bike shops send people", "Employers", "A sticker on each bike"]],
    [4, 0, 1, high, "Customers", "storage", ["People who ride to work", "in the city", "", "Parents with a cargo bike", "", "First: one company with", "200 people on bikes"]]].forEach(([column, down, , height, title, tone, lines]) => {
    skeleton.push(...field(at(column), 112 + down, wide, height, title, tone, lines, 16));
  });
  const y = 112 + high + 10, width = (5 * wide + 40 - 10) / 2;
  skeleton.push(...field(80, y, width, 112, "Costs", "other", ["Van, parts, mechanics, booking site"], 16), ...field(80 + width + 10, y, width, 112, "Income", "storage", ["€ 45 a visit and the parts · € 9 a month for companies"], 16));
  return { skeleton };
}

function storyMap() {
  const skeleton = heading("Story map", "What people do from left to right; what to build first from top to bottom");
  const [left, step] = [180, 148];
  const stories = [["Browse events", "See the photos", "Pick a seat", "See the price", "Pay by card", "Get an email", "Show the code", "Find the door"],
    ["Search by date", "Read reviews", "Best seat for me", "Add a code", "Apple Pay", "Save to wallet", "Works offline", "Map of the hall"]];
  [["Find", "entry"], ["Choose", "workload"], ["Pay", "config"], ["Go there", "storage"]].forEach(([name, tone], index) => skeleton.push(box(left + index * 2 * step, 112, 2 * step - 12, 54, name, tone, 21)));
  ["Look around", "Open one", "Choose a seat", "Check it", "Pay", "Get the ticket", "Get in", "Sit down"].forEach((name, index) => skeleton.push(box(left + index * step, 178, step - 12, 60, name, ["entry", "workload", "config", "storage"][index >> 1], 16)));
  [[80, 124, "People"], [80, 196, "Steps"]].forEach(([x, y, name]) => skeleton.push(word(x, y, name, 17)));
  stories.forEach((row, release) => {
    const y = 278 + release * 140;
    skeleton.push(rule(80, y - 18, left - 80 + 8 * step - 12, 0, { strokeStyle: "dashed" }), word(80, y + 10, release ? "Second\nversion" : "First\nversion", 17, color(release ? "service" : "access")));
    row.forEach((story, index) => skeleton.push(box(left + index * step, y, step - 12, 84, story, "other", 16, { backgroundColor: "#ffffff", strokeColor: color(release ? "service" : "access") })));
  });
  const y = 558;
  skeleton.push(rule(80, y - 18, left - 80 + 8 * step - 12, 0, { strokeStyle: "dashed" }), word(80, y + 6, "Later", 17));
  [[2, "Group order"], [4, "Pay in parts"], [6, "Order a drink"]].forEach(([index, story]) => skeleton.push(box(left + index * step, y, step - 12, 46, story, "other", 15, { strokeStyle: "dashed" })));
  return { skeleton };
}

function riskMap() {
  const skeleton = heading("Risks", "What could go wrong, how bad is it, and what do we do now?");
  const [left, top, wide, high] = [160, 116, 170, 136];
  ["Likely", "Maybe", "Hardly"].forEach((name, row) => {
    skeleton.push(word(80, top + row * high + 54, name, 17));
    [0, 1, 2].forEach((column) => skeleton.push(cardPart({ x: left + column * wide, y: top + row * high, width: wide - 8, height: high - 8 }, ["storage", "storage", "config", "access", "access"][2 - row + column], { roundness: { type: 3, value: 8 } })));
  });
  ["A nuisance", "It hurts", "A disaster"].forEach((name, column) => skeleton.push(middle(left + (column + 0.5) * wide - 4, top + 3 * high + 14, name, 17, MUTED)));
  [[1, 2, 0, "access", "Tickets sold twice", "Hold a seat for 10 minutes; test with 500 at once"], [2, 1, 0, "access", "Sam is the only one who knows payments", "Ana builds the next part with Sam"], [3, 2, 1, "access", "The payment service goes down", "Second provider, ready to switch"],
    [4, 1, 1, "config", "The hall sends the seat plan late", "Ask now, start with an old plan"], [5, 0, 1, "storage", "Emails end up in spam", "Show the ticket on the page too"]].forEach(([number, column, row, tone, risk, action], index) => {
    const y = 124 + index * 82;
    const dot = (x, at) => ({ ...cardPart({ x, y: at, width: 42, height: 42 }, tone), type: "ellipse", roundness: null, backgroundColor: "#ffffff", strokeWidth: 2.5, label: { text: String(number), fontSize: 18, fontFamily: 4, strokeColor: INK } });
    skeleton.push(cardPart({ x: 696, y: y - 8, width: 520, height: 72 }, tone));
    skeleton.push(dot(left + column * wide + 60, top + row * high + 43), dot(712, y + 7), word(770, y + 4, risk, 18, INK), word(770, y + 32, `→  ${action}`, 15, color("workload")));
  });
  return { skeleton };
}

const LETTERS = { D: ["Does it", "workload"], O: ["Owns it", "access"], A: ["Asked first", "config"], T: ["Told after", "other"] };
export const ROLES = Object.freeze([["Decide what to build", "T", "O", "A", "A"], ["Draw the screens", "T", "O", "D", "A"], ["Build the app", "", "A", "A", "O"], ["Test it", "T", "D", "D", "O"], ["Write the prices", "O", "D", "", ""], ["Launch", "O", "D", "T", "D"], ["Answer customers", "O", "D", "", "A"]]);

function whoDoesWhat() {
  const skeleton = heading("Who does what?", "One owner in every row; more than one means nobody (RACI)");
  const [first, wide, high] = [320, 236, 52];
  ["What", "Leo, sales", "Mia, product", "Ana, design", "Sam, tech"].forEach((name, column) => skeleton.push(box(column ? 80 + first + (column - 1) * wide : 80, 112, (column ? wide : first) - 6, high - 6, name, "entry", 17)));
  ROLES.forEach(([task, ...letters], row) => {
    const y = 112 + (row + 1) * high;
    skeleton.push(box(80, y, first - 6, high - 6, task, "other", 17));
    letters.forEach((letter, column) => skeleton.push(box(80 + first + column * wide, y, wide - 6, high - 6, letter ? LETTERS[letter][0] : "", letter ? LETTERS[letter][1] : "other", 16, letter ? {} : { backgroundColor: "#ffffff", label: undefined })));
  });
  skeleton.push(word(80, 112 + 8 * high + 14, "Does it: the hands   ·   Owns it: says when it is done   ·   Asked first: before the decision   ·   Told after: needs to know", 15));
  return { skeleton };
}

function meeting() {
  const skeleton = heading("Weekly meeting", "Monday, 10:00 to 10:45   ·   Ana, Leo, Mia, Sam   ·   Mia writes, Leo keeps the time");
  const table = (x, y, columns, rows, tone) => rows.forEach((cells, row) => cells.reduce((left, cell, column) => {
    skeleton.push(word(left, y + row * 40, cell, 17, column ? INK : color(tone)));
    return left + columns[column];
  }, x));
  const frame = (x, y, width, height, title, tone) => skeleton.push(cardPart({ x, y, width, height }, tone), word(x + 22, y + 14, title, 22, color(tone)));
  frame(80, 112, 400, 252, "What we talk about", "entry");
  table(102, 166, [76], [["5 min", "What went well?"], ["10 min", "Numbers of last week"], ["20 min", "Launch: on time?"], ["10 min", "Who does what?"]], "entry");
  frame(80, 380, 400, 180, "Another time", "other");
  skeleton.push(word(102, 434, bullets(["New office chairs", "Name for the app"]), 17, INK, { lineHeight: 1.9 }));
  frame(498, 112, 400, 448, "Notes", "config");
  skeleton.push(word(520, 166, bullets(["1,240 tickets sold, 12% more", "Refunds take three days", "The hall changed the seat plan", "Payment test: 2 of 5 failed", "Two people off next week"]), 17, INK, { lineHeight: 2.2 }));
  frame(916, 112, 420, 196, "Decided", "storage");
  skeleton.push(word(938, 166, bullets(["Launch moves to the 14th", "No gift cards this year"]), 17, INK, { lineHeight: 2.2 }));
  frame(916, 324, 420, 236, "To do", "workload");
  table(938, 378, [60, 236], [["Sam", "Fix the payment test", "Wed"], ["Ana", "New seat plan", "Thu"], ["Leo", "Tell the hall the date", "Today"], ["Mia", "Write about refunds", "Fri"]], "workload");
  return { skeleton };
}

function fishbone() {
  const skeleton = heading("Why does it happen?", "Look in every corner before you pick a cause (fishbone)");
  const spine = 356;
  skeleton.push(arrowPart(undefined, [[90, spine], [1076, spine]], INK, { extra: { strokeWidth: 3 } }), box(1080, spine - 62, 220, 124, "Customers wait\ntoo long for\nan answer", "access", 20));
  [["People", "entry", ["Two are on holiday", "New, still learning"]], ["Way of working", "workload", ["Nobody sorts the mail", "Three have to agree"]], ["Tools", "service", ["Two inboxes", "Search is slow"]],
    ["Product", "config", ["Prices are unclear", "Same question daily"]], ["Around us", "storage", ["Busy before holidays", "Late deliveries"]], ["Measuring", "other", ["We count mails only", "No one sees the wait"]]].forEach(([name, tone, causes], index) => {
    const under = index > 2, x = 160 + (index % 3) * 320, edge = under ? 566 : 158;
    const slope = (y) => x + 80 + 130 * ((y - edge) / (spine - edge));
    skeleton.push(box(x, under ? edge : edge - 46, 160, 46, name, tone, 18), rule(x + 80, edge, 130, spine - edge, { strokeColor: color(tone), strokeWidth: 2 }));
    causes.forEach((cause, place) => {
      const y = under ? 440 + place * 62 : 222 + place * 62;
      skeleton.push(rule(slope(y) - 168, y, 168, 0, { strokeColor: color(tone) }), word(slope(y) - 166, y - 24, cause, 15, INK));
    });
  });
  return { skeleton };
}

const dayMonth = (date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const span = (from, to) => (from.getMonth() === to.getMonth() ? `${from.getDate()} – ${dayMonth(to)}` : `${dayMonth(from)} – ${dayMonth(to)}`);
/** The dates of the week of `now`, Monday to Sunday, or of the week that is `ahead` weeks later: one for each day, one for the weekend, and all of it. */
export function weekDates(now = new Date(), ahead = 0) {
  const day = (index) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + ahead * 7 + index);
  return { days: [0, 1, 2, 3, 4].map((index) => dayMonth(day(index))).concat(span(day(5), day(6))), whole: `${span(day(0), day(6))} ${day(6).getFullYear()}` };
}

const weekPlan = (ahead) => () => {
  const { days, whole } = weekDates(new Date(), ahead);
  const skeleton = heading("My week", `${whole}   ·   One important thing a day; the rest fits around it`);
  [["Monday", "Plan the launch", ["Weekly meeting", "Call the hall"]], ["Tuesday", "Write the texts", ["Dentist, 16:00", "Answer mail"]], ["Wednesday", "Test with users", ["Lunch with Ana", "Send the bill"]], ["Thursday", "Fix the top 3", ["Talk with Leo", "Order cake"]],
    ["Friday", "Go live", ["Look back", "Tidy the desk"]], ["Weekend", "Nothing", ["Swim", "Grandma"]]].forEach(([day, main, rest], index) => {
    const x = 80 + index * 214, tone = index === 5 ? "storage" : "workload";
    skeleton.push(cardPart({ x, y: 112, width: 200, height: 292 }, tone), word(x + 16, 124, day, 20, color(tone)), word(x + 186, 130, days[index], 14, MUTED, { textAlign: "right" }), box(x + 12, 164, 176, 78, main, index === 5 ? "storage" : "config", 18, { strokeWidth: 2.5 }));
    rest.forEach((text, place) => skeleton.push(box(x + 12, 256 + place * 68, 176, 56, text, "other", 16, { backgroundColor: "#ffffff" })));
  });
  skeleton.push(...field(80, 420, 414, 168, "Good this week if …", "storage", ["The launch went out", "I swam twice", "No work on Sunday"], 16), ...field(508, 420, 414, 168, "Waiting for", "entry", ["Leo: the new prices", "The hall: seat plan", "Bank: the contract"], 16),
    ...field(936, 420, 414, 168, "Not this week", "other", ["Holiday photos", "New phone", "Learn to juggle"], 16));
  return { skeleton };
};

function ideas() {
  const skeleton = heading("Sort the ideas", "Everyone writes alone for 5 minutes, then put alike with alike and name the groups");
  const notes = [];
  [["Faster", "storage", GREEN, ["Remember my card", "Skip the queue code"]], ["Friendlier", "entry", PURPLE, ["Say hello by name", "Fewer questions"]], ["Together", "workload", BLUE, ["Share one basket", "Seats next to friends"]],
    ["On the way", "config", ORANGE, ["Bus times", "Weather tip"]], ["Afterwards", "access", PINK, ["Photos of the night", "What is next?"]], ["Odd, but nice", "other", YELLOW, ["Ticket as a song", "A dog corner"]]].forEach(([name, tone, paper, texts], index) => {
    const [x, y] = [80 + (index % 3) * 436, 112 + Math.floor(index / 3) * 254];
    skeleton.push(cardPart({ x, y, width: 420, height: 238 }, tone, { strokeStyle: "dashed" }), word(x + 20, y + 12, name, 22, color(tone)));
    texts.forEach((text, place) => notes.push(note(x + 8 + place * 202, y + 54, text, paper)));
  });
  return { skeleton, notes };
}

export const PLANNING_BOARDS = {
  "task-board": kanban, "project-timeline": timeline, "quarter-goals": goals, "impact-effort": impactEffort, "decision-table": decision, "lean-canvas": leanCanvas, "story-map": storyMap, "risk-map": riskMap,
  "who-does-what": whoDoesWhat, "meeting-notes": meeting, "fishbone": fishbone, "week-plan": weekPlan(0), "next-week": weekPlan(1), "sort-ideas": ideas,
  "project-page": fields("Project on one page", "Fill it in together before anybody starts", 3, 416, 226, [
    ["Why", "entry", ["People stand in line for an hour", "Tickets get lost", "We hear it every week"]], ["For whom", "workload", ["Visitors under 30, on a phone", "People at the door", "Not for: large groups"]], ["Done when", "storage", ["8 of 10 buy without help", "Nobody waits over 5 minutes", "The old site is off"]],
    ["We build", "service", ["Buy and pay", "Ticket on the phone", "Scan at the door"]], ["We do not build", "access", ["Gift cards", "Selling drinks", "An app for the shop"]], ["When and who", "config", ["First test: 1 June", "Live: 14 July", "Mia decides, Sam builds"]],
  ]),
  "swot": fields("Where do we stand?", "Two looks inside, two outside; be honest about the second one (SWOT)", 2, 636, 226, [
    ["Strong", "storage", ["People know and like us", "Small team, decides in a day", "Own technology"]], ["Weak", "access", ["One person knows the payments", "Little money for ads", "No app yet"]],
    ["Chances", "workload", ["Two halls look for a new partner", "More people buy on the phone", "A school wants to join"]], ["Dangers", "config", ["A large rival lowers its price", "New rules for tickets", "Costs of the server go up"]],
  ]),
};
