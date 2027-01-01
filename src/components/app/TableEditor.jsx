import { ICONS, OptIcon } from "./optionsBar/optionsBarParts.jsx";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import { TABLE_FONT_FAMILY, TABLE_METRICS, measureTable, tablePalette } from "../../features/canvas/table/tableLayout.js";
import { MAX_COLUMNS, MAX_ROWS, deleteColumn, deleteRow, insertColumn, insertRow, parseCells, pasteCells, setCell } from "../../features/canvas/table/tableModel.js";

const TABLE_ICONS = {
  "Add row": "M4 4.5h16v7H4zM12 4.5v7M12 14.5v6M9 17.5h6",
  "Add column": "M4.5 4v16h7V4zM4.5 12h7M14.5 12h6M17.5 9v6",
  "Delete row": "M4 4.5h16v7H4zM12 4.5v7M9.8 15.3l4.4 4.4M14.2 15.3l-4.4 4.4",
  "Delete column": "M4.5 4v16h7V4zM4.5 12h7M15.3 9.8l4.4 4.4M19.7 9.8l-4.4 4.4",
  Header: "M4 5h16v14H4zM4 10.5h16M12 10.5V19M7 7.8h10",
};

/** Cells as text fields in exactly the layout the canvas paints, with the row and column buttons above. */
export default function TableEditor({ session, left, top, zoom, theme, onCommit }) {
  const [table, setTable] = useState({ rows: session.data.rows, header: session.data.header });
  const { rows, header } = table;
  const [cell, setCellFocus] = useState(session.cell || [0, 0]);
  const layout = useMemo(() => measureTable(table), [table]);
  const palette = tablePalette(theme);
  const rootRef = useRef(null);
  const latestRef = useRef(table);
  latestRef.current = table;
  const doneRef = useRef(false);

  const commit = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    onCommit(latestRef.current);
  }, [onCommit]);

  useEffect(() => closeOnEscape(commit), [commit]);
  useEffect(() => {
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) commit(); };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [commit]);

  // The focused cell keeps the caret when rows or columns come and go around it.
  const [r, c] = [Math.min(cell[0], rows.length - 1), Math.min(cell[1], rows[0].length - 1)];
  useLayoutEffect(() => {
    const field = rootRef.current?.querySelector(`[data-cell="${r}:${c}"]`);
    if (field && document.activeElement !== field) { field.focus({ preventScroll: true }); field.select(); }
  }, [r, c, rows.length, rows[0].length]);

  const setRows = (change) => setTable((current) => ({ ...current, rows: change(current.rows) }));
  const onKeyDown = (event) => {
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    const columns = rows[0].length;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); commit(); } else if (event.key === "Enter" && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      if (r + 1 < rows.length) setCellFocus([r + 1, c]);
      else commit();
    } else if (event.key === "Tab") {
      event.preventDefault();
      const next = r * columns + c + (event.shiftKey ? -1 : 1);
      if (next < 0) return;
      if (next >= rows.length * columns) {
        if (rows.length >= MAX_ROWS) return;
        setRows((current) => insertRow(current, current.length));
      }
      setCellFocus([Math.floor(next / columns), next % columns]);
    }
  };
  const onPaste = (event) => {
    event.stopPropagation();
    const cells = parseCells(event.clipboardData?.getData("text/plain"));
    if (!cells) return;
    event.preventDefault();
    setRows((current) => pasteCells(current, r, c, cells));
  };

  const offsets = (sizes) => sizes.map((_, index) => sizes.slice(0, index).reduce((sum, size) => sum + size, 0));
  const xs = offsets(layout.columns);
  const ys = offsets(layout.heights);
  const actions = [
    ["Add row", () => { setRows((current) => insertRow(current, r + 1)); setCellFocus([r + 1, c]); }, rows.length >= MAX_ROWS],
    ["Add column", () => { setRows((current) => insertColumn(current, c + 1)); setCellFocus([r, c + 1]); }, rows[0].length >= MAX_COLUMNS],
    null,
    ["Delete row", () => setRows((current) => deleteRow(current, r)), rows.length <= 1],
    ["Delete column", () => setRows((current) => deleteColumn(current, c)), rows[0].length <= 1],
    null,
  ];

  return (
    <div ref={rootRef} className="sk-table-editor" role="dialog" aria-label="Table" onKeyDown={(event) => event.stopPropagation()} onMouseDown={(event) => { if (event.target.tagName !== "TEXTAREA") event.preventDefault(); }}>
      <div className="sk-table-toolbar" role="toolbar" aria-label="Table" style={{ left: `clamp(8px, ${left}px, max(8px, 100% - 540px))`, top: Math.max(58, top - 52) }}>
        {actions.map((action, index) => (action
          ? <button key={action[0]} type="button" aria-label={action[0]} title={action[0]} disabled={action[2]} onClick={action[1]}><OptIcon d={TABLE_ICONS[action[0]]} /></button>
          : <span key={index} className="sk-table-toolbar-sep" aria-hidden="true" />))}
        <button type="button" aria-label="Header" title="Header row" aria-pressed={header} onClick={() => setTable((current) => ({ ...current, header: !current.header }))}><OptIcon d={TABLE_ICONS.Header} /></button>
        <button type="button" className="is-done" aria-label="Done" title="Done" onClick={commit}><OptIcon d={ICONS.check} /></button>
      </div>
      <div
        className="sk-table-grid"
        style={{ left, top, width: layout.width, height: layout.height, transform: `scale(${zoom})`, borderRadius: TABLE_METRICS.radius, background: palette.surface, color: palette.text, "--table-line": palette.line }}
      >
        {rows.map((row, y) => row.map((value, x) => (
          <textarea
            key={`${y}:${x}`}
            data-cell={`${y}:${x}`}
            aria-label={`Row ${y + 1}, column ${x + 1}`}
            value={value}
            spellCheck={false}
            style={{
              left: xs[x], top: ys[y], width: layout.columns[x], height: layout.heights[y],
              padding: `${TABLE_METRICS.paddingY}px ${TABLE_METRICS.paddingX - 1}px`, font: `${header && y === 0 ? 600 : 400} ${TABLE_METRICS.fontSize}px/${TABLE_METRICS.lineHeight}px ${TABLE_FONT_FAMILY}`,
              background: header && y === 0 ? palette.header : undefined,
            }}
            onFocus={() => setCellFocus([y, x])}
            onChange={(event) => { const { value: next } = event.target; setRows((current) => setCell(current, y, x, next)); }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
          />
        )))}
      </div>
    </div>
  );
}
