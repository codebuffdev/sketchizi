import { useEffect, useState } from "react";
import { formatBytes } from "../../features/workspace/diagramSize.js";

/** "248 KB", or "1.4 MB, 1.2 MB in images". Measured once, just after the panel has opened; "" until then, or when there is nothing to measure. */
export function useDocumentSize(measure) {
  const [size, setSize] = useState("");
  useEffect(() => {
    if (!measure) return undefined;
    const timer = window.setTimeout(() => {
      const found = measure();
      if (found) setSize(found.pictures > found.total / 4 ? `${formatBytes(found.total)}, ${formatBytes(found.pictures)} in images` : formatBytes(found.total));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return size;
}
