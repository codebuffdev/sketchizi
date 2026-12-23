import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { computeWindow } from "./virtualWindow.js";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Windowed icon grid: only the rows in view (plus a small buffer) are in the DOM, whatever the collection size.
 * The container stays the existing `.sk-icon-grid` scroll element (CSS grid with fixed column counts); two spacer
 * rows stand in for the rows above and below the window. Row height is measured from the rendered cards, so the
 * existing grid / list styles keep deciding the layout.
 */
export default function VirtualIconGrid({
  items,
  renderItem,
  columns = 3,
  estimatedRowHeight = 84,
  overscanRows = 4,
  className = "",
  gridRef,
  resetKey = "",
  ...rest
}) {
  const containerRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(480);
  const [metrics, setMetrics] = useState({ row: estimatedRowHeight, gap: 4, cols: columns });
  // The CSS decides the column count (it changes with breakpoints); `columns` is only the first-paint guess.
  const cols = Math.max(1, metrics.cols || columns);
  const rowCount = Math.ceil(items.length / cols);

  const setRefs = (node) => {
    containerRef.current = node;
    if (typeof gridRef === "function") gridRef(node);
    else if (gridRef) gridRef.current = node;
  };

  useEffect(() => {
    setMetrics((current) => ({ ...current, cols: columns, row: estimatedRowHeight }));
  }, [columns, estimatedRowHeight]);

  // Back to the top when the result set changes (new search, collection or view).
  useIsoLayoutEffect(() => {
    const node = containerRef.current;
    if (node) node.scrollTop = 0;
    setScrollTop(0);
  }, [resetKey]);

  useIsoLayoutEffect(() => {
    const node = containerRef.current;
    if (!node) return undefined;
    const measure = () => setViewport(node.clientHeight || 480);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Measure a real card once rendered, so spacer heights match the CSS exactly.
  useIsoLayoutEffect(() => {
    const node = containerRef.current;
    const card = node?.querySelector(":scope > [data-virtual-item]");
    // Hidden (closed drawer): every size reads 0, and a row of only its gap would make hundreds of rows "fit".
    if (!node || !card?.offsetHeight) return;
    const style = window.getComputedStyle(node);
    const gap = parseFloat(style.rowGap) || 0;
    const row = card.offsetHeight + gap;
    const template = style.gridTemplateColumns;
    const measuredCols = template && template !== "none" ? template.trim().split(/\s+/).length : columns;
    if (row > 0 && (Math.abs(row - metrics.row) > 0.5 || Math.abs(gap - metrics.gap) > 0.5 || measuredCols !== metrics.cols)) {
      setMetrics({ row, gap, cols: measuredCols });
    }
  });

  const rowHeight = Math.max(1, metrics.row);
  const { firstRow, lastRow } = computeWindow({ count: items.length, columns: cols, rowHeight, scrollTop, viewport, overscanRows });
  const visible = items.slice(firstRow * cols, lastRow * cols);
  const topSpace = firstRow > 0 ? firstRow * rowHeight - metrics.gap : 0;
  const bottomSpace = lastRow < rowCount ? (rowCount - lastRow) * rowHeight - metrics.gap : 0;

  return (
    <div
      ref={setRefs}
      className={className}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      data-virtual-count={items.length}
      data-virtual-rendered={visible.length}
      {...rest}
    >
      {topSpace > 0 && <div className="sk-virtual-spacer" aria-hidden="true" style={{ gridColumn: "1 / -1", height: topSpace }} />}
      {visible.map((item, i) => renderItem(item, firstRow * cols + i))}
      {bottomSpace > 0 && <div className="sk-virtual-spacer" aria-hidden="true" style={{ gridColumn: "1 / -1", height: bottomSpace }} />}
    </div>
  );
}
