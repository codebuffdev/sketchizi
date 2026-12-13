/**
 * Previous / next tab for the ‹ › buttons in the title bar.
 *
 * Walks the full tab order (not only the tabs that are currently visible), so stepping past the last visible
 * tab brings a hidden one into view. It stops at either end instead of wrapping, which keeps the buttons'
 * disabled state meaningful. Returns the neighbouring tab id, or null when there is none.
 */
export function neighborTabId(tabs, activeId, direction) {
  const list = Array.isArray(tabs) ? tabs : [];
  const index = list.findIndex((tab) => tab?.id === activeId);
  if (index === -1) return null;
  const target = list[index + (direction < 0 ? -1 : 1)];
  return target?.id ?? null;
}
