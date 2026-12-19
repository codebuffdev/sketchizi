/**
 * Brain dump: a floating, docked capture panel for the Sketchizi thinking board.
 *
 * The component is presentational and store-agnostic. It owns only transient UI state (composer text, armed type,
 * drag ghost, local filter). Queue items, board cards and every mutation come in through props, so it can sit on top
 * of the existing `board.scratchpad` model, or any other store, through a thin adapter.
 *
 * Canvas contract
 *  - HTML5 drag (mouse): the card carries `BRAIN_DUMP_MIME` = item id. The canvas `onDragOver`/`onDrop` reads it and
 *    converts the cursor to canvas coordinates. (This is the same payload the board's `stageDrop` already reads.)
 *  - Pointer drag (touch / pen): HTML5 drag-and-drop is unreliable there, so the grip handle runs a pointer-driven drag
 *    with a floating ghost. On release outside the panel it calls `onPlace(id, type, { clientX, clientY })`; the
 *    parent converts the screen point to canvas coordinates itself.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ClipboardEvent, KeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import "./BrainDumpPanel.css";

// ---------------------------------------------------------------------------------------------------------------
// Types

export type ThoughtType = "note" | "question" | "insight" | "hypothesis";

/** A thought waiting in the queue. `type: null` means "not chosen": it resolves to question if it ends in "?", else note. */
export interface BrainDumpItem {
  id: string;
  text: string;
  type: ThoughtType | null;
  tags: string[];
  createdAt: string;
}

/** What the composer hands to the parent before an id exists. */
export interface ThoughtDraft {
  text: string;
  type: ThoughtType | null;
  tags: string[];
}

/** The slice of a canvas card the panel needs. `resolved` marks a question that already has an answer. */
export interface BoardCard {
  id: string;
  type: ThoughtType;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  resolved?: boolean;
}

export interface ScreenPoint {
  clientX: number;
  clientY: number;
}

export interface BrainDumpPanelProps {
  items: BrainDumpItem[];
  boardCards: BoardCard[];
  /** Enter: queue the drafts. */
  onAdd: (drafts: ThoughtDraft[]) => void;
  /** Ctrl/Cmd + Enter: queue the drafts and place them on the canvas straight away. */
  onAddAndPlace: (drafts: ThoughtDraft[]) => void;
  onRemove: (id: string) => void;
  /** Promote a queued thought to a card. `at` is set only for a pointer drag (screen coordinates). */
  onPlace: (id: string, type: ThoughtType, at?: ScreenPoint) => void;
  /** Place every waiting thought in a non-overlapping grid. */
  onPlaceAll: () => void;
  /** Pan / centre the canvas on a card (used by "jump to next open question"). */
  onJumpToCard: (card: BoardCard) => void;
  onClose: () => void;
  /** Optional controlled filter. When omitted the panel keeps its own and just reports changes. */
  filter?: ThoughtType | null;
  onFilterChange?: (type: ThoughtType | null) => void;
  className?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// Constants

export const BRAIN_DUMP_MIME = "application/x-sketchizi-scratch";
export const MAX_THOUGHT_LENGTH = 500;
const MAX_TAGS = 12;

interface ThoughtMeta {
  id: ThoughtType;
  label: string;
  /** Written out rather than derived: "Hypothesis" + "s" is wrong. */
  plural: string;
  color: string;
  hint: string;
}

export const THOUGHT_TYPE_ORDER: readonly ThoughtType[] = ["note", "question", "insight", "hypothesis"];

export const THOUGHT_TYPES: Readonly<Record<ThoughtType, ThoughtMeta>> = {
  note: { id: "note", label: "Note", plural: "Notes", color: "#64748b", hint: "Raw context and observations" },
  question: { id: "question", label: "Question", plural: "Questions", color: "#d97706", hint: "Open unknowns and blockers" },
  insight: { id: "insight", label: "Insight", plural: "Insights", color: "#0d9488", hint: "Validated truths and conclusions" },
  hypothesis: { id: "hypothesis", label: "Hypothesis", plural: "Hypotheses", color: "#6366f1", hint: "Proposed solutions and experiments" },
};

const SLASH_TYPES: Readonly<Record<string, ThoughtType>> = {
  n: "note", note: "note",
  q: "question", question: "question",
  i: "insight", insight: "insight",
  h: "hypothesis", hypothesis: "hypothesis",
};

export const NUDGE_PROMPTS: readonly string[] = [
  "What am I assuming here?",
  "What would prove this wrong?",
  "What is the smallest next step?",
  "Who is affected, and how?",
  "What am I avoiding?",
];

const MOD_LABEL =
  typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘" : "Ctrl";

// ---------------------------------------------------------------------------------------------------------------
// Pure helpers (exported so they can be unit-tested without React)

/**
 * Reads a leading "/q ", "/n ", "/i " or "/h " (or the full word). The command only counts once whitespace follows it,
 * so "/quest", "/home/user" or "/q" mid-typing are left alone. Returns the type it names and the text without the tag.
 */
export function parseSlashCommand(input: string): { type: ThoughtType | null; text: string } {
  const match = /^\s*\/([a-z]+)\s+([\s\S]*)$/i.exec(input);
  const type = match ? SLASH_TYPES[match[1].toLowerCase()] ?? null : null;
  return type && match ? { type, text: match[2] } : { type: null, text: input };
}

/**
 * Pulls "#tags" out of the text. A tag must start the text or follow whitespace, so URL fragments ("page#top") and
 * markdown headings ("# Title") are not tags. If removing them would leave nothing, the text is kept as typed.
 */
export function extractTags(input: string): { text: string; tags: string[] } {
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const match of input.matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)) {
    const tag = match[2].toLowerCase().slice(0, 32);
    if (!seen.has(tag)) { seen.add(tag); tags.push(tag); }
  }
  const text = input
    .replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
  return text ? { text, tags: tags.slice(0, MAX_TAGS) } : { text: input.trim(), tags: [] };
}

const LIST_MARKER = /^\s*(?:[-*•–]|\d+[.)])\s+/;

export interface BuildDraftsOptions {
  /** Type used when a thought has no slash command. null leaves it to the automatic suggestion. */
  fallbackType?: ThoughtType | null;
  /** true: one thought per non-empty line (paste). false: the whole text is one thought (typed, Shift+Enter lines kept). */
  splitLines?: boolean;
  /** Drop "- ", "* ", "• " and "1. " list markers from each line. */
  stripListMarkers?: boolean;
}

export function buildDrafts(raw: string, options: BuildDraftsOptions = {}): ThoughtDraft[] {
  const { fallbackType = null, splitLines = false, stripListMarkers = false } = options;
  const chunks = splitLines
    ? raw.split(/\r?\n/).map((line) => (stripListMarkers ? line.replace(LIST_MARKER, "") : line).trim()).filter(Boolean)
    : [raw.split(/\r?\n/).map((line) => line.trim()).join("\n").trim()].filter(Boolean);
  const drafts: ThoughtDraft[] = [];
  for (const chunk of chunks) {
    const slash = parseSlashCommand(chunk);
    const { text, tags } = extractTags(slash.text);
    if (!text) continue;
    drafts.push({ text: text.slice(0, MAX_THOUGHT_LENGTH), type: slash.type ?? fallbackType, tags });
  }
  return drafts;
}

/** The type a queued thought will become when placed. */
export function resolveItemType(item: Pick<BrainDumpItem, "text" | "type">): ThoughtType {
  if (item.type && THOUGHT_TYPES[item.type]) return item.type;
  return item.text.trim().endsWith("?") ? "question" : "note";
}

export function countByType(cards: readonly BoardCard[]): Record<ThoughtType, number> {
  const counts: Record<ThoughtType, number> = { note: 0, question: 0, insight: 0, hypothesis: 0 };
  for (const card of cards) if (card.type in counts) counts[card.type] += 1;
  return counts;
}

/** Open questions in reading order (top to bottom, then left to right). */
export function openQuestionCards(cards: readonly BoardCard[]): BoardCard[] {
  return cards.filter((card) => card.type === "question" && !card.resolved).sort((a, b) => a.y - b.y || a.x - b.x);
}

/** Convenience for adapters: give a draft an id and timestamp. */
export function draftToItem(draft: ThoughtDraft, now: number = Date.now()): BrainDumpItem {
  const uid = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return { id: `s_${uid}`, text: draft.text, type: draft.type, tags: draft.tags, createdAt: new Date(now).toISOString() };
}

// ---------------------------------------------------------------------------------------------------------------
// Icons

const CloseIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M2.5 2.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);
const PlusIcon = () => (
  <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
const GripIcon = () => (
  <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" fill="currentColor">
    {[3, 8, 13].map((y) => (<g key={y}><circle cx="2.5" cy={y} r="1.25" /><circle cx="7.5" cy={y} r="1.25" /></g>))}
  </svg>
);

const Dot = ({ type }: { type: ThoughtType }) => (
  <i className="bd-dot" style={{ background: THOUGHT_TYPES[type].color }} aria-hidden="true" />
);

// ---------------------------------------------------------------------------------------------------------------
// Panel

interface Ghost { id: string; text: string; type: ThoughtType; x: number; y: number }

export function BrainDumpPanel(props: BrainDumpPanelProps) {
  const { items, boardCards, onAdd, onAddAndPlace, onRemove, onPlace, onPlaceAll, onJumpToCard, onClose, onFilterChange, className } = props;

  // ---- composer ----
  const [value, setValue] = useState("");
  const [stickyType, setStickyType] = useState<ThoughtType | null>(null); // armed by clicking a dot; stays until toggled off
  const [slashType, setSlashType] = useState<ThoughtType | null>(null);   // armed by typing "/q "; consumed by the next add
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const explicitType = slashType ?? stickyType;
  const armedType: ThoughtType = explicitType ?? (value.trim().endsWith("?") ? "question" : "note");
  const hasText = value.trim().length > 0;

  // Auto-grow between 3 and ~7 lines (CSS min/max-height set the bounds).
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  const handleChange = (next: string) => {
    // "/q why is this slow?" arms the type as you type and drops the tag from the text.
    if (!next.includes("\n")) {
      const parsed = parseSlashCommand(next);
      if (parsed.type) { setSlashType(parsed.type); setValue(parsed.text); return; }
    }
    setValue(next);
  };

  const commit = (place: boolean) => {
    const drafts = buildDrafts(value, { fallbackType: explicitType });
    if (!drafts.length) return;
    (place ? onAddAndPlace : onAdd)(drafts);
    setValue("");
    setSlashType(null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation(); // board shortcuts (B, L, Delete...) must not fire while typing
    if (event.nativeEvent.isComposing) return; // IME: Enter confirms a candidate
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); commit(true); }
    else if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); commit(false); }
    else if (event.key === "Backspace" && !value && slashType) { event.preventDefault(); setSlashType(null); }
    else if (event.key === "Escape") event.currentTarget.blur();
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = event.clipboardData.getData("text");
    if (pasted.split(/\r?\n/).filter((line) => line.trim()).length < 2) return; // single line: normal paste
    event.preventDefault();
    const drafts = buildDrafts(pasted, { fallbackType: explicitType, splitLines: true, stripListMarkers: true });
    if (!drafts.length) return;
    onAdd(drafts);
    setSlashType(null);
  };

  const toggleArmed = (type: ThoughtType) => {
    setSlashType(null);
    setStickyType((current) => (current === type && !slashType ? null : type));
    textareaRef.current?.focus();
  };

  /** Starter prompts go in at the cursor (or replace an empty composer) so they can be edited before adding. */
  const insertPrompt = (prompt: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.trim() ? `${value.slice(0, start)}${prompt}${value.slice(end)}` : prompt;
    const caret = value.trim() ? start + prompt.length : prompt.length;
    setValue(next);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(caret, caret); });
  };

  // ---- queue drag (pointer fallback; HTML5 drag lives on the card) ----
  const panelRef = useRef<HTMLElement>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const pointerDragging = useRef(false);
  const cleanupDrag = useRef<(() => void) | null>(null);
  const onPlaceRef = useRef(onPlace);
  onPlaceRef.current = onPlace;
  useEffect(() => () => cleanupDrag.current?.(), []);

  const startPointerDrag = (event: ReactPointerEvent<HTMLElement>, item: BrainDumpItem) => {
    if (event.pointerType === "mouse" || event.button !== 0) return; // mouse uses native drag-and-drop
    event.preventDefault();
    const type = resolveItemType(item);
    pointerDragging.current = true;
    setDraggingId(item.id);
    setGhost({ id: item.id, text: item.text, type, x: event.clientX, y: event.clientY });
    const move = (ev: PointerEvent) => setGhost((g) => (g ? { ...g, x: ev.clientX, y: ev.clientY } : g));
    const finish = (ev: PointerEvent, drop: boolean) => {
      cleanupDrag.current?.();
      if (!drop) return;
      const rect = panelRef.current?.getBoundingClientRect();
      const inside = !!rect && ev.clientX >= rect.left && ev.clientX <= rect.right && ev.clientY >= rect.top && ev.clientY <= rect.bottom;
      if (!inside) onPlaceRef.current(item.id, type, { clientX: ev.clientX, clientY: ev.clientY });
    };
    const up = (ev: PointerEvent) => finish(ev, true);
    const cancel = (ev: PointerEvent) => finish(ev, false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    cleanupDrag.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      pointerDragging.current = false;
      cleanupDrag.current = null;
      setGhost(null);
      setDraggingId(null);
    };
  };

  // ---- board summary ----
  const counts = useMemo(() => countByType(boardCards), [boardCards]);
  const openQuestions = useMemo(() => openQuestionCards(boardCards), [boardCards]);
  const lastJumpedId = useRef<string | null>(null);
  const [localFilter, setLocalFilter] = useState<ThoughtType | null>(null);
  const filter = props.filter !== undefined ? props.filter : localFilter;

  const toggleFilter = (type: ThoughtType) => {
    const next = filter === type ? null : type;
    setLocalFilter(next);
    onFilterChange?.(next);
  };

  const jumpToNextQuestion = () => {
    if (!openQuestions.length) return;
    const index = openQuestions.findIndex((card) => card.id === lastJumpedId.current);
    const next = openQuestions[(index + 1) % openQuestions.length];
    lastJumpedId.current = next.id;
    onJumpToCard(next);
  };

  const waiting = items.length;
  const queue = useMemo(() => [...items].reverse(), [items]); // newest first, right under the composer

  return (
    <aside ref={panelRef} className={`bd-panel${className ? ` ${className}` : ""}`} role="complementary" aria-label="Brain dump" data-brain-dump-panel>
      {/* ---- header ---- */}
      <header className="bd-head">
        <h2 className="bd-title">Brain dump</h2>
        <span className={`bd-badge${waiting > 0 ? " is-active" : ""}`} aria-live="polite">{waiting} waiting</span>
        <span className="bd-head-spacer" />
        <kbd className="bd-keycap" title="Toggle the brain dump">B</kbd>
        <button type="button" className="bd-icon-btn" aria-label="Close brain dump" title="Close" onClick={onClose}><CloseIcon /></button>
      </header>

      {/* ---- composer ---- */}
      <div className="bd-composer-wrap">
        <div className="bd-composer">
          <textarea
            ref={textareaRef}
            className="bd-textarea"
            rows={3}
            value={value}
            placeholder="Dump your thoughts... (Enter to add, / to tag)"
            aria-label="Capture a thought"
            onChange={(event) => handleChange(event.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
          />
          <div className="bd-composer-foot">
            <div className="bd-type-dots" role="group" aria-label="Type for the next thought">
              {THOUGHT_TYPE_ORDER.map((type) => {
                const meta = THOUGHT_TYPES[type];
                const on = armedType === type;
                return (
                  <button
                    key={type} type="button" className={`bd-type-dot${on ? " is-armed" : ""}`} aria-pressed={on}
                    aria-label={meta.label} title={`${meta.label}: ${meta.hint} (/${type[0]})`}
                    style={{ ["--bd-type" as string]: meta.color }} onClick={() => toggleArmed(type)}
                  >
                    <i aria-hidden="true" />
                  </button>
                );
              })}
              <span className="bd-armed-label" aria-hidden="true">{THOUGHT_TYPES[armedType].label}</span>
            </div>
            <button type="button" className="bd-add-btn" disabled={!hasText} onClick={() => commit(false)} title={`Add to queue · ${MOD_LABEL}+Enter adds and places`}>
              <PlusIcon />Add
            </button>
          </div>
        </div>
      </div>

      {/* ---- body ---- */}
      <div className="bd-body">
        {waiting === 0 ? (
          <>
            <section className="bd-helper" aria-label="How capture works">
              <strong>Get it out of your head</strong>
              <ul>
                <li><kbd>Enter</kbd> adds a thought, <kbd>Shift</kbd> + <kbd>Enter</kbd> a line break, <kbd>{MOD_LABEL}</kbd> + <kbd>Enter</kbd> adds and places it</li>
                <li>Start with <b>/q</b>, <b>/n</b>, <b>/i</b> or <b>/h</b> to tag it; paste a list for one thought per line</li>
                <li><b>#tags</b> carry over to the card</li>
              </ul>
            </section>
            <section className="bd-nudge" aria-label="Starter prompts">
              <h3 className="bd-micro">Need a nudge?</h3>
              <div className="bd-chips">
                {NUDGE_PROMPTS.map((prompt) => (
                  <button key={prompt} type="button" className="bd-chip" onClick={() => insertPrompt(prompt)}>{prompt}</button>
                ))}
              </div>
            </section>
          </>
        ) : (
          <>
            <div className="bd-queue-bar">
              <h3 className="bd-micro">Waiting queue</h3>
              <button type="button" className="bd-link-btn" onClick={onPlaceAll}>Place all</button>
            </div>
            <ul className="bd-queue">
              {queue.map((item) => (
                <QueueCard
                  key={item.id}
                  item={item}
                  dragging={draggingId === item.id}
                  onRemove={() => onRemove(item.id)}
                  onPlace={(type) => onPlace(item.id, type)}
                  onNativeDragStart={() => setDraggingId(item.id)}
                  onNativeDragEnd={() => setDraggingId(null)}
                  onPointerDragStart={(event) => startPointerDrag(event, item)}
                  isPointerDragging={() => pointerDragging.current}
                />
              ))}
            </ul>
          </>
        )}
      </div>

      {/* ---- on the board ---- */}
      <footer className="bd-foot" aria-label="Board summary">
        <div className="bd-foot-row">
          <h3 className="bd-micro">On the board</h3>
          <div className="bd-counters">
            {THOUGHT_TYPE_ORDER.map((type) => (
              <span key={type} className="bd-counter" title={`${counts[type]} ${counts[type] === 1 ? THOUGHT_TYPES[type].label : THOUGHT_TYPES[type].plural}`}>
                <Dot type={type} /><b>{counts[type]}</b>
              </span>
            ))}
          </div>
        </div>

        {boardCards.length === 0 ? (
          <p className="bd-board-empty">Nothing on the board yet. Cards you place show up here, and clicking one jumps to it.</p>
        ) : (
          <div className="bd-tiles" role="group" aria-label="Filter board by type">
            {THOUGHT_TYPE_ORDER.map((type) => {
              const meta = THOUGHT_TYPES[type];
              const active = filter === type;
              return (
                <button
                  key={type} type="button" className={`bd-tile${active ? " is-active" : ""}`} aria-pressed={active}
                  disabled={counts[type] === 0 && !active}
                  title={active ? `Showing only ${meta.plural.toLowerCase()}. Click to clear.` : `Highlight ${meta.plural.toLowerCase()} on the board`}
                  style={{ ["--bd-type" as string]: meta.color }} onClick={() => toggleFilter(type)}
                >
                  <i className="bd-dot" aria-hidden="true" />
                  <span className="bd-tile-label">{meta.plural}</span>
                  <b className="bd-tile-count">{counts[type]}</b>
                </button>
              );
            })}
          </div>
        )}

        {openQuestions.length > 0 && (
          <button type="button" className="bd-open-pill" onClick={jumpToNextQuestion}>
            {openQuestions.length} open {openQuestions.length === 1 ? "question" : "questions"} · jump to next →
          </button>
        )}
      </footer>

      {ghost && createPortal(
        <div className={`bd-ghost${document.querySelector(".tb-root.is-dark") ? " is-dark" : ""}`} style={{ transform: `translate(${ghost.x + 12}px, ${ghost.y + 12}px)`, ["--bd-accent" as string]: THOUGHT_TYPES[ghost.type].color }}>
          {ghost.text}
        </div>,
        document.body,
      )}
    </aside>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Queue card

interface QueueCardProps {
  item: BrainDumpItem;
  dragging: boolean;
  onRemove: () => void;
  onPlace: (type: ThoughtType) => void;
  onNativeDragStart: () => void;
  onNativeDragEnd: () => void;
  onPointerDragStart: (event: ReactPointerEvent<HTMLElement>) => void;
  isPointerDragging: () => boolean;
}

function QueueCard({ item, dragging, onRemove, onPlace, onNativeDragStart, onNativeDragEnd, onPointerDragStart, isPointerDragging }: QueueCardProps) {
  const resolved = resolveItemType(item);
  const [hovered, setHovered] = useState<ThoughtType | null>(null);
  const accent = THOUGHT_TYPES[hovered ?? resolved].color;

  return (
    <li
      className={`bd-card${dragging ? " is-dragging" : ""}`}
      style={{ ["--bd-accent" as string]: accent }}
      draggable
      onDragStart={(event) => {
        if (isPointerDragging()) { event.preventDefault(); return; } // a touch long-press must not start a second drag
        event.dataTransfer.setData(BRAIN_DUMP_MIME, item.id);
        event.dataTransfer.setData("text/plain", item.text);
        event.dataTransfer.effectAllowed = "move";
        onNativeDragStart();
      }}
      onDragEnd={onNativeDragEnd}
    >
      <div className="bd-card-top">
        <span className="bd-grip" aria-hidden="true" title="Drag onto the canvas" onPointerDown={onPointerDragStart}><GripIcon /></span>
        <div className="bd-card-main">
          <p className="bd-card-text">{item.text}</p>
          {item.tags.length > 0 && (
            <ul className="bd-tags" aria-label="Tags">
              {item.tags.map((tag) => <li key={tag}>#{tag}</li>)}
            </ul>
          )}
        </div>
        <button type="button" className="bd-remove" aria-label={`Remove thought: ${item.text.slice(0, 40)}`} title="Remove" onClick={onRemove}><CloseIcon /></button>
      </div>
      <div className="bd-card-strip" role="group" aria-label="Place on the board as" onPointerLeave={() => setHovered(null)}>
        {THOUGHT_TYPE_ORDER.map((type) => {
          const meta = THOUGHT_TYPES[type];
          return (
            <button
              key={type} type="button" className={`bd-place${type === resolved ? " is-suggested" : ""}`}
              style={{ ["--bd-type" as string]: meta.color }}
              title={`Place as ${meta.label}: ${meta.hint}`} aria-label={`Place as ${meta.label}`}
              onPointerEnter={() => setHovered(type)} onFocus={() => setHovered(type)} onBlur={() => setHovered(null)}
              onClick={() => onPlace(type)}
            >
              <i className="bd-dot" aria-hidden="true" />{meta.label}
            </button>
          );
        })}
      </div>
    </li>
  );
}

export default BrainDumpPanel;
