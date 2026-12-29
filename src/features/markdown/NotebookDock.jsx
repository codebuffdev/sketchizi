import { useEffect, useLayoutEffect, useState } from "react";
import { closeOnEscape } from "../hud/popoverEscape.js";
import CustomColor from "./CustomColor.jsx";
import { MD_FONT_DEFAULT, MD_FONT_MAX, MD_FONT_MIN } from "./fontSize.js";
import { Icon, ICONS } from "./markdownIcons.jsx";

const heading = (level) => <text x="12" y="17" textAnchor="middle" fontSize="15" fontWeight="600" fill="currentColor" stroke="none">H{level}</text>;
const INSERT_ICONS = {
  text: ICONS.text, h1: heading(1), h2: heading(2), h3: heading(3), bullet: ICONS.listBullet, number: ICONS.listNumber, todo: ICONS.listTodo, quote: ICONS.outline, callout: ICONS.fileCode,
  code: ICONS.codeBlock, draw: ICONS.draw, "canvas-diagram": ICONS.minimap, mermaid: ICONS.source, table: ICONS.table, hr: ICONS.hr, image: ICONS.image,
};
const keepSelection = (event) => event.preventDefault(); // a press on the dock never takes the caret out of the text

/**
 * The Notebook's tools: a small upright dock in the middle of the left edge. What is needed while writing is on it, the rest is behind
 * "…"; in focus mode (`zen`) it only holds what that mode needs; bold, links, font and colour of selected words are on the bar that opens over them (MarkdownTab).
 */
export default function NotebookDock({
  source, zen, blockTypes, insertItems, listTools, activeLabel, isActiveList, onConvert, onInsert, onUndo, onRedo,
  fonts, colors, typingFont, onStyle, fontSize, onFontSize, outlineOpen, onOutline, minimapOpen, onMinimap, findOpen, onFind, onSource, onZen,
  onCopy, downloadOpen, onDownloadOpen, onDownloadMarkdown, onDownloadHtml, toast,
}) {
  const [panel, setPanel] = useState(null); // insert | turn | more | font | color
  const open = downloadOpen ? "download" : panel; // "Export" in the app's menu opens the downloads from outside
  const show = (next) => { onDownloadOpen(next === "download"); setPanel(next === "download" ? null : next); };
  const close = () => show(null);
  const toggle = (next) => show(open === next ? null : next);
  const act = (run) => () => { close(); run(); };

  useEffect(() => { setPanel(null); }, [source, Boolean(zen)]);
  useEffect(() => {
    if (!panel) return undefined;
    const onDown = (event) => { if (!event.target.closest?.(".mdt-dock [data-mdt-menu]")) setPanel(null); };
    document.addEventListener("mousedown", onDown, true);
    return () => document.removeEventListener("mousedown", onDown, true);
  }, [panel]);
  useLayoutEffect(() => (open ? closeOnEscape(() => { setPanel(null); onDownloadOpen(false); }) : undefined), [open, onDownloadOpen]);
  useEffect(() => {
    if (panel === "font") fonts.forEach((font) => document.fonts?.load(`16px ${font.css.split(",")[0]}`, "Aa").catch(() => {}));
  }, [panel, fonts]);

  const row = (label, icon, run, note = null, more = {}) => <button key={label} type="button" role="menuitem" onClick={run} {...more}><Icon>{icon}</Icon><span>{label}</span>{note}</button>;
  const check = (label, icon, on, run, more) => row(label, icon, run, on ? <kbd aria-hidden="true">✓</kbd> : null, { role: "menuitemcheckbox", "aria-checked": on, ...more });
  const backTo = (list) => <button type="button" className="mdt-dock-back" onClick={() => show(list)}><Icon>{ICONS.back}</Icon><span>Back</span></button>;
  const moreOn = ["more", "download"].includes(open);
  const turnOn = ["turn", "font", "color"].includes(open);
  const textSize = (
    <div className="mdt-dock-size" role="group" aria-label="Text size">
      <Icon>{ICONS.text}</Icon><span>Text size</span>
      <button type="button" aria-label="Decrease text size" disabled={fontSize <= MD_FONT_MIN} onClick={() => onFontSize(fontSize - 1)}>−</button>
      <button type="button" className="mdt-dock-px" aria-label={`Text size, ${fontSize} pixels`} title={`Back to ${MD_FONT_DEFAULT}`} onClick={() => onFontSize(MD_FONT_DEFAULT)}>{fontSize}</button>
      <button type="button" aria-label="Increase text size" disabled={fontSize >= MD_FONT_MAX} onClick={() => onFontSize(fontSize + 1)}>+</button>
    </div>
  );

  const tool = (name, title, icon, on, run, testId) => <button type="button" className={`mdt-btn${on ? " is-on" : ""}`} title={title} aria-label={name} aria-pressed={on} data-testid={testId} onClick={run}><Icon>{icon}</Icon></button>;

  return (
    <div className="mdt-bar mdt-dock">
      <div className="mdt-dock-pill" role="toolbar" aria-label="Notebook tools" onMouseDown={(event) => { if (event.target.tagName !== "INPUT") keepSelection(event); }}>
        {zen && (
          <>
            {tool("Toggle outline", "Outline", ICONS.outline, zen.outline, zen.onOutline, "markdown-zen-outline-toggle")}
            {!source && tool("Toggle minimap", "Minimap", ICONS.minimap, zen.minimap, zen.onMinimap, "markdown-zen-minimap-toggle")}
            <button type="button" className="mdt-btn" title="Save to Notion" aria-label="Save to Notion" data-testid="markdown-zen-save-to-notion" onClick={zen.onNotion}><span className="desktop-app-notion-glyph" aria-hidden="true" /></button>
            <i className="mdt-dock-line" aria-hidden="true" />
            <button type="button" className="mdt-btn is-on" title="Exit focus mode (Esc or Alt+Z)" aria-label="Exit focus mode" aria-pressed="true" onClick={onZen}><Icon>{ICONS.focus}</Icon></button>
          </>
        )}
        {!source && !zen && (
          <>
            <div className="mdt-menu-wrap" data-mdt-menu>
              <button type="button" className={`mdt-btn${open === "insert" ? " is-on" : ""}`} onClick={() => toggle("insert")} aria-label="Insert" aria-haspopup="menu" aria-expanded={open === "insert"} title="Insert (or type / on an empty line)"><Icon>{ICONS.plus}</Icon></button>
              {open === "insert" && (
                <div className="mdt-menu" role="menu" aria-label="Insert">
                  {insertItems.map((item) => row(item.label, INSERT_ICONS[item.id], act(() => onInsert(item)), <kbd>{/^[#\-1[>`]/.test(item.hint) ? item.hint : ""}</kbd>))}
                </div>
              )}
            </div>
            <div className="mdt-menu-wrap" data-mdt-menu>
              <button type="button" className={`mdt-btn mdt-dock-kind${turnOn ? " is-on" : ""}`} onClick={() => (turnOn ? close() : show("turn"))} aria-label={activeLabel} aria-haspopup="menu" aria-expanded={turnOn} title={`${activeLabel}: turn into…`}>{/^Heading \d$/.test(activeLabel) ? `H${activeLabel.at(-1)}` : <Icon>{ICONS.text}</Icon>}</button>
              {open === "turn" && (
                <div className="mdt-menu" role="menu" aria-label="Turn into">
                  {blockTypes.map((type) => row(type.label, INSERT_ICONS[type.id], act(() => onConvert(type.spec)), <kbd>{type.id === "text" ? "" : type.hint}</kbd>))}
                  <hr />
                  {textSize}
                  {row("Font", ICONS.italic, () => show("font"), <kbd>›</kbd>, { "aria-haspopup": "menu" })}
                  {row("Color", ICONS.color, () => show("color"), <kbd>›</kbd>, { "aria-haspopup": "menu" })}
                </div>
              )}
              {open === "font" && (
                <div className="mdt-menu mdt-font-menu" role="menu" aria-label="Fonts">
                  {backTo("turn")}
                  <button type="button" role="menuitem" onClick={act(() => onStyle({ ff: "default" }))}><span style={{ fontFamily: "var(--mdt-page)" }}>IBM Plex Mono</span><small className="mdt-font-note">Default</small></button>
                  {fonts.map((font) => <button key={font.id} type="button" role="menuitem" onClick={act(() => onStyle({ ff: font.id }))}><span style={{ fontFamily: font.css }}>{font.label}</span>{typingFont === font.id && <i className="mdt-font-check" aria-hidden="true">✓</i>}</button>)}
                </div>
              )}
              {open === "color" && (
                <div className="mdt-menu" role="menu" aria-label="Colors">
                  {backTo("turn")}
                  {[["tc", "Text"], ["bg", "Background"]].map(([kind, title]) => (
                    <div key={kind} className="mdt-dock-colors">
                      <div className="mdt-color-title">{title}</div>
                      <div className="mdt-float-swatches">
                        {[{ id: "default", label: "Default" }, ...colors].map((color) => <button key={color.id} type="button" role="menuitem" className="mdt-swatch" {...{ [`data-${kind}`]: color.id }} title={`${title}: ${color.label}`} aria-label={`${title} color ${color.label}`} onClick={act(() => onStyle({ [kind]: color.id }))}>A</button>)}
                      </div>
                      <CustomColor kind={kind} onApply={(hex) => { close(); onStyle({ [kind]: hex }); }} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            {listTools.filter((tool) => tool.id !== "number").map((tool) => {
              const on = isActiveList(tool.spec);
              return <button key={tool.id} type="button" className={`mdt-btn${on ? " is-on" : ""}`} title={tool.label} aria-label={tool.label} aria-pressed={on} data-testid={`markdown-list-${tool.id}`} onClick={act(() => onConvert(tool.spec))}><Icon>{tool.icon}</Icon></button>;
            })}
            <button type="button" className="mdt-btn" title="Draw" aria-label="Draw" onClick={act(() => onInsert({ id: "draw" }))}><Icon>{ICONS.draw}</Icon></button>
            <i className="mdt-dock-line" aria-hidden="true" />
          </>
        )}
        <div data-ai-check-slot hidden={Boolean(zen)} />{/* "Check with AI" puts itself here (AiCheckButton.jsx) */}
        {!zen && (source
          ? <button type="button" className="mdt-btn mdt-dock-kind" onClick={act(onSource)} title="Back to the page (Ctrl/Cmd+/)">Done</button>
          : onZen && <button type="button" className="mdt-btn" onClick={act(onZen)} title="Focus mode (Alt+Z)" aria-label="Focus mode"><Icon>{ICONS.focus}</Icon></button>)}
        {!zen && <div className="mdt-menu-wrap" data-mdt-menu>
          <button type="button" className={`mdt-btn${moreOn ? " is-on" : ""}`} onClick={() => (moreOn ? close() : show("more"))} aria-haspopup="menu" aria-expanded={moreOn} title="More" aria-label="More"><Icon>{ICONS.more}</Icon></button>
          {open === "more" && (
            <div className="mdt-menu mdt-dock-more" role="menu" aria-label="More">
              {!source && (
                <>
                  <div className="mdt-dock-undo">{row("Undo", ICONS.undo, onUndo, null, { title: "Undo (Ctrl/Cmd+Z)" })}{row("Redo", ICONS.redo, onRedo, null, { title: "Redo (Ctrl/Cmd+Shift+Z)" })}</div>
                  <hr />
                </>
              )}
              {check("Outline", ICONS.outline, outlineOpen, onOutline, { className: "mdt-outline-btn" })}
              {!source && check("Minimap", ICONS.minimap, minimapOpen, onMinimap, { className: "mdt-minimap-btn", "data-testid": "markdown-minimap-toggle" })}
              {!source && check("Find and replace", ICONS.search, findOpen, act(onFind), { title: "Find and replace (Ctrl/Cmd+F)" })}
              {source && textSize}
              <hr />
              {row("Markdown source", ICONS.source, act(onSource), <kbd>Ctrl /</kbd>)}
              {row("Copy Markdown", ICONS.copy, act(onCopy))}
              {row("Download", ICONS.download, () => show("download"), <kbd>›</kbd>, { "aria-haspopup": "menu" })}
            </div>
          )}
          {open === "download" && (
            <div className="mdt-menu mdt-dock-more" role="menu" aria-label="Download as">
              {backTo("more")}
              <button type="button" role="menuitem" onClick={act(onDownloadMarkdown)}><span>Markdown</span><kbd>.md</kbd></button>
              <button type="button" role="menuitem" onClick={act(onDownloadHtml)}><span>Web page</span><kbd>.html</kbd></button>
            </div>
          )}
        </div>}
      </div>
      <div className="mdt-bar-meta" role="status">{toast && <span className="mdt-toast">{toast}</span>}</div>
    </div>
  );
}
