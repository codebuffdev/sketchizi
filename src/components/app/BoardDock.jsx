import useOnePanel from "../../features/navigation/onePanel.js";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useDismiss } from "../../features/system-design/useDismiss.js";
import { DockGlyph, DockInk } from "./primaryDockIcons.jsx";

/**
 * The tools on the left of a board that has its own drawing (Network, Brainstorming): the look of the canvas's dock, with
 * only the tools that work on that board. `tools`: { id, label, title, icon, on, disabled, run }, null draws a line.
 * `more`: what is needed now and then, { label, note, icon, on, disabled, count, run } in groups: [{ label, items }].
 */
export default function BoardDock({ label, isDark, tools, more = [] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);
  useOnePanel("tool-menu", open, close);
  const menuRef = useRef(null);
  // Beside the button, moved as far as it takes to be between the title bar and the view bar.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) return undefined;
    const place = () => {
      const { top, bottom } = ref.current.getBoundingClientRect(), height = menu.offsetHeight;
      menu.style.top = `${Math.max(66, Math.min(bottom - height, window.innerHeight - height - 74)) - top}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);
  const icon = (name, size, on) => (typeof name === "string" ? <DockGlyph name={name} size={size} on={on} /> : name);
  const count = tools.filter(Boolean).length + (more.length ? 1 : 0);
  return (
    <nav ref={ref} className={`sketchizi-tool-sidebar is-expanded is-board is-plate${isDark ? " is-dark" : ""}`} aria-label={label} style={{ "--dd-count": count }}>
      <DockInk />
      <div className="sketchizi-tool-sidebar-list" role="toolbar" aria-orientation="vertical" aria-label={label}>
        {tools.map((tool, index) => (tool ? (
          <button key={tool.id} type="button" className={`sketchizi-tool-sidebar-button${tool.on ? " is-active" : ""}`} data-slot={tool.id} aria-label={tool.label} aria-pressed={tool.on} title={tool.title || tool.label} disabled={tool.disabled} onPointerDown={tool.onPointerDown} onClick={() => { close(); tool.run(); }}>
            {icon(tool.icon, 22, tool.on)}
          </button>
        ) : <div key={`line-${index}`} className="sketchizi-tool-sidebar-divider" aria-hidden="true" />))}
        {more.length > 0 && <>
          <div className="sketchizi-tool-sidebar-divider" aria-hidden="true" />
          <button type="button" className={`sketchizi-tool-sidebar-button${open ? " is-open" : ""}`} data-slot="more" aria-label="More" title="More" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><DockGlyph name="more" /></button>
        </>}
      </div>
      {open && (
        <div ref={menuRef} className="sketchizi-tool-sidebar-child-rail is-board-menu" role="menu" aria-label="More">
          {more.map((group) => (
            <Fragment key={group.label}>
              <div className="sketchizi-tool-sidebar-group" role="group" aria-label={group.label}>
                <div className="sketchizi-tool-sidebar-heading" aria-hidden="true">{group.label}</div>
                {group.items.map((item) => (
                  <button key={item.label} type="button" className="sketchizi-tool-sidebar-child" role={item.on === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={item.on} aria-label={item.label} title={item.title} disabled={item.disabled} onClick={() => { close(); item.run(); }}>
                    {item.icon && icon(item.icon, 20)}
                    <span className="sketchizi-tool-sidebar-name">{item.label}{item.note && <small>{item.note}</small>}</span>
                    {(item.on !== undefined || item.count > 0) && <span className="sketchizi-tool-sidebar-key" aria-hidden="true">{item.on === undefined ? item.count : item.on ? "✓" : ""}</span>}
                  </button>
                ))}
              </div>
            </Fragment>
          ))}
        </div>
      )}
    </nav>
  );
}

const VIEW_BAR_ROOM = 400; // the view bar on the left, and the same on the right to stay in the middle

const isTooWide = (dock) => (dock.offsetParent.clientWidth - dock.offsetWidth) / 2 < VIEW_BAR_ROOM;
/** How much of the height of a board its dock at the bottom takes, with the space around it. */
export function partsRoom(board) {
  const dock = board?.querySelector(".is-parts");
  return dock?.offsetParent ? (isTooWide(dock) ? 144 : 84) : 0;
}

/** Whether the dock in the bottom middle would run into the view bar: it stands above it then. Give the ref to the dock; it is measured in its positioned parent. */
export function useRaisedDock(enabled) {
  const [node, setNode] = useState(null);
  const [raised, setRaised] = useState(false);
  useEffect(() => {
    const parent = node?.offsetParent;
    if (!enabled || !parent || typeof ResizeObserver === "undefined") { setRaised(false); return undefined; }
    const read = () => setRaised(isTooWide(node));
    const observer = new ResizeObserver(read);
    observer.observe(node); observer.observe(parent);
    read();
    return () => observer.disconnect();
  }, [node, enabled]);
  return [setNode, raised];
}
