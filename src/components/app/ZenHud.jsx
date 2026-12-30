import React from "react";
import MapDock from "./MapDock.jsx";

/**
 * Bottom-right dock: the Map pill sits immediately left of the Zen pill
 * (Zen is always present; Map is hidden, and its radar unmounted, in Zen
 * Mode). Also renders the standalone top-right AI capsule that replaces the
 * header's AI pill while Zen Mode hides the header (on a computer a Notebook turns
 * it off: its dock has the button).
 */
export default function ZenHud({ hidden = false, showZenPill = true, showZenAiCapsule = true, showMarkdownZenTools = false, isZenMode, onToggleZen, aiOpen, onToggleAi, mapProps = null }) {
  if (hidden) return null;
  return (
    <>
      <div className="sk-hud-dock">
        {!isZenMode && mapProps && <MapDock {...mapProps} />}
        {/* Markdown tabs portal their outline / minimap toggles in here (see MarkdownTab), so they share the dock's gap and pill size. */}
        {isZenMode && showMarkdownZenTools && <div className="sk-hud-zen-tools" data-md-zen-tools="" />}
        {showZenPill && <button
          type="button"
          className={`sk-zen-pill${isZenMode ? " is-active" : ""}`}
          onClick={onToggleZen}
          aria-pressed={isZenMode}
          aria-label={isZenMode ? "Exit Focus Mode" : "Focus Mode"}
          title={isZenMode ? "Exit Focus Mode" : "Focus Mode"}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M3 7V5a2 2 0 0 1 2-2h2" />
            <path d="M17 3h2a2 2 0 0 1 2 2v2" />
            <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
            <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
          </svg>
        </button>}
      </div>
      {showZenAiCapsule && <button
        type="button"
        className={`sk-zen-ai-capsule${isZenMode ? " is-visible" : ""}${aiOpen ? " is-active" : ""}`}
        onClick={onToggleAi}
        aria-label="AI Ask"
        aria-expanded={aiOpen}
        title="Ask AI"
        tabIndex={isZenMode ? 0 : -1}
        aria-hidden={!isZenMode}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.3l-1.9-5.5-5.6-1.9L10.1 9 12 3.5Z" /></svg>
        <span>AI</span>
      </button>}
    </>
  );
}
