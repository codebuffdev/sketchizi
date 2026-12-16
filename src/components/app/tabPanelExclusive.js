import { useEffect } from "react";

/** The tab strip has several popovers (canvas options, activity history). Only one may be open: opening a panel announces
 *  itself and every other open panel closes. */
const TAB_PANEL_EVENT = "sketchizi:tab-panel-open";

export function useExclusiveTabPanel(id, isOpen, close) {
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return undefined;
    window.dispatchEvent(new CustomEvent(TAB_PANEL_EVENT, { detail: id })); // others hear this; we listen only afterwards
    const onOther = (event) => { if (event.detail !== id) close(); };
    window.addEventListener(TAB_PANEL_EVENT, onOther);
    return () => window.removeEventListener(TAB_PANEL_EVENT, onOther);
  }, [id, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps -- `close` only sets state
}
