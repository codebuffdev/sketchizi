/**
 * Brainstorming frameworks. Pure data + a pure layout function: no React, no board state.
 *
 * A framework is a set of zones (rendered as board clusters) holding starter cards. Zones sit on a coarse grid
 * (`col` / `row`); `layoutFramework` turns that into relative pixel rectangles, so adding a framework to a board
 * is "find a free rectangle of that size, then offset everything into it" (see frameworkInsert.js).
 */
import { DEFAULT_CARD_WIDTH } from "./thinkingModel.js";
import { starterMapFrame } from "./mindmap/mindMapModel.ts";

export const FRAMEWORK_CATEGORIES = Object.freeze([
  { id: "ideas", label: "Get ideas" },
  { id: "decide", label: "Decide" },
  { id: "debug", label: "Find the cause" },
  { id: "plan", label: "Plan" },
]);

const ZONE_PAD = 24;
export const ZONE_HEADER = 60; // room for the cluster title above the first card
export const CARD_SLOT = 64; // height kept for a starter card
const CARD_STACK_GAP = 20;
const ZONE_GAP = 40;

// A starter card is empty: its hint says what goes there and gives way to what is typed. Nothing has to be deleted first.
const card = (key, type, hint) => ({ key, type, hint });
const zone = (key, title, color, col, row, cards, extra = {}) => ({ key, title, color, col, row, cards, ...extra });
const many = (count, make) => Array.from({ length: count }, (_, index) => make(index + 1));

// Zone colours are cluster colours (slate | teal | amber | indigo).
export const FRAMEWORKS = Object.freeze([
  // ---- get ideas
  {
    id: "how-might-we", title: "How Might We", category: "ideas", quickPick: 1, icon: "layers", accent: "question",
    description: "Turn a problem into questions",
    zones: [
      zone("problem", "Problem", "slate", 0, 0, [card("hm-problem", "note", "What is the problem, and for whom?")]),
      zone("questions", "How might we…", "amber", 1, 0, [card("hm-q1", "question", "…make it easier?"), card("hm-q2", "question", "…avoid it altogether?"), card("hm-q3", "question", "…turn it into a good thing?")]),
      zone("ideas", "Ideas", "indigo", 2, 0, many(3, (n) => card(`hm-i${n}`, "hypothesis", n === 1 ? "The first answer that comes up" : "Another one"))),
    ],
    edges: [],
  },
  {
    id: "scamper", title: "SCAMPER", category: "ideas", quickPick: 2, icon: "grid", accent: "hypothesis",
    description: "Seven ways to change something that exists",
    zones: [
      zone("s", "Substitute", "indigo", 0, 0, [card("sc-s", "note", "What could we swap out?")]),
      zone("c", "Combine", "teal", 1, 0, [card("sc-c", "note", "What could it be joined with?")]),
      zone("a", "Adapt", "amber", 2, 0, [card("sc-a", "note", "Who solved this before, somewhere else?")]),
      zone("m", "Magnify or shrink", "slate", 3, 0, [card("sc-m", "note", "What if it was much bigger, or tiny?")]),
      zone("p", "Put to another use", "indigo", 0, 1, [card("sc-p", "note", "Who else could use it?")]),
      zone("e", "Eliminate", "teal", 1, 1, [card("sc-e", "note", "What could we leave out?")]),
      zone("r", "Reverse", "amber", 2, 1, [card("sc-r", "note", "What if the order was turned around?")]),
    ],
    edges: [],
  },
  {
    id: "crazy-eights", title: "Crazy 8s", category: "ideas", icon: "grid", accent: "insight",
    description: "Eight ideas in eight minutes, no judging",
    zones: [zone("ideas", "Eight ideas, one minute each", "indigo", 0, 0, many(8, (n) => card(`c8-${n}`, "note", `Idea ${n}`)), { cols: 4 })],
    edges: [],
  },
  {
    id: "worst-idea", title: "Worst Idea First", category: "ideas", icon: "arrows", accent: "question",
    description: "List ways to make it fail, then flip each one",
    zones: [
      zone("worst", "Make it worse", "amber", 0, 0, many(3, (n) => card(`wi-w${n}`, "note", n === 1 ? "A sure way to ruin it" : "Another one"))),
      zone("flip", "Flip it", "teal", 1, 0, many(3, (n) => card(`wi-f${n}`, "insight", "The opposite, as something to do"))),
    ],
    edges: many(3, (n) => [`wi-w${n}`, `wi-f${n}`, ""]),
  },
  {
    // Not a zones-and-cards framework: it spawns a mind map (root + four branches) instead. `kind` tells the
    // insert code, the layout and the gallery thumbnail to take the mind-map path; `zones` stays empty so generic code is safe.
    id: "mind-map", kind: "mindmap", title: "Mind Map", category: "ideas", icon: "mindmap", accent: "insight",
    description: "One topic in the middle, ideas branching out",
    zones: [], edges: [],
  },
  // ---- decide
  {
    id: "pros-cons-unknowns", title: "Pros and Cons", category: "decide", quickPick: 4, icon: "scale", accent: "note",
    description: "For, against, what you don't know, and the call",
    zones: [
      zone("pros", "Pros", "teal", 0, 0, [card("pc-p1", "note", "A reason to do it"), card("pc-p2", "note", "Another one")]),
      zone("cons", "Cons", "amber", 1, 0, [card("pc-c1", "note", "A reason not to"), card("pc-c2", "note", "Another one")]),
      zone("unknowns", "Don't know yet", "slate", 0, 1, [card("pc-unknown", "question", "What could change the answer?")]),
      zone("decision", "Decision", "indigo", 1, 1, [card("pc-decision", "insight", "What we do, and why")]),
    ],
    edges: [],
  },
  {
    id: "impact-effort", title: "Impact and Effort", category: "decide", quickPick: 5, icon: "quadrant", accent: "hypothesis",
    description: "Which ideas to do first, and which to drop",
    zones: [
      zone("quick", "Do first", "teal", 0, 0, [card("ie-quick", "hypothesis", "Big impact, little effort")]),
      zone("big", "Plan it", "indigo", 1, 0, [card("ie-big", "hypothesis", "Big impact, a lot of effort")]),
      zone("fill", "Maybe", "slate", 0, 1, [card("ie-fill", "note", "Small impact, little effort")]),
      zone("park", "Drop", "amber", 1, 1, [card("ie-park", "note", "Small impact, a lot of effort")]),
    ],
    edges: [],
  },
  {
    id: "moscow", title: "MoSCoW", category: "decide", icon: "quadrant", accent: "insight",
    description: "Must, should, could, and not this time",
    zones: [
      zone("must", "Must have", "teal", 0, 0, [card("mo-must", "note", "It does not work without this")]),
      zone("should", "Should have", "indigo", 1, 0, [card("mo-should", "note", "Important, but it can wait a bit")]),
      zone("could", "Could have", "slate", 0, 1, [card("mo-could", "note", "Nice if there is time")]),
      zone("wont", "Not this time", "amber", 1, 1, [card("mo-wont", "note", "Agreed: we leave this out")]),
    ],
    edges: [],
  },
  {
    id: "swot", title: "SWOT", category: "decide", icon: "compass", accent: "insight",
    description: "Strengths, weaknesses, opportunities, threats",
    zones: [
      zone("s", "Strengths", "teal", 0, 0, [card("sw-s", "insight", "What do we do well?")]),
      zone("w", "Weaknesses", "slate", 1, 0, [card("sw-w", "note", "Where do we fall short?")]),
      zone("o", "Opportunities", "indigo", 0, 1, [card("sw-o", "hypothesis", "What could we make use of?")]),
      zone("t", "Threats", "amber", 1, 1, [card("sw-t", "question", "What could hurt us?")]),
    ],
    edges: [],
  },
  // ---- find the cause
  {
    // Read left to right, then back along the second row, so each arrow is short.
    id: "five-whys", title: "5 Whys", category: "debug", quickPick: 3, icon: "chain", accent: "question",
    description: "Ask why until you reach the real cause",
    zones: [zone("chain", "Keep asking why", "amber", 0, 0, [
      card("w-symptom", "note", "What went wrong?"), card("w-1", "question", "Why did that happen?"), card("w-2", "question", "And why was that?"),
      card("w-root", "insight", "The real cause: fix this one"), card("w-4", "question", "And why was that?"), card("w-3", "question", "And why was that?"),
    ], { cols: 3, gap: 64 })],
    edges: [["w-symptom", "w-1", ""], ["w-1", "w-2", ""], ["w-2", "w-3", ""], ["w-3", "w-4", ""], ["w-4", "w-root", ""]],
  },
  {
    id: "pre-mortem", title: "Pre-Mortem", category: "debug", icon: "shield", accent: "hypothesis",
    description: "Say it failed, then prevent the reasons",
    zones: [
      zone("modes", "It failed because…", "amber", 0, 0, [card("pm-mode-1", "note", "The most likely reason"), card("pm-mode-2", "note", "One nobody talks about")]),
      zone("signs", "First sign", "slate", 1, 0, [card("pm-sign-1", "question", "What would we notice first?"), card("pm-sign-2", "question", "What would we notice first?")]),
      zone("mitigations", "What we do now", "teal", 2, 0, [card("pm-fix-1", "insight", "A step that prevents it"), card("pm-fix-2", "insight", "A step that prevents it")]),
    ],
    edges: [["pm-mode-1", "pm-sign-1", ""], ["pm-mode-2", "pm-sign-2", ""], ["pm-sign-1", "pm-fix-1", ""], ["pm-sign-2", "pm-fix-2", ""]],
  },
  {
    id: "assumption-mapping", title: "Assumptions", category: "debug", icon: "grid", accent: "hypothesis",
    description: "What you believe, and how to check it",
    zones: [
      zone("risky", "Not proven yet", "amber", 0, 0, [card("am-risk-h", "hypothesis", "We believe that…")]),
      zone("test", "How to check", "indigo", 1, 0, [card("am-risk-q", "question", "The cheapest test")]),
      zone("known", "We know this", "teal", 2, 0, [card("am-known-i", "insight", "Something we have proof for")]),
    ],
    edges: [["am-risk-h", "am-risk-q", ""]],
  },
  // ---- plan
  {
    id: "now-next-later", title: "Now, Next, Later", category: "plan", quickPick: 6, icon: "arrows", accent: "note",
    description: "A simple order, without dates",
    zones: [
      zone("now", "Now", "teal", 0, 0, [card("nn-now-1", "note", "What we work on today"), card("nn-now-2", "note", "One more, not five")]),
      zone("next", "Next", "indigo", 1, 0, [card("nn-next-1", "note", "What comes after that"), card("nn-next-2", "note", "Another one")]),
      zone("later", "Later", "slate", 2, 0, [card("nn-later-1", "note", "Good, but not yet"), card("nn-later-2", "note", "Another one")]),
    ],
    edges: [],
  },
  {
    id: "start-stop-continue", title: "Start, Stop, Continue", category: "plan", icon: "arrows", accent: "insight",
    description: "Look back: what to change and what to keep",
    zones: [
      zone("start", "Start", "teal", 0, 0, [card("ss-start-1", "insight", "What should we begin doing?"), card("ss-start-2", "insight", "Another one")]),
      zone("stop", "Stop", "amber", 1, 0, [card("ss-stop-1", "note", "What does not help?"), card("ss-stop-2", "note", "Another one")]),
      zone("continue", "Continue", "slate", 2, 0, [card("ss-keep-1", "note", "What works well?"), card("ss-keep-2", "note", "Another one")]),
    ],
    edges: [],
  },
  {
    id: "first-principles", title: "First Principles", category: "plan", icon: "layers", accent: "insight",
    description: "Drop the assumptions, build up from facts",
    zones: [
      zone("problem", "Core Problem", "amber", 0, 0, [card("fp-problem", "question", "What are we solving, in one line?")]),
      zone("assumptions", "Hidden Assumptions", "slate", 1, 0, [card("fp-assume", "note", "What do we take for granted?")]),
      zone("truths", "Fundamental Truths", "teal", 2, 0, [card("fp-truths", "insight", "What is true without them?")]),
      zone("solution", "New Solution", "indigo", 3, 0, [card("fp-solution", "hypothesis", "What would we build from only that?")]),
    ],
    edges: [["fp-problem", "fp-assume", ""], ["fp-assume", "fp-truths", ""], ["fp-truths", "fp-solution", ""]],
  },
  {
    id: "gap-analysis", title: "From Here to There", category: "plan", icon: "arrows", accent: "note",
    description: "Today, the goal, and what is in between",
    zones: [
      zone("current", "Today", "slate", 0, 0, [card("ga-current", "note", "How does it work now?")]),
      zone("gaps", "In the way", "amber", 1, 0, [card("ga-gap-1", "question", "What is missing?"), card("ga-gap-2", "question", "What blocks us?")]),
      zone("target", "Goal", "indigo", 2, 0, [card("ga-target", "hypothesis", "How do we know we are there?")]),
    ],
    edges: [["ga-current", "ga-gap-1", ""], ["ga-gap-1", "ga-target", ""], ["ga-gap-2", "ga-target", ""]],
  },
  {
    id: "opportunity-solution-tree", title: "Goal to Test", category: "plan", icon: "tree", accent: "insight",
    description: "One goal, what people need, small tests",
    zones: [
      zone("outcome", "Goal", "teal", 0, 0, [card("os-outcome", "insight", "The one change we want to see")]),
      zone("opps", "What people need", "amber", 1, 0, [card("os-opp-1", "question", "What do they struggle with?"), card("os-opp-2", "question", "What else is in their way?")]),
      zone("experiments", "Small tests", "indigo", 2, 0, [card("os-exp-1", "hypothesis", "What if we try…"), card("os-exp-2", "hypothesis", "What if we try…")]),
    ],
    edges: [["os-outcome", "os-opp-1", ""], ["os-outcome", "os-opp-2", ""], ["os-opp-1", "os-exp-1", ""], ["os-opp-2", "os-exp-2", ""]],
  },
]);

export const frameworkById = (id) => FRAMEWORKS.find((fw) => fw.id === id) || null;

export const categoryLabel = (id) => FRAMEWORK_CATEGORIES.find((c) => c.id === id)?.label || "";

/** The rows shown in the Frameworks popover before the user searches or opens the gallery. */
export const quickPickFrameworks = () => FRAMEWORKS.filter((fw) => fw.quickPick).sort((a, b) => a.quickPick - b.quickPick);

/** Case-insensitive match on title, description or category label. An empty query matches everything. */
export function searchFrameworks(query, list = FRAMEWORKS) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return [...list];
  return list.filter((fw) => `${fw.title} ${fw.description} ${categoryLabel(fw.category)}`.toLowerCase().includes(needle));
}

export function frameworksInCategory(categoryId, list = FRAMEWORKS) {
  return categoryId === "all" ? [...list] : list.filter((fw) => fw.category === categoryId);
}

/**
 * Relative geometry (origin 0,0) for a framework: `{ width, height, zones: [{ key, title, color, x, y, width, height }],
 * cards: [{ key, zoneKey, type, hint, x, y }], edges }`. Zones in the same grid column share a width and zones in
 * the same row share a height, so quadrants line up.
 */
export function layoutFramework(framework) {
  if (framework.kind === "mindmap") {
    const { width, height } = starterMapFrame();
    return { width, height, zones: [], cards: [], edges: [] };
  }
  const gapOf = (zone) => zone.gap || CARD_STACK_GAP;
  const sizes = framework.zones.map((zone) => {
    const perRow = zone.cols || 1;
    const gap = gapOf(zone);
    const rows = Math.ceil(zone.cards.length / perRow);
    return {
      zone,
      width: ZONE_PAD * 2 + perRow * DEFAULT_CARD_WIDTH + (perRow - 1) * gap,
      height: ZONE_HEADER + rows * CARD_SLOT + (rows - 1) * gap + ZONE_PAD,
    };
  });
  const colWidths = [];
  const rowHeights = [];
  sizes.forEach(({ zone, width, height }) => {
    colWidths[zone.col] = Math.max(colWidths[zone.col] || 0, width);
    rowHeights[zone.row] = Math.max(rowHeights[zone.row] || 0, height);
  });
  const colX = [];
  const rowY = [];
  colWidths.forEach((w, i) => { colX[i] = i === 0 ? 0 : colX[i - 1] + colWidths[i - 1] + ZONE_GAP; });
  rowHeights.forEach((h, i) => { rowY[i] = i === 0 ? 0 : rowY[i - 1] + rowHeights[i - 1] + ZONE_GAP; });

  // Quadrant-style frameworks (more than one row) share row heights so they read as a grid; single-row flows keep each
  // zone's natural height.
  const equalise = rowHeights.length > 1;
  const zones = [];
  const cards = [];
  sizes.forEach(({ zone }) => {
    const x = colX[zone.col];
    const y = rowY[zone.row];
    const natural = sizes.find((s) => s.zone === zone).height;
    zones.push({ key: zone.key, title: zone.title, color: zone.color, x, y, width: colWidths[zone.col], height: equalise ? rowHeights[zone.row] : natural });
    const perRow = zone.cols || 1;
    zone.cards.forEach((c, index) => {
      cards.push({
        ...c,
        zoneKey: zone.key,
        x: x + ZONE_PAD + (index % perRow) * (DEFAULT_CARD_WIDTH + gapOf(zone)),
        y: y + ZONE_HEADER + Math.floor(index / perRow) * (CARD_SLOT + gapOf(zone)),
      });
    });
  });
  const width = colX[colX.length - 1] + colWidths[colWidths.length - 1];
  const height = rowY[rowY.length - 1] + rowHeights[rowHeights.length - 1];
  return { width, height, zones, cards, edges: framework.edges || [] };
}
