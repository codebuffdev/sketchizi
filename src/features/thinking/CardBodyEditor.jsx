import { useLayoutEffect, useRef } from "react";
import { bodyBlocks, hasChecklist, mergeItem, splitItem, startChecklist, writeItem, writeText } from "./cardBody.js";
import { toggleCheckbox } from "./thinkingModel.js";

/**
 * The text of a card while it is being written: plain text, and items with a box to tick. `line` is where to start
 * (the end when it is not given); `checklist` starts with an item to fill in. The whole visit is one step for Undo.
 */
export default function CardBodyEditor({ card, line, checklist, actions }) {
  const rootRef = useRef(null);
  const focusRef = useRef({ line: line ?? Infinity, caret: Infinity }); // where the caret goes after the next render
  const blocks = bodyBlocks(card.body);
  const fieldsOf = () => [...rootRef.current.querySelectorAll("textarea")];

  const apply = ({ body, focus }) => { focusRef.current = focus; actions.patchCard(card.id, { body }); };

  useLayoutEffect(() => {
    const want = focusRef.current;
    if (!want) return;
    focusRef.current = null;
    const field = fieldsOf().findLast((node) => Number(node.dataset.line) <= want.line) || fieldsOf()[0];
    if (!field) return;
    const lines = field.value.split("\n");
    const at = Math.min(want.line - Number(field.dataset.line), lines.length - 1);
    const caret = lines.slice(0, at).reduce((sum, text) => sum + text.length + 1, 0) + Math.min(want.caret, lines[at].length);
    field.focus({ preventScroll: true });
    field.setSelectionRange(caret, caret);
  });

  // After the effect above, and before the screen is drawn: the first key already lands in the new item.
  useLayoutEffect(() => {
    actions.beginEdit();
    if (checklist) apply(startChecklist(card.body));
    return () => actions.finishBody(card.id);
  }, [actions, card.id]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when writing starts

  /** Up and down go from one field to the next when the caret is on the first or last line. */
  const step = (event) => {
    const field = event.currentTarget;
    if (event.shiftKey || field.selectionStart !== field.selectionEnd) return;
    const up = event.key === "ArrowUp";
    if (up ? field.value.slice(0, field.selectionStart).includes("\n") : field.value.slice(field.selectionEnd).includes("\n")) return;
    const all = fieldsOf();
    const next = all[all.indexOf(field) + (up ? -1 : 1)];
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    const caret = up ? next.value.length : 0;
    next.setSelectionRange(caret, caret);
  };
  const onKey = (event, block) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" || ((event.ctrlKey || event.metaKey) && event.key === "Enter")) { event.preventDefault(); event.stopPropagation(); actions.stopEditing(); return; }
    if (event.key === "ArrowUp" || event.key === "ArrowDown") { step(event); return; }
    if (block.kind !== "check") return;
    const { selectionStart, selectionEnd } = event.currentTarget;
    if (event.key === "Enter") { event.preventDefault(); apply(splitItem(card.body, block.line, selectionStart)); }
    else if (event.key === "Backspace" && selectionStart === 0 && selectionEnd === 0) { event.preventDefault(); apply(mergeItem(card.body, block.line)); }
  };
  /** Focus left for good, not just from one line to the next. */
  const onBlur = () => window.setTimeout(() => {
    if (rootRef.current && !rootRef.current.contains(document.activeElement)) actions.leaveBody(card.id);
  }, 0);

  return (
    <div ref={rootRef} className="tb-body-edit" data-nodrag="" onBlur={onBlur}>
      {blocks.map((block) => (block.kind === "check" ? (
        <div key={`c${block.line}`} className={`tb-check${block.checked ? " is-done" : ""}`}>
          <input type="checkbox" checked={block.checked} aria-label={`Done: ${block.text || "new item"}`} onChange={() => actions.patchCard(card.id, { body: toggleCheckbox(card.body, block.line) })} />
          <div className="tb-grow" data-text={block.text || "List item"}>
            <textarea rows={1} data-line={block.line} value={block.text} placeholder="List item" aria-label="List item"
              onChange={(event) => {
                const { value, selectionStart } = event.target;
                const next = writeItem(card.body, block.line, value, selectionStart);
                if (/^\s|\n/.test(value)) apply(next); else actions.patchCard(card.id, { body: next.body });
              }}
              onKeyDown={(event) => onKey(event, block)} />
          </div>
        </div>
      ) : (
        <div key={`t${block.line}`} className="tb-grow" data-text={block.lines.join("\n") || (blocks.length === 1 ? "Write more" : "")}>
          <textarea rows={1} data-line={block.line} value={block.lines.join("\n")} placeholder={blocks.length === 1 ? "Write more" : ""} aria-label="Card body"
            onChange={(event) => {
              const { value, selectionStart } = event.target;
              const next = writeText(card.body, block.line, block.lines.length, value, selectionStart);
              // Plain typing leaves the caret alone; it only has to be placed when a line became an item.
              if (hasChecklist(next.body.split("\n").slice(block.line, block.line + value.split("\n").length).join("\n"))) apply(next);
              else actions.patchCard(card.id, { body: next.body });
            }}
            onKeyDown={(event) => onKey(event, block)} />
        </div>
      )))}
      <button type="button" className="tb-add-item" onMouseDown={(event) => event.preventDefault()} onClick={() => apply(startChecklist(card.body))}>
        {hasChecklist(card.body) ? "+ Add item" : "+ Checklist"}
      </button>
    </div>
  );
}
