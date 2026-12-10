/**
 * Thinking Board frameworks. Pure data + a pure layout function: no React, no board state.
 *
 * A framework is a set of zones (rendered as board clusters) holding starter cards. Zones sit on a coarse grid
 * (`col` / `row`); `layoutFramework` turns that into relative pixel rectangles, so adding a framework to a board
 * is "find a free rectangle of that size, then offset everything into it" (see frameworkInsert.js).
 */
import { DEFAULT_CARD_HEIGHT, DEFAULT_CARD_WIDTH } from "./thinkingModel.js";
import { starterMapFrame } from "./mindmap/mindMapModel.ts";

export const FRAMEWORK_CATEGORIES = Object.freeze([
  { id: "debug", label: "Debug & Root Cause" },
  { id: "decide", label: "Decide & Prioritize" },
  { id: "plan", label: "Plan & Structure" },
]);

const ZONE_PAD = 24;
const ZONE_HEADER = 60; // room for the cluster title above the first card
const CARD_STACK_GAP = 20;
const ZONE_GAP = 40;

// Zone colours are cluster colours (slate | teal | amber | indigo), picked to echo the dominant card type inside.
const card = (key, type, title, body) => ({ key, type, title, body });

export const FRAMEWORKS = Object.freeze([
  {
    id: "first-principles",
    title: "First-Principles",
    category: "plan",
    recommended: true,
    quickPick: 1,
    icon: "layers",
    accent: "insight",
    description: "Core problem, hidden assumptions, fundamental truths, new solution",
    zones: [
      { key: "problem", title: "Core Problem", color: "amber", col: 0, row: 0, cards: [card("fp-problem", "question", "What are we actually solving?", "State the problem in one sentence, without naming a solution.")] },
      { key: "assumptions", title: "Hidden Assumptions", color: "slate", col: 1, row: 0, cards: [card("fp-assume", "note", "What are we taking for granted?", "List what “has to” be true today. Who says it does?")] },
      { key: "truths", title: "Fundamental Truths", color: "teal", col: 2, row: 0, cards: [card("fp-truths", "insight", "What is still true without them?", "Keep only what survives once the assumptions are gone.")] },
      { key: "solution", title: "New Solution", color: "indigo", col: 3, row: 0, cards: [card("fp-solution", "hypothesis", "Build up from the truths", "Propose something that starts from facts, not from how it is done today.")] },
    ],
    edges: [["fp-problem", "fp-assume", "leads to"], ["fp-assume", "fp-truths", "leads to"], ["fp-truths", "fp-solution", "leads to"]],
  },
  {
    id: "five-whys",
    title: "5 Whys Chain",
    category: "debug",
    quickPick: 2,
    icon: "chain",
    accent: "question",
    description: "Peel back symptoms step-by-step to uncover the root cause",
    zones: [
      { key: "symptom", title: "Symptom", color: "slate", col: 0, row: 0, cards: [card("w-symptom", "note", "What went wrong?", "Describe what you observed, not what you think caused it.")] },
      {
        key: "whys", title: "Why chain", color: "amber", col: 1, row: 0,
        cards: [
          card("w-1", "question", "Why 1", "Why did the symptom happen?"),
          card("w-2", "question", "Why 2", "Why did that happen?"),
          card("w-3", "question", "Why 3", "Why did that happen?"),
          card("w-4", "question", "Why 4", "Why did that happen?"),
        ],
      },
      { key: "root", title: "Root Cause", color: "teal", col: 2, row: 0, cards: [card("w-root", "insight", "The root cause", "If this were fixed, would the symptom stay away?")] },
    ],
    edges: [["w-symptom", "w-1", "why?"], ["w-1", "w-2", "why?"], ["w-2", "w-3", "why?"], ["w-3", "w-4", "why?"], ["w-4", "w-root", "leads to"]],
  },
  {
    id: "pre-mortem",
    title: "Pre-Mortem",
    category: "debug",
    quickPick: 3,
    icon: "shield",
    accent: "hypothesis",
    description: "Imagine failure 3 months out and surface risks before building",
    zones: [
      { key: "scenario", title: "Failure Scenario", color: "slate", col: 0, row: 0, cards: [card("pm-scenario", "note", "It is three months from now and this failed", "Describe what failure looks like, in one or two sentences.")] },
      { key: "modes", title: "Failure Modes", color: "indigo", col: 1, row: 0, cards: [card("pm-mode-1", "hypothesis", "It failed because…", "The most likely way this goes wrong."), card("pm-mode-2", "hypothesis", "It also failed because…", "A less obvious way it goes wrong.")] },
      { key: "signs", title: "Early Warning Signs", color: "amber", col: 0, row: 1, cards: [card("pm-sign-1", "question", "What would we notice first?", "The earliest signal that a failure mode is starting."), card("pm-sign-2", "question", "Who would notice it?", "Who sees the signal, and how fast does it reach us?")] },
      { key: "mitigations", title: "Mitigations", color: "teal", col: 1, row: 1, cards: [card("pm-fix-1", "insight", "What we can do now", "A step that makes the top failure mode less likely."), card("pm-fix-2", "insight", "What we do if it happens", "A fallback that limits the damage.")] },
    ],
    edges: [],
  },
  {
    id: "assumption-mapping",
    title: "Assumption Mapping",
    category: "debug",
    icon: "grid",
    accent: "hypothesis",
    description: "Sort what you believe by how risky it is and how well you know it",
    zones: [
      { key: "risky", title: "High Risk / Unvalidated", color: "indigo", col: 0, row: 0, cards: [card("am-risk-h", "hypothesis", "We believe that…", "An assumption that would sink the plan if wrong."), card("am-risk-q", "question", "How could we test it?", "The cheapest experiment that could prove it wrong.")] },
      { key: "known", title: "Lower Risk / Known", color: "teal", col: 1, row: 0, cards: [card("am-known-i", "insight", "What we have evidence for", "Backed by data, research or direct experience."), card("am-known-n", "note", "What is safe to assume", "Low stakes, or cheap to fix if it turns out wrong.")] },
    ],
    edges: [],
  },
  {
    id: "pros-cons-unknowns",
    title: "Pros, Cons & Unknowns",
    category: "decide",
    quickPick: 4,
    icon: "scale",
    accent: "note",
    description: "Compare two options side-by-side with trade-offs and open questions",
    zones: [
      { key: "a", title: "Option A", color: "slate", col: 0, row: 0, cards: [card("pc-a", "note", "Option A", "Pros, cons and what it costs.")] },
      { key: "b", title: "Option B", color: "slate", col: 1, row: 0, cards: [card("pc-b", "note", "Option B", "Pros, cons and what it costs.")] },
      { key: "tradeoffs", title: "Key Trade-Offs", color: "teal", col: 0, row: 1, cards: [card("pc-trade", "insight", "What we give up either way", "The trade that actually decides this.")] },
      { key: "unknowns", title: "Open Questions", color: "amber", col: 1, row: 1, cards: [card("pc-unknown", "question", "What do we still not know?", "Anything that could change the answer.")] },
    ],
    edges: [],
  },
  {
    id: "impact-effort",
    title: "Impact vs. Effort Grid",
    category: "decide",
    icon: "quadrant",
    accent: "hypothesis",
    description: "Sort ideas into quick wins, big bets, fill-ins and things to park",
    zones: [
      { key: "quick", title: "Quick Wins", color: "indigo", col: 0, row: 0, cards: [card("ie-quick", "hypothesis", "High impact, low effort", "Do these first.")] },
      { key: "big", title: "Big Bets", color: "indigo", col: 1, row: 0, cards: [card("ie-big", "hypothesis", "High impact, high effort", "Worth planning properly.")] },
      { key: "fill", title: "Fill-Ins", color: "slate", col: 0, row: 1, cards: [card("ie-fill", "note", "Low impact, low effort", "Nice to have when there is slack.")] },
      { key: "park", title: "Avoid / Park", color: "amber", col: 1, row: 1, cards: [card("ie-park", "question", "Low impact, high effort", "Why are we still considering these?")] },
    ],
    edges: [],
  },
  {
    id: "opportunity-solution-tree",
    title: "Opportunity Solution Tree",
    category: "plan",
    icon: "tree",
    accent: "insight",
    description: "Connect one desired outcome to user opportunities and experiments",
    zones: [
      { key: "outcome", title: "Desired Outcome", color: "teal", col: 0, row: 0, cards: [card("os-outcome", "insight", "The outcome we want", "One measurable change we are aiming for.")] },
      { key: "opps", title: "User Opportunities", color: "amber", col: 1, row: 0, cards: [card("os-opp-1", "question", "What does the user struggle with?", "A need, pain point or desire."), card("os-opp-2", "question", "What else gets in their way?", "A second opportunity worth exploring.")] },
      { key: "experiments", title: "Experiments", color: "indigo", col: 2, row: 0, cards: [card("os-exp-1", "hypothesis", "If we try…", "A small test for the first opportunity."), card("os-exp-2", "hypothesis", "If we try…", "A small test for the second opportunity.")] },
    ],
    edges: [["os-outcome", "os-opp-1", "needs"], ["os-outcome", "os-opp-2", "needs"], ["os-opp-1", "os-exp-1", "tested by"], ["os-opp-2", "os-exp-2", "tested by"]],
  },
  {
    id: "gap-analysis",
    title: "Gap Analysis (Current → Target)",
    category: "plan",
    icon: "arrows",
    accent: "note",
    description: "Describe where you are, where you want to be, and what stands between",
    zones: [
      { key: "current", title: "Current State", color: "slate", col: 0, row: 0, cards: [card("ga-current", "note", "Where we are today", "Facts only: how things work right now.")] },
      { key: "gaps", title: "Gaps & Blockers", color: "amber", col: 1, row: 0, cards: [card("ga-gap-1", "question", "What is missing?", "A capability, skill or decision we lack."), card("ga-gap-2", "question", "What is in the way?", "A constraint or dependency.")] },
      { key: "target", title: "Target State", color: "indigo", col: 2, row: 0, cards: [card("ga-target", "hypothesis", "Where we want to be", "Describe it so we would recognise it on arrival.")] },
    ],
    edges: [["ga-current", "ga-gap-1", "blocked by"], ["ga-gap-1", "ga-target", "closes to"], ["ga-gap-2", "ga-target", "closes to"]],
  },
  {
    id: "swot",
    title: "SWOT Snapshot",
    category: "decide",
    icon: "compass",
    accent: "insight",
    description: "Strengths, weaknesses, opportunities and threats on one board",
    zones: [
      { key: "s", title: "Strengths", color: "teal", col: 0, row: 0, cards: [card("sw-s", "insight", "What we do well", "Internal advantages others lack.")] },
      { key: "w", title: "Weaknesses", color: "slate", col: 1, row: 0, cards: [card("sw-w", "note", "Where we fall short", "Internal gaps we should be honest about.")] },
      { key: "o", title: "Opportunities", color: "indigo", col: 0, row: 1, cards: [card("sw-o", "hypothesis", "What could we take advantage of?", "External trends or openings.")] },
      { key: "t", title: "Threats", color: "amber", col: 1, row: 1, cards: [card("sw-t", "question", "What could hurt us?", "External risks we cannot control.")] },
    ],
    edges: [],
  },
  {
    // Not a zones-and-cards framework: it spawns a mind map (root + three branches) instead. `kind` tells the
    // insert code, the layout and the gallery thumbnail to take the mind-map path; `zones` stays empty so generic code is safe.
    id: "mind-map",
    kind: "mindmap",
    title: "Mind Map",
    category: "plan",
    quickPick: 5,
    icon: "mindmap",
    accent: "insight",
    description: "Central topic radiating into color-coded branches & sub-ideas",
    zones: [],
    edges: [],
  },
]);

export const frameworkById = (id) => FRAMEWORKS.find((fw) => fw.id === id) || null;

export const categoryLabel = (id) => FRAMEWORK_CATEGORIES.find((c) => c.id === id)?.label || "";

/** The four rows shown in the Frameworks popover before the user searches or opens the gallery. */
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
 * cards: [{ key, zoneKey, type, title, body, x, y }], edges }`. Zones in the same grid column share a width and zones in
 * the same row share a height, so quadrants line up.
 */
export function layoutFramework(framework) {
  if (framework.kind === "mindmap") {
    const { width, height } = starterMapFrame();
    return { width, height, zones: [], cards: [], edges: [] };
  }
  const sizes = framework.zones.map((zone) => {
    const perRow = zone.cols || 1;
    const rows = Math.ceil(zone.cards.length / perRow);
    return {
      zone,
      width: ZONE_PAD * 2 + perRow * DEFAULT_CARD_WIDTH + (perRow - 1) * CARD_STACK_GAP,
      height: ZONE_HEADER + rows * DEFAULT_CARD_HEIGHT + (rows - 1) * CARD_STACK_GAP + ZONE_PAD,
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
        x: x + ZONE_PAD + (index % perRow) * (DEFAULT_CARD_WIDTH + CARD_STACK_GAP),
        y: y + ZONE_HEADER + Math.floor(index / perRow) * (DEFAULT_CARD_HEIGHT + CARD_STACK_GAP),
      });
    });
  });
  const width = colX[colX.length - 1] + colWidths[colWidths.length - 1];
  const height = rowY[rowY.length - 1] + rowHeights[rowHeights.length - 1];
  return { width, height, zones, cards, edges: framework.edges || [] };
}
