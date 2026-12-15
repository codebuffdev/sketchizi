// Pure window math for the virtualized icon grid (shared by the component, tests and benchmarks).
export function computeWindow({ count, columns, rowHeight, scrollTop, viewport, overscanRows = 4 }) {
  const cols = Math.max(1, columns);
  const height = Math.max(1, rowHeight);
  const rows = Math.ceil(count / cols);
  const first = Math.max(0, Math.floor(scrollTop / height) - overscanRows);
  const last = Math.min(rows, Math.ceil((scrollTop + viewport) / height) + overscanRows);
  return { firstRow: first, lastRow: last, rows, firstIndex: first * cols, lastIndex: Math.min(count, last * cols) };
}
