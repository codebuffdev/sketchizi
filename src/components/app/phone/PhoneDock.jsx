import { useEffect, useRef } from "react";
import { TOGGLE_TOOL_MENU_EVENT } from "../useDockLayout.js";
import { ALL_CHILDREN, findChild, findSlot, isPersistentTool } from "../primaryDockModel.js";
import { DockIcon } from "../primaryDockIcons.jsx";
import { fitToContent } from "../../../features/canvas/mapRadar.js";
import { runHistory, useCanvasView } from "../ViewBar.jsx";
import { usePhoneBoard } from "./phoneBoard.js";
import { PhIcon, PhoneCorners, PhoneRow, PhoneSheet, PhoneTiles, PhoneTools, useSheet } from "./phoneParts.jsx";

/** The options of the armed tool open over the row (ToolOptionsDock.jsx). */
export const TOOL_STYLE_EVENT = "sketchizi:phone-tool-style";

const FIRST = [["text", "Text"], ["rectangle", "Box"], ["ellipse", "Oval"], ["diamond", "Decision"], ["arrow", "Arrow"], ["sticky-note", "Sticky"], ["image", "Picture"], ["icons", "Icon"], ["frame", "Frame"]];
const firstIds = new Set(FIRST.map(([id]) => id));
const PENS = ["pen", "mouse-pen", "highlighter"];
const MOVE = ["hand", "lasso", "eraser", "laser", "bucketfill", "draw-to-shape", "comment", ...PENS];
const inMore = new Set([...MOVE, "select"]);
const rest = (...slots) => ALL_CHILDREN.filter((child) => slots.includes(child.slotId) && !firstIds.has(child.id) && !inMore.has(child.id));
const ADD_GROUPS = [["More shapes", rest("shapes")], ["Arrows and lines", rest("connectors", "line")], ["Blocks", rest("blocks")], ["Stamps", rest("review")]];

const NAMES = { "smart-line": "Connector", "markdown-box": "Formatted", "code-block": "Code", templates: "Templates", "stamp-number": "1, 2, 3", "rounded-rectangle": "Rounded", "dashed-arrow": "Dashed", "double-arrow": "Double", "curved-arrow": "Curved", "elbow-arrow": "Elbow", "dashed-line": "Dashes", "dotted-line": "Dots", "speech-bubble": "Speech" };
const TAPS = { text: "Tap where you want to write", eraser: "Rub out what should go", hand: "Drag to move around", laser: "Point with your finger", lasso: "Draw a loop around things", bucketfill: "Tap a shape to fill it", comment: "Tap where the comment goes", frame: "Drag around what belongs together", "draw-to-shape": "Draw a rough shape", highlighter: "Draw over what matters" };
const STYLED = new Set(["shapes", "connectors", "line", "freehand", "text"]);
const hintFor = (child) => TAPS[child.id] || (child.kind === "stamp" || child.slotId === "blocks" ? "Tap where it goes" : child.slotId === "freehand" ? "Draw with your finger" : "Drag on the canvas to draw it");
const tile = (child, label = NAMES[child.id] || child.short || child.label) => ({ id: child.id, label, icon: child.id, name: child.label, child });

/** The drawing tools of a phone: five buttons at the bottom edge; everything else is in the two sheets they open. */
export default function PhoneDock({ apiRef, activeChild, selectedCount, canEdit, onChoose, onOpenIcons, onOpenLayers, penChild, isEmpty }) {
  const [sheet, setSheet, close] = useSheet();
  const view = useCanvasView(apiRef.current);
  const board = usePhoneBoard();
  const armed = activeChild && activeChild.id !== "select" && !selectedCount && isPersistentTool(activeChild) ? activeChild : null;
  const kinds = useRef(null);
  kinds.current = activeChild;
  useEffect(() => {
    const open = () => kinds.current && setSheet("kinds");
    window.addEventListener(TOGGLE_TOOL_MENU_EVENT, open);
    return () => window.removeEventListener(TOGGLE_TOOL_MENU_EVENT, open);
  }, [setSheet]);

  const pick = (child, event) => { close(); onChoose(child, event); };
  const pickTile = (item, event) => { if (item.id === "icons") { close(); onOpenIcons?.(); } else pick(item.child, event); };
  const select = findChild("select");
  const drawing = armed && PENS.includes(armed.id), writing = armed?.id === "text";
  const slot = activeChild && findSlot(activeChild.slotId);
  const row = (id, label, hint) => { const child = findChild(id); return <PhoneRow key={id} art={<DockIcon name={id} size={22} />} label={label} hint={hint} aria-label={child.label} hot={armed?.id === id} onClick={(event) => pick(child, event)} />; };
  const textTool = { id: "text", label: "Text", name: "Text Block", icon: "text", on: Boolean(writing), disabled: !canEdit, run: (event) => onChoose(writing ? select : findChild("text"), event) };
  return <>
    {isEmpty && !armed && !board && <div className="ph ph-empty" aria-hidden="true"><strong>Your canvas is ready</strong><p>Tap Add to place something. Use two fingers to move and zoom.</p></div>}
    {armed && canEdit && (
      <div className="ph ph-hint" role="status">
        <span>{hintFor(armed)}</span>
        {(STYLED.has(armed.slotId) || armed.id === "bucketfill") && armed.id !== "draw-to-shape" && <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => window.dispatchEvent(new CustomEvent(TOOL_STYLE_EVENT))}>Style</button>}
        <button type="button" className="ph-icon" aria-label="Back to Select" onClick={(event) => onChoose(select, event)}><PhIcon name="close" size={18} /></button>
      </div>
    )}
    <PhoneCorners onUndo={view.undo ? () => runHistory("undo") : null} onRedo={view.redo ? () => runHistory("redo") : null} onFit={() => fitToContent(apiRef.current)} canEdit={canEdit} />
    <PhoneTools label="Drawing tools" tools={[
      { id: "select", label: "Select", name: "Select", icon: "select", on: !armed && !sheet, disabled: !canEdit, run: (event) => onChoose(select, event) },
      !board && { id: "draw", label: "Draw", name: penChild.label, icon: "draw", on: Boolean(drawing), disabled: !canEdit, run: (event) => onChoose(drawing ? select : penChild, event) },
      board && textTool,
      { id: "add", label: "Add", name: "Add", icon: "plus", gold: !board?.test?.ready, sheet: true, disabled: !canEdit, run: () => setSheet("add") },
      board ? { id: "test", label: board.test.on ? "Stop" : "Test", name: board.test.on ? "Stop" : "Test traffic", icon: board.test.on ? "stop" : "play", gold: board.test.ready && !board.test.on, on: board.test.on, run: () => board.test.run() } : textTool,
      { id: "more", label: "More", name: "More tools", icon: "dots", sheet: true, on: Boolean(armed && !drawing && !writing && inMore.has(armed.id)), disabled: !canEdit, run: () => setSheet("more") },
    ]} />
    {sheet === "add" && !board && (
      <PhoneSheet title="Add to your drawing" onClose={close}>
        <PhoneTiles label="Most used" items={FIRST.filter(([id]) => id !== "icons" || onOpenIcons).map(([id, label]) => (id === "icons" ? { id, label, icon: id, name: "Icon library" } : tile(findChild(id), label)))} onPick={pickTile} />
        {ADD_GROUPS.map(([label, children]) => <section key={label}><h3>{label}</h3><PhoneTiles label={label} items={children.map((child) => tile(child))} onPick={pickTile} /></section>)}
        <PhoneRow art={<DockIcon name="embed" size={22} />} label="Web page" hint="Shown on the canvas" aria-label="Web embed" onClick={() => { close(); apiRef.current?.setActiveTool?.({ type: "embeddable" }); }} />
      </PhoneSheet>
    )}
    {sheet === "add" && board && (
      <PhoneSheet title="Add a part" onClose={close}>
        <PhoneTiles label="Add a part" items={[...board.parts.slice(0, 8), { id: "more", label: "More", name: "More parts", icon: "dots" }]} onPick={(item) => { if (item.id === "more") { setSheet("parts"); return; } close(); board.onAdd(item.id); }} />
        <h3>Draw on it</h3>
        <PhoneTiles label="Draw on it" items={FIRST.filter(([id]) => id !== "icons").map(([id, label]) => tile(findChild(id), label))} onPick={pickTile} />
      </PhoneSheet>
    )}
    {sheet === "parts" && board && <PhoneSheet title="More parts" onClose={close}><PhoneTiles label="More parts" items={board.parts.slice(8)} onPick={(item) => { close(); board.onAdd(item.id); }} /></PhoneSheet>}
    {sheet === "more" && (
      <PhoneSheet title={board ? "More" : "More tools"} onClose={close}>
        {board && <>{board.more.map((item) => <PhoneRow key={item.label} icon={item.icon} label={item.label} hint={item.hint} disabled={item.disabled} onClick={() => { close(); item.run(); }} />)}<hr /></>}
        {board && row(penChild.id, "Draw")}
        {row("hand", "Move around", "Or two fingers")}
        {row("eraser", "Eraser")}
        {row("comment", "Comment")}
        {row("lasso", "Select with a loop")}
        {row("bucketfill", "Fill a shape")}
        <h3>Pens</h3>
        {row("pen", "Pencil")}
        {row("mouse-pen", "Steady pen", "Smooths the line")}
        {row("highlighter", "Highlighter")}
        {row("draw-to-shape", "Draw to shape", "Tidies a rough shape")}
        {row("laser", "Laser pointer")}
        <hr />
        {onOpenIcons && <PhoneRow art={<DockIcon name="icons" size={22} />} label="Icon library" onClick={() => { close(); onOpenIcons(); }} />}
        {onOpenLayers && <PhoneRow art={<DockIcon name="layers" size={22} />} label="Layers" onClick={() => { close(); onOpenLayers(); }} />}
      </PhoneSheet>
    )}
    {sheet === "kinds" && slot && <PhoneSheet title={`Change to`} label={`${slot.label} tools`} onClose={close}><PhoneTiles label={slot.label} items={slot.tools.map((child) => tile(child))} onPick={pickTile} /></PhoneSheet>}
  </>;
}
