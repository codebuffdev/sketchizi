import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { editorBridge, slashStore } from "../../features/canvas/richText/editorStore.js";

const ICONS = { code: "‹›", callout: "▍", checklist: "☑", divider: "—", timestamp: "◷" };
const MENU_HEIGHT_ESTIMATE = 5 * 46 + 52;

/** Compact "/" command popover at the caret. Keyboard handling (↑ ↓ Enter Esc) lives in the editor; this only draws and takes clicks. */
export default function SlashMenu() {
  const state = useSyncExternalStore(slashStore.subscribe, slashStore.get, slashStore.get);
  if (!state.open || !state.rect) return null;
  const { rect } = state;
  const flip = rect.bottom + MENU_HEIGHT_ESTIMATE > window.innerHeight - 12 && rect.top > MENU_HEIGHT_ESTIMATE;
  const style = {
    left: Math.max(8, Math.min(window.innerWidth - 252, rect.left)),
    ...(flip ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
  };
  return createPortal(
    <div className="sk-slash" role="listbox" aria-label="Insert" style={style} onMouseDown={(event) => event.preventDefault()}>
      {state.items.map((item, index) => (
        <button key={item.id} type="button" role="option" aria-selected={index === state.active}
          className={`sk-slash-item${index === state.active ? " is-active" : ""}`}
          onMouseEnter={() => slashStore.set({ active: index })} onClick={() => editorBridge.session?.runSlash(index)}>
          <span className="sk-slash-icon" aria-hidden="true">{ICONS[item.id] || "/"}</span>
          <span><span className="sk-slash-label">{item.label}</span><span className="sk-slash-desc">{item.description}</span></span>
          <span className="sk-slash-hint">{item.hint}</span>
        </button>
      ))}
      <div className="sk-slash-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>↵</kbd> insert</span><span><kbd>esc</kbd> close</span></div>
    </div>,
    document.querySelector(".app") || document.body,
  );
}
