import { useEffect } from "react";
import { flushSync } from "react-dom";

const openEditors = new Set();

/** An editor with its own typing delay registers how to hand over text it has not reported to its tab yet. */
export function useFlushOnLeave(flush) {
  useEffect(() => {
    openEditors.add(flush);
    return () => { openEditors.delete(flush); };
  }, [flush]);
}

/**
 * Called first by every page-level "the page is going away" save (listener order on window is registration order, so
 * the editors cannot simply listen themselves). The tab's cloud save starts from an effect: rendering synchronously
 * makes it known before the caller continues.
 */
export function flushOpenEditors() {
  for (const flush of [...openEditors]) flushSync(flush);
}
