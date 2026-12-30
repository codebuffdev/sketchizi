import useOnePanel from "../navigation/onePanel.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { FRAMEWORKS, quickPickFrameworks, searchFrameworks } from "./frameworksData.js";
import { FrameworkTile } from "./FrameworkVisuals.jsx";

const Svg = ({ children, size = 14 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

const MORE = <><circle cx="5" cy="12" r="1.4" /><circle cx="12" cy="12" r="1.4" /><circle cx="19" cy="12" r="1.4" /></>;

/** A dock button with its name under the icon. `on` lights it (the tool in hand); `expanded` only says that its panel is open. */
export const DockButton = ({ icon, name, title, on, expanded, onClick, children, ...rest }) => (
  <button type="button" className={`tb-dock-btn ob-part${on ? " is-on" : ""}${expanded ? " is-open" : ""}`} aria-label={name} aria-pressed={on} aria-expanded={expanded} title={title} onClick={onClick} {...rest}>
    <Svg size={17}>{icon}</Svg><span aria-hidden="true">{name}</span>{children}
  </button>
);

/**
 * The right end of the board's dock: Frameworks, whatever is passed as children, and More (what is used now and then).
 * Their popovers open upwards. `more` is null where these are in the dock on the left. Stateless about the board: it reports choices upwards and the board decides what to do.
 * `menu` is "frameworks" | "more" | null and is owned by the board so it can close the popover on canvas clicks.
 */
export default function TopActionBar({ menu, onMenu, onAddFramework, onExploreMore, more, frameworkIcon, children }) {
  const rootRef = useRef(null);
  const searchRef = useRef(null);
  const [query, setQuery] = useState("");

  useOnePanel("parts", Boolean(menu), () => onMenu(null));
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
    <div className="tb-dock-actions" ref={rootRef} onKeyDown={onKeyDown}>
      <div className="tb-menu-wrap">
        <DockButton icon={frameworkIcon} name="Frameworks" title="Frameworks: ready-made boards to fill in" aria-haspopup="dialog" expanded={menu === "frameworks"} onClick={() => onMenu(menu === "frameworks" ? null : "frameworks")} />
        {menu === "frameworks" && (
          <div className="tb-menu tb-menu--up tb-fw-pop" role="dialog" aria-label="Frameworks">
            <label className="tb-fw-search">
              <Svg size={14}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></Svg>
              <input ref={searchRef} type="text" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search frameworks..." aria-label="Search frameworks" autoComplete="off" spellCheck={false} />
            </label>
            {searching && <p className="tb-fw-label" role="status">{rows.length} {rows.length === 1 ? "match" : "matches"}</p>}
            <ul className="tb-fw-list">
              {rows.map((fw) => (
                <li key={fw.id}>
                  <button type="button" className="tb-fw-row" onClick={() => onAddFramework(fw.id)}>
                    <FrameworkTile framework={fw} />
                    <span className="tb-fw-text">
                      <span className="tb-fw-title"><strong>{fw.title}</strong></span>
                      <span className="tb-fw-sub">{fw.description}</span>
                    </span>
                  </button>
                </li>
              ))}
              {rows.length === 0 && <li className="tb-fw-none">No frameworks match “{query.trim()}”.</li>}
            </ul>
            <button type="button" className="tb-fw-more" onClick={onExploreMore}>All frameworks</button>
          </div>
        )}
      </div>
      {children}
      {more && <div className="tb-menu-wrap">
        <DockButton icon={MORE} name="More" title="Tidy up, send to Todo, copy as outline" aria-haspopup="menu" expanded={menu === "more"} onClick={() => onMenu(menu === "more" ? null : "more")} />
        {menu === "more" && (
          <div className="tb-menu tb-menu--up tb-send-pop" role="menu" aria-label="More">
            {more.map(({ label, note, on, disabled, run }) => (
              <button key={label} type="button" role={on === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={on} aria-label={label} className={`tb-menu-item${on === undefined ? "" : " is-check"}`} disabled={disabled} onClick={run}>
                <strong>{label}</strong><span>{note}</span>{on !== undefined && <i className="tb-menu-tick" aria-hidden="true">{on && <Svg size={15}><path d="m5 12.5 4.5 4.5L19 7.5" /></Svg>}</i>}
              </button>
            ))}
          </div>
        )}
      </div>}
    </div>
  );
}
