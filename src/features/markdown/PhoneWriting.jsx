import { PAGE_FONT } from "./markdownDocModel.js";
import CustomColor from "./CustomColor.jsx";
import { Icon, ICONS } from "./markdownIcons.jsx";
import { INSERT_ICONS } from "./NotebookDock.jsx";
import { PhIcon, PhoneRow, PhoneSheet, PhoneTiles, PhoneTools, useSheet } from "../../components/app/phone/phoneParts.jsx";

const big = (icon) => <Icon size={24}>{icon}</Icon>;
const tile = (item) => ({ ...item, icon: <Icon size={28}>{INSERT_ICONS[item.id]}</Icon> });

/** A Notebook on a phone: seven buttons under the text, and a sheet behind the last one with everything else. */
export default function PhoneWriting({
  source, blockTypes, insertItems, isActiveBlock, onConvert, onInsert, onBold, onUndo, onRedo, fonts, colors, typingFont, onStyle, fontSize, onFontSize, fontRange,
  outlineOpen, onOutline, minimapOpen, onMinimap, onFind, onSource, onCopy, downloadOpen, onDownloadOpen, onDownloadMarkdown, onDownloadHtml, toast,
}) {
  const [sheet, setSheet, close] = useSheet();
  const then = (run) => () => { close(); run(); };
  const kind = (id) => blockTypes.find((type) => type.id === id).spec;
  const turn = (id, label, icon) => { const on = isActiveBlock(kind(id)); return { id, name: label, icon: big(icon), on, run: () => onConvert(on ? kind("text") : kind(id)) }; };
  const row = (label, icon, run, hint) => <PhoneRow key={label} art={<Icon size={22}>{icon}</Icon>} label={label} hint={hint} onClick={run} />;
  const page = <>
    {!source && row("Find and replace", ICONS.search, then(onFind))}
    {row("Outline", ICONS.outline, then(onOutline), outlineOpen ? "On" : "Off")}
    {!source && row("Minimap", ICONS.minimap, then(onMinimap), minimapOpen ? "On" : "Off")}
    {row(source ? "Back to the page" : "Markdown source", ICONS.source, then(onSource))}
    {row("Copy Markdown", ICONS.copy, then(onCopy))}
    {row("Download", ICONS.download, then(() => onDownloadOpen(true)))}
  </>;
  return <>
    <PhoneTools label="Notebook tools" tools={source ? [
      { id: "done", label: "Back to the page", gold: true, icon: big(ICONS.source), run: onSource },
      { id: "more", name: "More", icon: "dots", sheet: true, run: () => setSheet("page") },
    ] : [
      { id: "undo", name: "Undo", icon: <PhIcon name="undo" size={24} />, run: onUndo },
      turn("h2", "Heading", <path d="M6 5v14M18 5v14M6 12h12" />),
      { id: "bold", name: "Bold", icon: big(<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />), run: onBold },
      turn("bullet", "Bulleted list", ICONS.listBullet), turn("todo", "To-do list", <path d="m5 12.5 4.5 4.5L19 7.5" />),
      { id: "draw", name: "Draw", icon: big(ICONS.draw), run: () => onInsert({ id: "draw" }) },
      { id: "insert", name: "Insert and more", icon: "plus", sheet: true, run: () => setSheet("insert") },
    ]} />
    {!source && <div className="ph ph-corner is-right ph-check" data-ai-check-slot />}{/* "Check with AI" puts itself here (AiCheckButton.jsx) */}
    {toast && <div className="ph ph-said" role="status">{toast}</div>}
    {sheet === "page" && <PhoneSheet title="More" onClose={close}>{page}</PhoneSheet>}
    {sheet === "insert" && (
      <PhoneSheet title="Insert" onClose={close}>
        <PhoneTiles label="Insert" items={insertItems.filter(({ id }) => !blockTypes.some((type) => type.id === id)).map(tile)} onPick={(item) => { close(); onInsert(insertItems.find(({ id }) => id === item.id)); }} />
        <h3>This line</h3>
        <PhoneTiles label="Turn into" items={blockTypes.map(tile)} onPick={(item) => { close(); onConvert(kind(item.id)); }} />
        <h3>Page</h3>
        {row("Redo", ICONS.redo, then(onRedo))}
        {row("Font, colour and size", ICONS.color, () => setSheet("style"), `${fontSize} px`)}
        {page}
      </PhoneSheet>
    )}
    {sheet === "style" && (
      <PhoneSheet title="Font, colour and size" onClose={close}>
        <div className="ph-size" role="group" aria-label="Text size"><span>Text size</span><button type="button" className="ph-plain" aria-label="Decrease text size" disabled={fontSize <= fontRange[0]} onClick={() => onFontSize(fontSize - 1)}>−</button><b>{fontSize}</b><button type="button" className="ph-plain" aria-label="Increase text size" disabled={fontSize >= fontRange[1]} onClick={() => onFontSize(fontSize + 1)}>+</button></div>
        {[["tc", "Text"], ["bg", "Background"]].map(([key, title]) => (
          <div key={key} className="ph-ink">
            <h3>{title}</h3>
            <div className="mdt-float-swatches">{[{ id: "default", label: "Default" }, ...colors].map((color) => <button key={color.id} type="button" className="mdt-swatch" {...{ [`data-${key}`]: color.id }} aria-label={`${title} colour: ${color.label}`} onClick={then(() => onStyle({ [key]: color.id }))}>A</button>)}</div>
            <CustomColor kind={key} onApply={(hex) => { close(); onStyle({ [key]: hex }); }} />
          </div>
        ))}
        <h3>Font</h3>
        {[PAGE_FONT, ...fonts].map((font) => <PhoneRow key={font.id} label={<span style={{ fontFamily: font.css }}>{font.label}</span>} hint={typingFont === font.id ? "Now" : undefined} onClick={then(() => onStyle({ ff: font.id }))} />)}
      </PhoneSheet>
    )}
    {downloadOpen && (
      <PhoneSheet title="Download as" onClose={() => onDownloadOpen(false)}>
        <PhoneRow label="Markdown" hint=".md" onClick={() => { onDownloadOpen(false); onDownloadMarkdown(); }} />
        <PhoneRow label="Web page" hint=".html" onClick={() => { onDownloadOpen(false); onDownloadHtml(); }} />
      </PhoneSheet>
    )}
  </>;
}
