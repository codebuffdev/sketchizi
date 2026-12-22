import { createElement, memo } from "react";
import { UI_ICONS } from "./uiIconPaths.js";

/**
 * A Sketchizi interface icon. Decorative by default (aria-hidden); pass `label` for a standalone meaningful icon.
 *   <SkIcon name="search" size={14} />
 * Unknown names render nothing rather than a broken glyph.
 */
function SkIcon({ name, size = 16, strokeWidth = 1.75, label = "", className = "", style }) {
  const parts = UI_ICONS[name];
  if (!parts) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`sk-ui-icon${className ? ` ${className}` : ""}`}
      style={style}
      focusable="false"
      data-icon={name}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {parts.map(([tag, attrs], index) => createElement(tag, { key: index, ...attrs }))}
    </svg>
  );
}

export default memo(SkIcon);
