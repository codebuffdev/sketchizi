import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GAP = 8;
const EDGE = 8;

/** The card that opens under the session buttons, with its right side in line with theirs; as wide as the screen on a phone. */
export default function SessionPanel({ anchorRef, className = "", label, children, onKeyDown }) {
  const ref = useRef(null);
  const [place, setPlace] = useState(null);

  useLayoutEffect(() => {
    const position = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      const width = ref.current?.offsetWidth;
      if (!anchor || !width) return;
      const right = Math.max(EDGE, Math.min(window.innerWidth - anchor.right, window.innerWidth - width - EDGE));
      setPlace((current) => (current?.top === anchor.bottom + GAP && current.right === right ? current : { top: anchor.bottom + GAP, right }));
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(ref.current);
    if (anchorRef.current) observer.observe(anchorRef.current);
    // The AI panel moves the top bar aside without changing its size.
    const app = document.querySelector(".app");
    const moved = new MutationObserver(position);
    if (app) moved.observe(app, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("resize", position);
    return () => { observer.disconnect(); moved.disconnect(); window.removeEventListener("resize", position); };
  }, [anchorRef]);

  return createPortal(
    <section
      ref={ref}
      className={`session-panel ${className}`}
      role="dialog"
      aria-label={label}
      style={place ? { "--panel-top": `${place.top}px`, "--panel-right": `${place.right}px` } : { visibility: "hidden" }}
      onKeyDown={onKeyDown}
    >
      {children}
    </section>,
    document.querySelector(".app") || document.body,
  );
}
