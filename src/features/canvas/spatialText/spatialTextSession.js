/**
 * Tiny external store that lets a live DOM editor (Markdown / Sticky / Code) tell the floating toolbar what is
 * being edited. There is exactly one editing session at a time, so this is a single slot, not a registry.
 *
 * A session is { id, variant, isNew, data, getClientRect(), format(id), patch(patch), copy?() }.
 *  - format(id): run a Markdown formatting action on the editor's caret/selection
 *  - patch(patch): change style data (font, colour, language...) without ending the editing session
 */
let active = null;
const listeners = new Set();

export const getSpatialSession = () => active;

export function setSpatialSession(session) {
  if (session === active) return;
  active = session;
  listeners.forEach((listener) => listener());
}

/** Clear only if `session` is still the active one (a stale editor must not clear its successor). */
export function clearSpatialSession(session) {
  if (active === session) setSpatialSession(null);
}

export function subscribeSpatialSession(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
