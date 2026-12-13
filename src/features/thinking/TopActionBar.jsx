import { useEffect, useMemo, useRef, useState } from "react";
import { FRAMEWORKS, quickPickFrameworks, searchFrameworks } from "./frameworksData.js";
import { FrameworkTile } from "./FrameworkVisuals.jsx";

const Svg = ({ children, size = 14 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const Chevron = ({ open }) => <span className={`tb-chev${open ? " is-open" : ""}`}><Svg size={12}><path d="m6 9 6 6 6-6" /></Svg></span>;

/**
 * Floating `Frameworks | Send to` pill. Stateless about the board: it reports choices upwards and the board decides
 * what to insert or which preview to open. `menu` is "frameworks" | "export" | null and is owned by the board so it
 * can close the popover on canvas clicks.
 */
export default function TopActionBar({ menu, onMenu, onAddFramework, onExploreMore, onOpenSend, frameworkIcon, exportIcon }) {
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!menu) return undefined;
    const onDown = (event) => { if (rootRef.current && !rootRef.current.contains(event.target)) onMenu(null); };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [menu, onMenu]);

  useEffect(() => { if (menu === "frameworks") searchRef.current?.focus(); else setQuery(""); }, [menu]);

  const searching = query.trim().length > 0;
  const rows = useMemo(() => (searching ? searchFrameworks(query, FRAMEWORKS) : quickPickFrameworks()), [query, searching]);
  const onKeyDown = (event) => { if (event.key === "Escape") { event.stopPropagation(); onMenu(null); } };

  return (
    <div className="tb-topbar-center tb-actionbar" ref={rootRef} onKeyDown={onKeyDown}>
      <div className="tb-menu-wrap">
        <button type="button" className={`tb-btn${menu === "frameworks" ? " is-on" : ""}`} aria-haspopup="dialog" aria-expanded={menu === "frameworks"} onClick={() => onMenu(menu === "frameworks" ? null : "frameworks")}>
          <Svg size={15}>{frameworkIcon}</Svg>Frameworks<Chevron open={menu === "frameworks"} />
        </button>
        {menu === "frameworks" && (
          <div className="tb-menu tb-fw-pop" role="dialog" aria-label="Frameworks">
            <label className="tb-fw-search">
              <Svg size={14}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></Svg>
              <input ref={searchRef} type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search frameworks..." aria-label="Search frameworks" autoComplete="off" spellCheck={false} />
            </label>
            <p className="tb-fw-label">{searching ? `${rows.length} ${rows.length === 1 ? "match" : "matches"}` : "CHOOSE A FRAMEWORK"}</p>
            <ul className="tb-fw-list">
              {rows.map((fw) => (
                <li key={fw.id}>
                  <button type="button" className="tb-fw-row" onClick={() => onAddFramework(fw.id)}>
                    <FrameworkTile framework={fw} />
                    <span className="tb-fw-text">
                      <span className="tb-fw-title"><strong>{fw.title}</strong>{fw.recommended && <em className="tb-fw-badge">Recommended</em>}</span>
                      <span className="tb-fw-sub">{fw.description}</span>
                    </span>
                  </button>
                </li>
              ))}
              {rows.length === 0 && <li className="tb-fw-none">No frameworks match “{query.trim()}”.</li>}
            </ul>
            <button type="button" className="tb-fw-more" onClick={onExploreMore}>+ Explore more frameworks...</button>
            <p className="tb-fw-foot">Adds to this board · Nothing is replaced</p>
          </div>
        )}
      </div>
      <span className="tb-bar-divider" aria-hidden="true" />
      <div className="tb-menu-wrap">
        <button type="button" className={`tb-btn${menu === "export" ? " is-on" : ""}`} aria-haspopup="menu" aria-expanded={menu === "export"} onClick={() => onMenu(menu === "export" ? null : "export")}>
          <Svg size={15}>{exportIcon}</Svg>Send to<Chevron open={menu === "export"} />
        </button>
        {menu === "export" && (
          <div className="tb-menu tb-send-pop" role="menu" aria-label="Send to">
            <button type="button" role="menuitem" className="tb-menu-item" onClick={() => onOpenSend("todo")}>
              <strong>Todo</strong><span>All hypotheses and insights become tasks</span>
            </button>
            <button type="button" role="menuitem" className="tb-menu-item" onClick={() => onOpenSend("outline")}>
              <strong>Outline for Pages</strong><span>Copy as Markdown: clusters, and mind maps as nested headings</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
