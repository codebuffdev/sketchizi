import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useExclusiveTabPanel } from "./tabPanelExclusive.js";
import { createPortal } from "react-dom";
import { getLocalDateString, isValidCanvasStartDate } from "../../features/canvas/canvasStartDate.js";
import usePresence from "../../features/hud/usePresence.js";
import VersionControlSection from "./VersionHistoryPanel.jsx";
import { versionSnapshotStore } from "../../features/canvas/versionSnapshots.js";
import {
  buildTimeline, chapterActivityStore, formatClock, formatDuration, formatElementDelta, formatPillLabel, formatPillShortLabel,
  formatPillTooltip, formatTimestamp, isUnedited, legacyCreatedAt,
} from "../../features/canvas/chapterActivity.js";
import "./CanvasStartDate.css";

const VIEW_SLICE_MS = 2 * 60 * 1000;
const toLocalDate = (value) => {
  if (!isValidCanvasStartDate(value)) return new Date();
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12);
};
const toDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const monthLabel = (date) => date.toLocaleDateString("en-US", { month: "long", year: "numeric" });

const TAB_POPOVER_WIDTH = 310;
const TOOLTIP_DELAY_MS = 150;

// variant="tab": compact badge that lives inside the active canvas tab. Its history
// popover is portalled to the app root and anchored 8px below the tab bar.
export default function CanvasStartDate({ canvasId, chapterKey, title = "", value, originalValue, onChange, disabled = false, variant = "pill", api = null }) {
  const inTab = variant === "tab";
  const activityKey = chapterKey || canvasId;
  useSyncExternalStore(chapterActivityStore.subscribe, chapterActivityStore.getVersion);
  const record = chapterActivityStore.get(activityKey);
  const [clock, setClock] = useState(() => Date.now());
  const dateValue = isValidCanvasStartDate(value) ? value : getLocalDateString();
  const selectedDate = toLocalDate(dateValue);
  const [open, setOpen] = useState(false);
  // Accordion defaults on every open: history expanded, start-date calendar collapsed.
  const [activityOpen, setActivityOpen] = useState(true);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const uid = useId();
  const [visibleMonth, setVisibleMonth] = useState(() => new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  const rootRef = useRef(null);
  const popoverRef = useRef(null);
  const buttonRef = useRef(null);
  const tooltipTimerRef = useRef(null);
  const [versionsOpen, setVersionsOpen] = useState(false); // Version Control starts collapsed
  const [tooltipPos, setTooltipPos] = useState(null);
  const [tabPopoverPos, setTabPopoverPos] = useState(null);
  useSyncExternalStore(versionSnapshotStore.subscribe, versionSnapshotStore.getVersion);
  const popoverPresence = usePresence(open, 130);
  useExclusiveTabPanel("activity-history", open, () => setOpen(false)); // never open together with the canvas options panel

  useEffect(() => {
    setVisibleMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  }, [dateValue]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target) && !popoverRef.current?.contains(event.target)) setOpen(false);
    };
    const closeEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      setOpen(false);
      if (inTab) buttonRef.current?.focus?.(); // hand focus back to the icon
    };
    document.addEventListener("pointerdown", closeOutside, true);
    window.addEventListener("keydown", closeEscape, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("keydown", closeEscape, true);
    };
  }, [open, inTab]);

  // Tab variant: anchor directly beneath the History icon (left edge aligned, clamped to the viewport).
  useLayoutEffect(() => {
    if (!inTab || !open) return undefined;
    const place = () => {
      const anchor = buttonRef.current || rootRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(TAB_POPOVER_WIDTH, window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      setTabPopoverPos({ top: Math.round(rect.bottom + 6), left: Math.round(left) });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [inTab, open]);

  // Hover tooltip: 150ms enter delay so sweeping the pointer across the tab bar never flickers it.
  const hideTooltip = () => {
    if (tooltipTimerRef.current !== null) { window.clearTimeout(tooltipTimerRef.current); tooltipTimerRef.current = null; }
    setTooltipPos(null);
  };
  const showTooltipSoon = () => {
    if (open || tooltipTimerRef.current !== null) return;
    tooltipTimerRef.current = window.setTimeout(() => {
      tooltipTimerRef.current = null;
      const rect = buttonRef.current?.getBoundingClientRect();
      if (rect) setTooltipPos({ top: Math.round(rect.bottom + 6), center: Math.round(rect.left + rect.width / 2) });
    }, TOOLTIP_DELAY_MS);
  };
  useEffect(() => () => { if (tooltipTimerRef.current !== null) window.clearTimeout(tooltipTimerRef.current); }, []);
  useEffect(() => { if (open) hideTooltip(); }, [open]);

  // Opening the history is what "views" it: clear the dot. The first sight of a canvas starts from its last edit.
  useEffect(() => {
    if (!inTab || !activityKey) return;
    if (versionSnapshotStore.viewedAt(activityKey) == null) {
      const edited = new Date(record.updatedAt).getTime();
      versionSnapshotStore.markViewed(activityKey, Number.isFinite(edited) ? edited : Date.now());
    }
  }, [inTab, activityKey, record.updatedAt]);
  useEffect(() => { if (inTab && open) versionSnapshotStore.markViewed(activityKey); }, [inTab, open, activityKey]);

  // Legacy local chapters only know a start date; use it as an approximate creation time (set once).
  useEffect(() => {
    if (!activityKey) return;
    const fallback = (originalValue && originalValue !== getLocalDateString() ? legacyCreatedAt(originalValue) : null) || new Date().toISOString();
    chapterActivityStore.ensureCreated(activityKey, fallback);
  }, [activityKey, originalValue]);

  // Keep relative labels ("3m ago") fresh.
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  // Opening or refreshing never logs anything. Only an interactive session that stays open past 2 minutes is
  // recorded (and extended), and it never moves "Last edited".
  useEffect(() => {
    if (disabled || !activityKey) return undefined;
    let interacted = false;
    const mark = () => { interacted = true; };
    const events = ["pointerdown", "keydown", "wheel"];
    events.forEach((name) => window.addEventListener(name, mark, { passive: true, capture: true }));
    const timer = window.setInterval(() => {
      if (interacted && document.visibilityState === "visible") chapterActivityStore.recordViewing(activityKey);
      interacted = false;
    }, VIEW_SLICE_MS);
    return () => {
      events.forEach((name) => window.removeEventListener(name, mark, { capture: true }));
      window.clearInterval(timer);
    };
  }, [activityKey, disabled]);

  const timeline = useMemo(
    () => buildTimeline(record, { title, now: clock }),
    [record, title, clock],
  );

  const calendarDays = useMemo(() => {
    const first = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index, 12);
      return { key: toDateKey(date), day: date.getDate(), inMonth: date.getMonth() === visibleMonth.getMonth() };
    });
  }, [visibleMonth]);

  const label = selectedDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const pillLabel = formatPillLabel(record.createdAt, record.updatedAt, clock, record.history);
  const pillShortLabel = formatPillShortLabel(record.createdAt, record.updatedAt, clock, record.history);
  const pillTitle = formatPillTooltip(record.createdAt, record.updatedAt, record.history);
  const edited = !isUnedited(record.createdAt, record.updatedAt, record.history);
  const hasUnviewed = inTab && versionSnapshotStore.hasUnviewed(activityKey, record.updatedAt);
  // Stay open after a pick so the filtered history is visible straight away.
  const selectDate = (next) => {
    if (disabled) return;
    onChange?.(next);
    setVisibleMonth(toLocalDate(next));
  };
  const togglePopover = () => {
    if (!open) {
      setActivityOpen(true);
      setCalendarOpen(false);
    }
    if (!open) setVersionsOpen(false); // Version Control always reopens collapsed
    setOpen((current) => !current);
  };
  const shiftMonth = (amount) => setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));

  const toggleFromTab = (event) => {
    // Opening history must not re-select the tab or start an inline rename.
    event.stopPropagation();
    togglePopover();
  };
  const popover = popoverPresence.mounted && (
        <section ref={popoverRef} className={`canvas-start-date-popover${inTab ? " canvas-start-date-popover--tab" : ""}${popoverPresence.closing ? " is-closing" : ""}`} style={inTab ? (tabPopoverPos || { visibility: "hidden", top: 0, left: 0 }) : undefined} role="dialog" aria-label="Canvas activity history">
          <div className="sd-section">
            <button type="button" className="sd-toggle" id={`${uid}-activity-toggle`} aria-expanded={activityOpen} aria-controls={`${uid}-activity`} onClick={() => setActivityOpen((current) => !current)}>
              <svg className="sd-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
              <span className="sd-title">Canvas activity history</span>
            </button>
            <div className={`sd-collapse${activityOpen ? " is-open" : ""}`} id={`${uid}-activity`} role="region" aria-labelledby={`${uid}-activity-toggle`}>
              <div className="sd-collapse-inner">
                <dl className="canvas-activity-meta">
                  <div><dt>Created</dt><dd>{record.createdAt ? formatTimestamp(record.createdAt) : "Unknown"}</dd></div>
                  <div><dt>Last edited</dt><dd>{edited ? formatTimestamp(record.updatedAt) : "Not edited yet"}</dd></div>
                </dl>
                <div className="canvas-activity-list" tabIndex={0} aria-label="Chapter activity timeline">
                  {timeline.length === 0 && <p className="canvas-activity-empty">No activity recorded yet.</p>}
                  {timeline.map((group) => (
                    <section className="canvas-activity-group" key={group.dateKey}>
                      <h3 className="canvas-activity-date">{group.label}</h3>
                      {group.entries.map((entry) => (
                        <div className="canvas-activity-entry" key={entry.id}>
                          <span className="canvas-activity-dot" />
                          <div>
                            {entry.id === "created"
                              ? <><strong>{formatClock(entry.startedAt)}</strong><span>{entry.summary}</span></>
                              : <>
                                <strong>{formatClock(entry.startedAt)} — {formatClock(entry.endedAt)} · {formatDuration(entry.durationMinutes)}</strong>
                                <span>{entry.summary}</span>
                                {entry.elementDelta !== 0 && <em className={`canvas-activity-delta${entry.elementDelta > 0 ? " is-add" : " is-remove"}`}>{formatElementDelta(entry.elementDelta)}</em>}
                              </>}
                          </div>
                        </div>
                      ))}
                    </section>
                  ))}
                </div>
              </div>
            </div>
          </div>
          {inTab && <VersionControlSection uid={uid} open={versionsOpen} onToggle={() => setVersionsOpen((current) => !current)} activityKey={activityKey} api={api} disabled={disabled} now={clock} editedAt={edited ? record.updatedAt : null} />}
          <div className="sd-section sd-section--date">
            <div className="sd-head-row">
              <button type="button" className="sd-toggle" id={`${uid}-date-toggle`} aria-expanded={calendarOpen} aria-controls={`${uid}-date`} onClick={() => setCalendarOpen((current) => !current)}>
                <svg className="sd-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
                <span className="sd-title">Document Start Date</span>
              </button>
              <span className="canvas-start-date-badge">{label}</span>
              <button type="button" className="canvas-start-date-reset" disabled={disabled || !originalValue || originalValue === dateValue} onClick={() => selectDate(originalValue)} title="Restore this board's original creation date">Reset</button>
            </div>
            <div className={`sd-collapse${calendarOpen ? " is-open" : ""}`} id={`${uid}-date`} role="region" aria-labelledby={`${uid}-date-toggle`}>
              <div className="sd-collapse-inner">
                <input
                  type="date"
                  className="sd-date-input"
                  aria-label="Document start date"
                  value={dateValue}
                  disabled={disabled}
                  onChange={(event) => { if (isValidCanvasStartDate(event.target.value)) selectDate(event.target.value); }}
                />
                <header className="canvas-start-date-calendar-header">
                  <strong>{monthLabel(visibleMonth)}</strong>
                  <div>
                    <button type="button" aria-label="Previous month" onClick={() => shiftMonth(-1)}><svg viewBox="0 0 16 16"><path d="m10 3-5 5 5 5" /></svg></button>
                    <button type="button" aria-label="Next month" onClick={() => shiftMonth(1)}><svg viewBox="0 0 16 16"><path d="m6 3 5 5-5 5" /></svg></button>
                  </div>
                </header>
                <div className="canvas-start-date-weekdays" aria-hidden="true">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span key={day}>{day}</span>)}
                </div>
                <div className="canvas-start-date-calendar-grid">
                  {calendarDays.map((day) => (
                    <button
                      type="button"
                      key={day.key}
                      className={`canvas-start-date-day${day.inMonth ? "" : " is-outside"}${day.key === dateValue ? " is-selected" : ""}`}
                      aria-label={new Date(`${day.key}T12:00:00`).toLocaleDateString("en-US", { dateStyle: "full" })}
                      aria-pressed={day.key === dateValue}
                      disabled={disabled}
                      onClick={() => selectDate(day.key)}
                    >{day.day}</button>
                  ))}
                </div>
              </div>
            </div>
          </div>
      </section>
  );
  const appRoot = inTab && typeof document !== "undefined" ? (rootRef.current?.closest(".app") || document.body) : null;

  return (
    <div className={`canvas-start-date-wrap${inTab ? " canvas-start-date-wrap--tab" : ""}`} ref={rootRef}>
      {inTab ? (
        <button
          ref={buttonRef}
          type="button"
          className="canvas-version-btn"
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={`Version History. ${pillLabel}${hasUnviewed ? ". New changes since you last looked" : ""}`}
          aria-describedby={tooltipPos ? `${uid}-vh-tip` : undefined}
          draggable={false}
          onClick={toggleFromTab}
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onDragStart={(event) => { event.preventDefault(); event.stopPropagation(); }}
          onPointerEnter={showTooltipSoon}
          onPointerLeave={hideTooltip}
          onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) showTooltipSoon(); }}
          onBlur={hideTooltip}
        >
          <svg className="canvas-version-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7" />
            <path d="M3 4.5v4.8h4.8" />
            <path d="M12 7.5V12l3 1.8" />
          </svg>
          <span className={`canvas-version-dot${hasUnviewed && !open ? " is-active" : ""}`} aria-hidden="true" />
        </button>
      ) : (
      <button type="button" className="canvas-start-date" aria-expanded={open} aria-haspopup="dialog" onClick={togglePopover} title={`${pillLabel} · ${pillTitle}`} aria-label={`${pillLabel}. ${pillTitle}`}>
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2.25" y="3.5" width="11.5" height="10" rx="1.7" />
          <path d="M5 2v3M11 2v3M2.5 6.5h11" />
        </svg>
        <span className="canvas-start-date-full">{pillLabel}</span>
        <span className="canvas-start-date-short" aria-hidden="true">{pillShortLabel}</span>
      </button>
      )}
      {inTab && tooltipPos && !open && (appRoot ? createPortal(<div id={`${uid}-vh-tip`} role="tooltip" className="canvas-version-tooltip" style={{ top: tooltipPos.top, left: tooltipPos.center }}>{pillLabel} · Version History</div>, appRoot) : null)}
      {popover && (appRoot ? createPortal(popover, appRoot) : popover)}
    </div>
  );
}
