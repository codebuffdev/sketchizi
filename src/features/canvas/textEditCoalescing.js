// While a text box is open in Excalidraw's editor, every keystroke emits an onChange with the whole scene.
// Running the full scene pipeline (relationship sync, snapshots, collaboration broadcast, connector
// reconcile, overlay repaint) on each keystroke blocks the main thread and makes the letters lag, most
// visibly on large diagrams. These helpers let callers run that work once typing pauses, and straight
// away for anything that is not plain typing.

export const TEXT_EDIT_IDLE_MS = 150;
export const TEXT_EDIT_MAX_WAIT_MS = 500;

/**
 * Trailing debounce with a maximum wait. `schedule(...args)` keeps only the latest arguments and runs
 * `run` after `idleMs` without new calls, or after `maxWaitMs` since the first pending call, whichever
 * comes first. `flush()` runs the pending call now; `cancel()` drops it. `maxWaitMs` may be a function
 * so the ceiling can follow live conditions (for example a shorter wait while collaborating).
 */
export function createTrailingCoalescer(run, {
  idleMs = TEXT_EDIT_IDLE_MS,
  maxWaitMs = TEXT_EDIT_MAX_WAIT_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  now = () => Date.now(),
} = {}) {
  let timer = null;
  let firstAt = 0;
  let pending = null;

  const take = () => {
    if (timer !== null) { clearTimer(timer); timer = null; }
    const args = pending;
    pending = null;
    firstAt = 0;
    return args;
  };

  return {
    schedule(...args) {
      pending = args;
      const t = now();
      if (!firstAt) firstAt = t;
      if (timer !== null) clearTimer(timer);
      const maxWait = typeof maxWaitMs === "function" ? maxWaitMs() : maxWaitMs;
      const wait = Math.max(0, Math.min(idleMs, firstAt + maxWait - t));
      timer = setTimer(() => {
        timer = null;
        const due = take();
        if (due) run(...due);
      }, wait);
    },
    flush() {
      const args = take();
      if (!args) return false;
      run(...args);
      return true;
    },
    cancel() { take(); },
    hasPending() { return pending !== null; },
  };
}

/** The slice of Excalidraw's appState that decides whether a change is "just typing". */
export function textEditSignature(appState) {
  if (!appState) return null;
  return {
    editingId: appState.editingTextElement?.id ?? null,
    popup: appState.openPopup ?? null,
    menu: appState.openMenu ?? null,
    dialog: appState.openDialog ?? null,
    fontFamily: appState.currentItemFontFamily ?? null,
    fontSize: appState.currentItemFontSize ?? null,
    textAlign: appState.currentItemTextAlign ?? null,
    tool: appState.activeTool?.type ?? null,
  };
}

/**
 * True when `appState` is a keystroke inside an already-open text editor: the same text element is
 * being edited as in the previous change and no popup, menu, dialog, font or tool setting moved. The
 * first change of an edit session, its last change, and any style or tool change return false so they
 * keep running immediately.
 */
export function isCoalescibleTextEdit(previous, appState) {
  const next = textEditSignature(appState);
  if (!previous || !next || !next.editingId) return false;
  if (previous.editingId !== next.editingId) return false;
  if (next.popup || next.menu || next.dialog) return false;
  return previous.popup === next.popup
    && previous.menu === next.menu
    && previous.dialog === next.dialog
    && previous.fontFamily === next.fontFamily
    && previous.fontSize === next.fontSize
    && previous.textAlign === next.textAlign
    && previous.tool === next.tool;
}
