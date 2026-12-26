// One drawing for each pattern that solves a family of coding problems: a small worked example on the left, and when to use it, how it
// goes and what it costs on the right. The examples are our own. Pure.
import { INK, MUTED, TONES, arrowPart, cardPart } from "../../devops/diagramParts.js";
import { heading, middle, panel, word } from "./boardParts.js";

const PANELS = [["Use it when", "workload"], ["How", "storage"], ["Cost", "config"]];

/** `draw(pen)` puts the example between x 80 and 600 and y 126 and 556. `notes`: two lines each for when, how and cost. */
const board = (title, about, notes, draw) => (run) => {
  const [skeleton, ties] = [heading(title, about), []];
  const id = (name) => `tpl-${run}-${name}`;
  const pen = {
    text: (x, y, text, tone, size = 17) => skeleton.push(word(x, y, text, size, tone ? TONES[tone][0] : INK)),
    centre: (x, y, text, tone, size = 17) => skeleton.push(middle(x, y, text, size, tone ? TONES[tone][0] : MUTED)),
    box: (x, y, width, height, text, tone = "other", size = 20) => skeleton.push({ ...cardPart({ x, y, width, height }, tone), roundness: { type: 3, value: 8 }, ...(text === "" ? {} : { label: { text: String(text), fontSize: size, fontFamily: 4, strokeColor: INK } }) }),
    /** A row of cells; `tones`: index → tone. */
    row: (x, y, values, tones = {}, size = 56) => values.forEach((value, index) => pen.box(x + index * size, y, size - 6, size - 6, value, tones[index] || "other")),
    /** A name under a cell of a row, with a small arrow up to it. */
    under: (x, y, index, name, tone, size = 56) => {
      const at = x + index * size + (size - 6) / 2;
      skeleton.push({ ...arrowPart(id(`mark-${skeleton.length}`), [[at, y + size + 16], [at, y + size - 2]], TONES[tone][0]), roundness: { type: 2 } }, middle(at, y + size + 27, name, 15, TONES[tone][0]));
    },
    arrow: (path, tone = "other", dashed = false) => skeleton.push({ ...arrowPart(id(`way-${skeleton.length}`), path, TONES[tone][0], { dashed }), roundness: { type: 2 } }),
    /** Round nodes, `name → [x, y, tone, text]`, and lines between them, `[from, to, tone, words, arrowhead]`, that follow when one is moved. */
    graph: (nodes, links, size = 50) => {
      links.forEach(([from, to, tone = "other", words = "", head = false], index) => {
        const [[ax, ay], [bx, by]] = [nodes[from], nodes[to]];
        const far = Math.hypot(bx - ax, by - ay);
        const [ux, uy] = [(bx - ax) / far, (by - ay) / far];
        const gap = size / 2 + 3;
        const arrow = id(`link-${from}-${to}-${index}`);
        skeleton.push({ ...arrowPart(arrow, [[ax + ux * gap, ay + uy * gap], [bx - ux * gap, by - uy * gap]], TONES[tone][0], { extra: { endArrowhead: head ? "triangle" : null } }), roundness: { type: 2 } });
        ties.push({ id: arrow, from: id(`node-${from}`), to: id(`node-${to}`) });
        if (words !== "") skeleton.push(middle((ax + bx) / 2 - uy * 16, (ay + by) / 2 + ux * 16, String(words), 16, TONES[tone][0]));
      });
      Object.entries(nodes).forEach(([name, [x, y, tone = "other", text = name]]) => skeleton.push({
        ...cardPart({ x: x - size / 2, y: y - size / 2, width: size, height: size }, tone), id: id(`node-${name}`), type: "ellipse", roundness: null, strokeWidth: 2,
        ...(text === "" ? {} : { label: { text: String(text), fontSize: 18, fontFamily: 4, strokeColor: INK } }),
      }));
    },
  };
  draw(pen);
  PANELS.forEach(([name, tone], index) => skeleton.push(...panel(640, 126 + index * 150, 470, 130, name, tone, notes[index])));
  return { skeleton, ties };
};

const range = (from, to, tone) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, index) => [from + index, tone]));

/** Steps from a start cell to every open cell of a grid ("#" is a wall). */
export function gridDistances(rows, [startRow, startColumn]) {
  const steps = rows.map((row) => [...row].map(() => null));
  steps[startRow][startColumn] = 0;
  const queue = [[startRow, startColumn]];
  for (const [r, c] of queue) for (const [y, x] of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]) {
    if (rows[y]?.[x] === "." && steps[y][x] === null) { steps[y][x] = steps[r][c] + 1; queue.push([y, x]); }
  }
  return steps;
}
/** The table of the longest common subsequence of two words. */
export function commonTable(a, b) {
  const table = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i += 1) for (let j = 1; j <= b.length; j += 1) table[i][j] = a[i - 1] === b[j - 1] ? table[i - 1][j - 1] + 1 : Math.max(table[i - 1][j], table[i][j - 1]);
  return table;
}

export const DSA_PATTERNS = {
  "two-pointers": board("Two pointers", "Find two numbers that make 11 in a sorted row", [
    ["The row is sorted and you look for a pair,", "or you compare both ends."],
    ["Too big: move the right one in.", "Too small: move the left one in."],
    ["Time O(n): every step drops one number.", "Space O(1)."],
  ], ({ row, under, text }) => [[0, 5, "1 + 11 = 12, too big"], [0, 4, "1 + 8 = 9, too small"], [1, 4, "3 + 8 = 11, found"]].forEach(([left, right, words], step) => {
    const [y, tone] = [126 + step * 146, step === 2 ? "storage" : "workload"];
    row(80, y, [1, 3, 4, 6, 8, 11], { [left]: tone, [right]: tone });
    under(80, y, left, "left", tone); under(80, y, right, "right", tone);
    text(432, y + 14, words, step === 2 ? "storage" : "other", 16);
  })),
  "sliding-window": board("Sliding window", "The largest sum of 3 neighbours", [
    ["You need the best stretch of neighbours:", "longest, shortest, largest sum."],
    ["Add the number that comes in,", "subtract the one that goes out."],
    ["Time O(n) instead of O(n × k).", "Space O(1), or a map of what is inside."],
  ], ({ row, text }) => [["2 + 1 + 5 = 8", 0], ["8 − 2 + 1 = 7", 1], ["7 − 1 + 3 = 9, best", 2], ["9 − 5 + 2 = 6", 3]].forEach(([words, from], step) => {
    row(80, 132 + step * 106, [2, 1, 5, 1, 3, 2], range(from, from + 2, step === 2 ? "storage" : "workload"));
    text(432, 146 + step * 106, words, step === 2 ? "storage" : "other", 16);
  })),
  "prefix-sum": board("Prefix sum", "Add up once, then any stretch is one subtraction", [
    ["Many questions about sums of a stretch,", "or stretches that add up to k."],
    ["prefix[i] is the sum of the first i numbers.", "Sum from a to b = prefix[b + 1] − prefix[a]."],
    ["Time O(n) once, then O(1) a question.", "Space O(n)."],
  ], ({ row, under, text, centre }) => {
    text(80, 128, "numbers"); row(136, 160, [3, 1, 4, 1, 5], range(1, 3, "workload"));
    text(80, 278, "prefix"); row(108, 310, [0, 3, 4, 8, 9, 14], { 1: "access", 4: "storage" });
    under(108, 310, 1, "before", "access"); under(108, 310, 4, "up to here", "storage");
    centre(276, 470, "1 + 4 + 1  =  9 − 3  =  6", "workload", 24);
  }),
  "kadane": board("Best stretch so far", "The largest sum of neighbours, with negative numbers (Kadane)", [
    ["The best stretch can start and end anywhere,", "and some numbers are negative."],
    ["Below zero? Start again at this number.", "Remember the best sum you ever had."],
    ["Time O(n), one walk.", "Space O(1)."],
  ], ({ row, text, centre }) => {
    text(80, 128, "numbers"); row(80, 160, [-2, 3, -1, 4, -5, 2], range(1, 3, "storage"));
    text(80, 250, "best sum that ends here"); row(80, 282, [-2, 3, 2, 6, 1, 3], { 3: "storage", 1: "workload" });
    text(80, 372, "start again?"); row(80, 404, ["", "yes", "", "", "", ""], { 1: "workload" });
    centre(246, 500, "3 − 1 + 4 = 6", "storage", 24);
  }),
  "hash-map": board("Hash map", "Two numbers that make 9, in any order", [
    ["You ask \"have I seen this before?\"", "or count how often something occurs."],
    ["Look for what is missing: 9 − number.", "Not there? Store this one and go on."],
    ["Time O(n), each look-up O(1) on average.", "Space O(n)."],
  ], ({ row, under, text, box, arrow }) => {
    row(80, 132, [4, 8, 3, 6], { 3: "workload", 2: "storage" }); under(80, 132, 3, "now", "workload");
    text(330, 146, "9 − 6 = 3, seen?", "workload");
    text(80, 262, "seen so far"); text(250, 262, "place");
    [[4, 0], [8, 1], [3, 2]].forEach(([key, place], index) => { const tone = index === 2 ? "storage" : "other"; box(80, 296 + index * 62, 150, 52, key, tone); box(240, 296 + index * 62, 100, 52, place, tone); });
    arrow([[450, 180], [470, 330], [350, 446]], "storage"); text(400, 470, "yes: places 2 and 3", "storage");
  }),
  "binary-search": board("Binary search", "Find 16 in a sorted row", [
    ["The row is sorted, or one question splits", "it into a \"no\" part and a \"yes\" part."],
    ["Look in the middle, throw one half away.", "mid = low + (high − low) / 2"],
    ["Time O(log n): a million takes 20 looks.", "Space O(1)."],
  ], ({ row, under, text }) => [[0, 6, 3, "12 is too small"], [4, 6, 5, "23 is too big"], [4, 4, 4, "found"]].forEach(([low, high, mid, words], step) => {
    const y = 126 + step * 146;
    row(80, y, [2, 5, 8, 12, 16, 23, 38], { ...range(low, high, "workload"), [mid]: step === 2 ? "storage" : "config" }, 54);
    under(80, y, mid, "mid", step === 2 ? "storage" : "config", 54);
    text(474, y + 14, words, step === 2 ? "storage" : "other", 16);
  })),
  "search-the-answer": board("Search the answer", "The smallest van that moves all boxes in 4 trips", [
    ["\"The smallest that still works\", and once", "it works, everything bigger works too."],
    ["Write works(x), then search the first yes.", "Boxes in order: 3, 2, 4, 1, 3, 2"],
    ["Time O(n × log of the range).", "Space O(1)."],
  ], ({ row, under, text, box }) => {
    text(80, 128, "size of the van"); row(80, 160, [1, 2, 3, 4, 5, 6, 7, 8]);
    text(80, 242, "4 trips enough?"); row(80, 274, ["no", "no", "no", "no", "yes", "yes", "yes", "yes"], { ...range(0, 3, "access"), ...range(4, 7, "storage") });
    under(80, 274, 4, "first yes", "storage");
    text(80, 408, "with size 5");
    ["3 2", "4 1", "3 2"].forEach((load, index) => box(80 + index * 130, 440, 116, 50, load, "storage")); box(470, 440, 116, 50, "", "other");
  }),
  "merge-intervals": board("Merge intervals", "Meetings that overlap become one", [
    ["You get starts and ends: meetings,", "bookings, ranges of numbers."],
    ["Sort by start. Starts before the last one", "ends? Stretch it. If not, begin a new one."],
    ["Time O(n log n), for the sorting.", "Space O(n) for the answer."],
  ], ({ text, box, centre }) => {
    const bar = ([from, to], y, tone) => box(80 + (from - 1) * 44, y, (to - from) * 44, 40, `${from} – ${to}`, tone, 17);
    text(80, 128, "sorted by start");
    [[1, 4], [3, 7], [9, 11], [10, 12]].forEach((item, index) => bar(item, 164 + index * 50, index < 2 ? "workload" : "config"));
    text(80, 392, "merged"); bar([1, 7], 428, "storage"); bar([9, 12], 428, "storage");
    Array.from({ length: 12 }, (_, index) => centre(80 + index * 44, 492, String(index + 1), undefined, 15));
  }),
  "greedy": board("Greedy", "The most talks one person can visit", [
    ["The best choice now never spoils later ones.", "Try to break it with a small example first."],
    ["Sort by end. Take a talk when it starts", "after the last one you took has ended."],
    ["Time O(n log n), for the sorting.", "Space O(1)."],
  ], ({ text, box, centre }) => {
    text(80, 128, "sorted by end"); text(330, 128, "taken", "storage"); text(400, 128, "skipped", "access");
    [[1, 3, 1], [2, 5, 0], [4, 6, 1], [3, 8, 0], [7, 9, 1], [8, 12, 0]].forEach(([from, to, taken], index) => box(80 + (from - 1) * 44, 166 + index * 52, (to - from) * 44, 42, `${from} – ${to}`, taken ? "storage" : "access", 17));
    Array.from({ length: 12 }, (_, index) => centre(80 + index * 44, 500, String(index + 1), undefined, 15));
  }),
  "monotonic-stack": board("Monotonic stack", "The next larger number for each one", [
    ["Next or previous larger or smaller:", "temperatures, prices, bars, water."],
    ["Larger than the top? Take the top off: this", "number is its answer. Then put it on."],
    ["Time O(n): each goes on and off once.", "Space O(n)."],
  ], ({ row, text, box, centre }) => {
    text(80, 146, "numbers"); row(200, 132, [2, 1, 5, 3, 4], { 2: "workload" }, 76);
    text(80, 222, "next larger"); row(200, 208, [5, 5, "–", 4, "–"], { 0: "storage", 1: "storage", 3: "storage" }, 76);
    text(80, 440, "the stack\nafter each");
    [[2], [2, 1], [5], [5, 3], [5, 4]].forEach((stack, step) => { stack.forEach((value, level) => box(200 + step * 76, 456 - level * 56, 70, 50, value, "config")); centre(235 + step * 76, 530, `step ${step + 1}`, undefined, 15); });
  }),
  "fast-slow": board("Fast and slow", "Does this list have a cycle?", [
    ["A cycle in a list, the middle of a list,", "or a number that comes back."],
    ["Slow takes 1 step, fast takes 2.", "In a cycle they have to meet."],
    ["Time O(n).", "Space O(1): no list of visited nodes."],
  ], ({ graph, text, row }) => {
    graph({ 1: [110, 190], 2: [220, 190], 3: [330, 190], 4: [450, 150, "storage"], 5: [450, 260] }, [[1, 2, "other", "", true], [2, 3, "other", "", true], [3, 4, "workload", "", true], [4, 5, "workload", "", true], [5, 3, "workload", "", true]]);
    text(490, 138, "meet here", "storage");
    text(80, 348, "slow"); row(150, 334, [1, 2, 3, 4], { 3: "storage" }, 76);
    text(80, 424, "fast"); row(150, 410, [1, 3, 5, 4], { 3: "storage" }, 76);
  }),
  "reverse-list": board("Reverse a list", "Turn each arrow around, one after the other", [
    ["Reverse a list or a part of it,", "or check whether it reads the same back."],
    ["Keep next, point current back to previous,", "then move all three one on."],
    ["Time O(n), one walk.", "Space O(1)."],
  ], ({ graph, text, centre }) => {
    const names = ["a", "b", "c", "d"];
    const list = (y, tones, links) => ({ nodes: names.map((name, index) => [name, [115 + index * 120, y, tones[index], index + 1]]), links });
    [["before", list(180, [], [["a", "b"], ["b", "c"], ["c", "d"]])], ["in between", list(320, ["storage", "storage", "config"], [["b", "a"], ["c", "d"]])], ["after", list(480, Array(4).fill("storage"), [["b", "a"], ["c", "b"], ["d", "c"]])]].forEach(([name, { nodes, links }], step) => {
      text(80, nodes[0][1][1] - 54, name);
      graph(Object.fromEntries(nodes.map(([key, value]) => [`${key}${step}`, value])), links.map(([from, to]) => [`${from}${step}`, `${to}${step}`, from > to ? "storage" : "other", "", true]));
    });
    centre(235, 362, "previous", "storage", 15); centre(355, 362, "current", "config", 15); centre(475, 362, "next", undefined, 15);
  }),
  "top-k": board("Heap for the top k", "The 3 largest of many numbers", [
    ["The k largest, smallest or most frequent,", "also when numbers keep coming."],
    ["Keep k numbers in a min-heap. Larger than", "the smallest one? Swap them."],
    ["Time O(n log k).", "Space O(k), not O(n)."],
  ], ({ row, text, graph, centre }) => {
    text(80, 128, "numbers"); row(80, 160, [7, 2, 9, 4, 8, 5], { 0: "storage", 2: "storage", 4: "storage" });
    text(80, 258, "the heap at the end");
    graph({ 7: [250, 320, "config"], 9: [160, 430, "storage"], 8: [340, 430, "storage"] }, [[7, 9], [7, 8]], 60);
    text(300, 308, "smallest on top: the one to beat", "config", 16); centre(250, 510, "5 is not larger than 7, so it stays out", undefined, 16);
  }),
  "backtracking": board("Backtracking", "All subsets of a, b and c", [
    ["All combinations, orders or ways to fill", "something in: subsets, queens, sudoku."],
    ["Choose, go deeper, undo the choice.", "Stop early where it cannot work."],
    ["Time O(2ⁿ) here, O(n!) for all orders.", "Space O(n), as deep as the tree."],
  ], ({ graph, centre }) => {
    graph({ none: [340, 160, "other", "{ }"], a: [180, 270, "workload"], b: [370, 270, "workload"], c: [510, 270, "workload"], ab: [120, 380, "service"], ac: [240, 380, "service"], bc: [370, 380, "service"], abc: [120, 490, "storage"] },
      [["none", "a", "other", "+a"], ["none", "b", "other", ""], ["none", "c", "other", "+c"], ["a", "ab"], ["a", "ac"], ["b", "bc"], ["ab", "abc"]], 58);
    centre(420, 490, "only letters after the last one,\nso nothing comes twice", undefined, 16);
  }),
  "tree-walks": board("Tree walks", "Four orders to visit the same tree", [
    ["Anything with a tree: heights, sums, paths,", "copies, comparing two trees."],
    ["Preorder: me first. Inorder: me in between.", "Postorder: me last. Level order: a queue."],
    ["Time O(n).", "Space O(height), or O(width) for levels."],
  ], ({ graph, text, row }) => {
    graph({ 4: [340, 150, "workload"], 2: [210, 220, "service"], 6: [470, 220, "service"], 1: [140, 296], 3: [280, 296], 5: [400, 296], 7: [540, 296] }, [[4, 2], [4, 6], [2, 1], [2, 3], [6, 5], [6, 7]], 46);
    [["preorder", [4, 2, 1, 3, 6, 5, 7]], ["inorder", [1, 2, 3, 4, 5, 6, 7]], ["postorder", [1, 3, 2, 5, 7, 6, 4]], ["levels", [4, 2, 6, 1, 3, 5, 7]]].forEach(([name, order], index) => {
      text(80, 352 + index * 52, name); row(190, 344 + index * 52, order, { [order.indexOf(4)]: "workload" }, 52);
    });
  }),
  "search-tree": board("Search tree", "Find 6: smaller goes left, larger goes right", [
    ["Sorted data that changes: insert, delete,", "next larger, k-th smallest."],
    ["Compare and take one side.", "Walking it inorder gives the sorted row."],
    ["Time O(height): O(log n) when balanced,", "O(n) when it is one long line."],
  ], ({ graph, text }) => {
    graph({ 8: [340, 170, "config"], 3: [220, 280, "config"], 10: [460, 280], 1: [150, 390], 6: [290, 390, "storage"], 14: [540, 390], 4: [240, 500], 7: [340, 500] }, [[8, 3, "config"], [8, 10], [3, 1], [3, 6, "config"], [10, 14], [6, 4], [6, 7]]);
    text(150, 196, "6 < 8", "config", 16); text(262, 318, "6 > 3", "config", 16); text(326, 378, "found", "storage", 16);
  }),
  "bfs": board("Breadth-first search", "The fewest steps through a maze", [
    ["The fewest steps when all steps cost the", "same: mazes, word chains, spreading."],
    ["A queue: take the first, add its new", "neighbours. Mark them when you add them."],
    ["Time O(cells), or O(nodes + edges).", "Space O(cells)."],
  ], ({ box, text }) => {
    const maze = ["..#....", ".#..#..", "...#...", ".#...#.", "...#..."];
    const tones = ["workload", "service", "service", "storage", "storage", "config", "config", "entry", "entry", "access"];
    gridDistances(maze, [0, 0]).forEach((cells, r) => cells.forEach((steps, c) => box(80 + c * 70, 132 + r * 70, 64, 64, steps === null ? "" : steps, steps === null ? "other" : tones[Math.min(steps, 9)])));
    text(80, 496, "each number: steps from the 0. Empty: wall", undefined, 16);
  }),
  "flood-fill": board("Depth-first search", "Count the islands", [
    ["Groups that hang together, cycles, paths,", "or walking everything there is."],
    ["Land you have not seen? Count one, then walk", "all land next to it and mark it."],
    ["Time O(cells), or O(nodes + edges).", "Space O(cells) for the deepest walk."],
  ], ({ box, text }) => {
    const map = ["AA...B.", "A...BB.", "A......", "...CC..", "..CC..D"];
    const tones = { A: "storage", B: "workload", C: "config", D: "access", ".": "other" };
    map.forEach((cells, r) => [...cells].forEach((cell, c) => box(80 + c * 70, 132 + r * 70, 64, 64, cell === "." ? "" : "ABCD".indexOf(cell) + 1, tones[cell])));
    text(80, 496, "4 islands; corners do not count as next to", undefined, 16);
  }),
  "topological-sort": board("Topological sort", "What has to come first?", [
    ["Tasks or courses that need others first,", "build orders, or finding a cycle."],
    ["Take a task that waits for nothing,", "remove its arrows, and go on."],
    ["Time O(nodes + edges).", "Something left over? Then there is a cycle."],
  ], ({ graph, text, box }) => {
    graph({ plan: [120, 220, "storage"], buy: [270, 160, "workload"], dig: [270, 290, "workload"], build: [420, 220, "config"], paint: [550, 220, "access"] },
      [["plan", "buy", "other", "", true], ["plan", "dig", "other", "", true], ["buy", "build", "other", "", true], ["dig", "build", "other", "", true], ["build", "paint", "other", "", true]], 74);
    text(80, 366, "waits for"); [["plan", 0], ["buy", 1], ["dig", 1], ["build", 2], ["paint", 1]].forEach(([name, count], index) => box(180 + index * 84, 352, 78, 46, count, count ? "other" : "storage"));
    text(80, 446, "one order"); [["plan", "storage"], ["buy", "workload"], ["dig", "workload"], ["build", "config"], ["paint", "access"]].forEach(([name, tone], index) => box(180 + index * 84, 432, 78, 46, name, tone, 17));
  }),
  "dijkstra": board("Shortest path", "Roads with different lengths (Dijkstra)", [
    ["The cheapest way when steps cost different", "amounts, and none is negative."],
    ["Take the nearest open place from a heap.", "Is the way through it shorter? Write it down."],
    ["Time O(edges × log nodes).", "Negative costs? Use Bellman-Ford."],
  ], ({ graph, text, box }) => {
    graph({ S: [110, 240, "storage"], A: [290, 160, "storage"], B: [290, 320, "storage"], D: [500, 240, "config"] }, [["S", "A", "other", 4, true], ["S", "B", "storage", 1, true], ["B", "A", "storage", 2, true], ["A", "D", "storage", 1, true], ["B", "D", "other", 5, true]], 60);
    [["", "S", "A", "B", "D"], ["start", 0, "∞", "∞", "∞"], ["take S", 0, 4, 1, "∞"], ["take B", 0, 3, 1, 6], ["take A", 0, 3, 1, 4]].forEach((cells, r) => cells.forEach((cell, c) => {
      const y = 372 + r * 37;
      if (c === 0 || r === 0) text(c ? 240 + (c - 1) * 90 : 80, y + 5, String(cell), undefined, 16); else box(210 + (c - 1) * 90, y, 84, 32, cell, r === 4 ? "storage" : "other", 16);
    }));
  }),
  "union-find": board("Union-find", "Who belongs together?", [
    ["Groups that grow together: networks,", "accounts, the cheapest way to link all."],
    ["Everyone points up to a leader. Join two", "groups: one leader points to the other."],
    ["Almost O(1) a question, when each look-up", "lets everyone point straight to the leader."],
  ], ({ graph, text, arrow }) => {
    text(80, 128, "join 3 and 5");
    graph({ 1: [150, 200, "storage"], 2: [100, 300], 3: [200, 300, "config"], 4: [440, 200, "workload"], 5: [440, 300, "config"], 6: [440, 400] }, [[2, 1, "other", "", true], [3, 1, "other", "", true], [5, 4, "other", "", true], [6, 5, "other", "", true]]);
    arrow([[410, 200], [180, 200]], "storage", true); text(250, 168, "new leader: 1", "storage", 16);
    text(80, 392, "after looking up 6", undefined, 17);
    graph({ "1b": [290, 440, "storage", 1], "2b": [130, 530, "other", 2], "3b": [210, 530, "other", 3], "4b": [290, 530, "other", 4], "5b": [370, 530, "other", 5], "6b": [450, 530, "other", 6] }, ["2b", "3b", "4b", "5b", "6b"].map((name) => [name, "1b", "other", "", true]), 44);
  }),
  "trie": board("Trie", "Words that begin the same share their letters", [
    ["Begins with …, word lists, search boxes,", "or many words at once in a grid."],
    ["One node per letter. Mark where a word", "ends, or \"car\" hides inside \"card\"."],
    ["Time O(length of the word).", "Space O(all letters)."],
  ], ({ graph, text }) => {
    graph({ top: [320, 150, "other", ""], c: [210, 230], a: [210, 310], r: [130, 390, "storage"], t: [290, 390, "storage"], d: [130, 480, "storage"], s: [440, 230], u: [440, 310], n: [440, 390, "storage"] },
      [["top", "c"], ["top", "s"], ["c", "a"], ["a", "r"], ["a", "t"], ["r", "d"], ["s", "u"], ["u", "n"]]);
    text(60, 378, "car", "storage", 16); text(326, 378, "cat", "storage", 16); text(166, 468, "card", "storage", 16); text(476, 378, "sun", "storage", 16);
  }),
  "dp-row": board("Dynamic programming, one row", "How many ways up 6 stairs, 1 or 2 at a time?", [
    ["The answer for n follows from smaller ones,", "and the same ones are needed many times."],
    ["Say what ways[i] means, how it follows,", "and what the first ones are."],
    ["Time O(n) instead of O(2ⁿ).", "Space O(1): only the last two are needed."],
  ], ({ row, text, box, arrow, centre }) => {
    [0, 1, 2, 3, 4, 5, 6].forEach((stair) => box(100 + stair * 62, 270 - stair * 22, 58, 24 + stair * 22, "", stair === 6 ? "storage" : "other"));
    text(80, 324, "stair"); row(150, 310, [0, 1, 2, 3, 4, 5, 6], {}, 62); text(80, 400, "ways"); row(150, 386, [1, 1, 2, 3, 5, 8, 13], { 4: "workload", 5: "workload", 6: "storage" }, 62);
    arrow([[426, 446], [470, 482], [540, 448]], "workload"); arrow([[488, 446], [514, 464], [546, 446]], "workload");
    centre(300, 500, "ways[6] = ways[5] + ways[4]", "storage", 20);
  }),
  "dp-table": board("Dynamic programming, a table", "The longest letters in order that two words share", [
    ["Two words, or things and a limit: edits,", "knapsack, coins, paths in a grid."],
    ["Same letter: 1 more than up-left.", "If not: the larger of up and left."],
    ["Time O(n × m).", "Space O(n × m), or two rows."],
  ], ({ box, centre }) => {
    const [a, b] = ["PLANT", "PAINT"];
    const table = commonTable(a, b);
    const used = new Set();
    for (let i = a.length, j = b.length; i && j;) { if (a[i - 1] === b[j - 1]) { used.add(`${i}-${j}`); i -= 1; j -= 1; } else if (table[i - 1][j] >= table[i][j - 1]) i -= 1; else j -= 1; }
    [...b].forEach((letter, j) => centre(135 + (j + 1) * 60 + 27, 142, letter, "workload", 20)); [...a].forEach((letter, i) => centre(108, 166 + (i + 1) * 54 + 24, letter, "config", 20));
    table.forEach((line, i) => line.forEach((value, j) => box(135 + j * 60, 166 + i * 54, 54, 48, value, used.has(`${i}-${j}`) ? "storage" : "other")));
    centre(310, 516, "P, A, N, T: 4 letters", "storage", 20);
  }),
  "bits": board("Bits", "Every number comes twice, except one", [
    ["Pairs that cancel, sets of at most 60 things,", "or powers of two."],
    ["x ^ x = 0 and x ^ 0 = x, in any order.", "x & (x − 1) removes the lowest 1."],
    ["Time O(n).", "Space O(1)."],
  ], ({ row, text, box }) => {
    [[5, "storage"], [9, "workload"], [5, "storage"], [12, "config"], [9, "workload"]].forEach(([number, tone], index) => {
      text(100, 142 + index * 62, String(number), tone, 20); row(170, 132 + index * 62, [...number.toString(2).padStart(4, "0")], Object.fromEntries([...number.toString(2).padStart(4, "0")].map((bit, at) => [at, bit === "1" ? tone : "other"])), 56);
      if (index) text(420, 142 + index * 62, "^", undefined, 22);
    });
    text(100, 468, "12", "config", 20); row(170, 458, [1, 1, 0, 0], { 0: "config", 1: "config" }, 56); text(420, 468, "what is left", "config"); box(80, 446, 440, 2, "", "other");
  }),
};
