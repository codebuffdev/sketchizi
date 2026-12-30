import { useEffect, useMemo, useRef, useState } from "react";
import { TEMPLATE_GROUPS, groupTemplates, listTemplates } from "../templates/templateList.js";
import "./templates-screen.css";

const loadDrawing = () => import("../templates/drawTemplate.js");

/** The pixels of the screen inside an element's padding. */
function roomIn(node) {
  const { paddingLeft, paddingTop } = getComputedStyle(node);
  const [ratio, width, height] = [window.devicePixelRatio || 1, node.clientWidth - 2 * parseFloat(paddingLeft), node.clientHeight - 2 * parseFloat(paddingTop)];
  return { width: Math.max(1, Math.floor(width * ratio)), height: Math.max(1, Math.floor(height * ratio)) };
}

function TemplateCard({ template, dark, busy, disabled, onChoose }) {
  const [picture, setPicture] = useState(null); // null while it is drawn, "" when it could not be
  const frameRef = useRef(null);
  useEffect(() => {
    let open = true;
    const node = frameRef.current;
    const draw = () => loadDrawing().then(({ templatePreview }) => templatePreview(template, dark, roomIn(node))).catch(() => "").then((url) => { if (open) setPicture(url); });
    // Drawn when it comes near the screen: there are many, and most are never scrolled to.
    const watcher = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) { watcher.disconnect(); draw(); } }, { root: node.closest(".templates-screen"), rootMargin: "300px" });
    watcher.observe(node);
    return () => { open = false; watcher.disconnect(); };
  }, [template, dark]);
  return (
    <button type="button" className="templates-card" aria-label={template.name} aria-busy={busy} disabled={disabled} onClick={() => onChoose(template)}>
      <span ref={frameRef} className="templates-card-picture" data-state={picture === null ? "drawing" : picture ? "ready" : "none"}>{picture && <img src={picture} alt="" />}</span>
      <strong>{template.name}</strong>
      <small>{busy ? "One moment…" : template.description}</small>
    </button>
  );
}

/** All templates, each with a picture of what it draws. One click opens it. `here`: what a drawing that is open is called, "" when there is none. */
export default function CreateDesignScreen({ onCreate, onClose, isDarkTheme = false, here = "", backTo = "Back" }) {
  const templates = useMemo(() => listTemplates(), []);
  const [group, setGroup] = useState("all");
  const [query, setQuery] = useState("");
  const [newTab, setNewTab] = useState(false);
  const [opening, setOpening] = useState("");
  const searchRef = useRef(null);
  const groups = groupTemplates(templates, { group, query });
  const count = groups.reduce((sum, item) => sum + item.templates.length, 0);
  useEffect(() => { if (window.matchMedia?.("(pointer: fine)").matches) searchRef.current?.focus({ preventScroll: true }); }, []);

  const choose = async (template) => {
    setOpening(template.id);
    if (!(await onCreate(template, { newTab }))) setOpening("");
  };

  return (
    <main className={`design-studio-screen templates-screen${isDarkTheme ? " is-dark" : ""}`} aria-labelledby="templates-title">
      <header className="templates-top">
        <button type="button" className="templates-back" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
          <span>{backTo}</span>
        </button>
        <h1 id="templates-title">Templates</h1>
        <div className="templates-search">
          {here && (
            <div className="templates-place" role="group" aria-label="Put the template on">
              {[[here, false, "Beside what is already drawn"], ["New tab", true, "Your drawing stays as it is"]].map(([label, value, title]) => <button type="button" key={label} title={title} aria-pressed={newTab === value} onClick={() => setNewTab(value)}>{label}</button>)}
            </div>
          )}
          <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search templates" aria-label="Search templates" />
        </div>
      </header>
      <div className="templates-body" aria-label="Design templates" role="region">
        <div className="templates-groups" role="group" aria-label="Template categories">
          {[["all", "All"], ...TEMPLATE_GROUPS].map(([id, label]) => <button type="button" key={id} aria-pressed={group === id} onClick={() => setGroup(id)}>{label}</button>)}
        </div>
        <p className="templates-count" role="status">{query.trim() && count ? `${count} ${count === 1 ? "template" : "templates"} found` : ""}</p>
        {groups.map((item) => (
          <section key={item.id} aria-labelledby={`templates-group-${item.id}`}>
            <h2 id={`templates-group-${item.id}`}>{item.label}</h2>
            <div className="templates-grid">
              {item.templates.map((template) => <TemplateCard key={template.id} template={template} dark={isDarkTheme} busy={opening === template.id} disabled={Boolean(opening)} onChoose={choose} />)}
            </div>
          </section>
        ))}
        {!count && <div className="templates-empty"><p>No template matches.</p><button type="button" onClick={() => { setQuery(""); setGroup("all"); }}>Show all</button></div>}
      </div>
    </main>
  );
}
