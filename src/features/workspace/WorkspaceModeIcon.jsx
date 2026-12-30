import { iconKind, KIND_ICONS } from "./kindIcons.js";

/** The icon of a kind of canvas, in the color of that kind. */
export default function WorkspaceModeIcon({ mode = "canvas", className = "" }) {
  const kind = iconKind(mode);
  return (
    <svg className={`workspace-mode-icon canvas-tab-icon--${kind} ${className}`.trim()} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={KIND_ICONS[kind]} />
    </svg>
  );
}

export function getWorkspaceTabMode(tab) {
  if (tab?.type === "thinking" || tab?.mode === "thinking") return "thinking";
  if (tab?.type === "markdown" || tab?.mode === "markdown") return "markdown";
  if (tab?.type === "network" || tab?.mode === "network") return "network";
  if (tab?.type === "frames" || tab?.mode === "frames") return "frames";
  if (tab?.type === "system-design" || tab?.snapshot?.systemDesign?.active === true) return "system-design";
  return "canvas";
}
