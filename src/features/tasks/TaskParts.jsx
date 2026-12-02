import React from "react";
import { Check, Infinity as InfinityIcon, Lock } from "./icons.jsx";
import { PRIORITIES, formatDue } from "./taskModel.js";

export function PriorityBadge({ priority }) {
  return <span className={`tm-pri tm-pri-${priority}`} title={`${PRIORITIES[priority].label} ${PRIORITIES[priority].name}`}>{PRIORITIES[priority].label}</span>;
}

export function BlockedPill({ blockers = [] }) {
  const names = blockers.map((t) => t.title).join(", ");
  return <span className="tm-blocked" title={names ? `Waiting on: ${names}` : "Blocked"}><Lock size={10} strokeWidth={2.4} />Blocked</span>;
}

export function CanvasPill({ link, onOpen }) {
  if (!link) return null;
  return (
    <button type="button" className="tm-canvas-pill" title={`Preview canvas node: ${link.node}`}
      onClick={(e) => { e.stopPropagation(); onOpen(link); }} onPointerDown={(e) => e.stopPropagation()}>
      <InfinityIcon size={11} strokeWidth={2.2} /><span>{link.node}</span>
    </button>
  );
}

export function DueLabel({ dueDate }) {
  if (!dueDate) return null;
  return <span className={`tm-due${dueDate === "Today" ? " is-today" : ""}`}>{formatDue(dueDate)}</span>;
}

export function CheckCircle({ done, onToggle, label }) {
  return (
    <button type="button" className={`tm-check${done ? " is-done" : ""}`} role="checkbox" aria-checked={done} aria-label={label}
      onClick={(e) => { e.stopPropagation(); onToggle(); }} onPointerDown={(e) => e.stopPropagation()}>
      {done && <Check size={11} strokeWidth={3.2} />}
    </button>
  );
}
