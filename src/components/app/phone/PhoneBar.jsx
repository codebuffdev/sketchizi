import { useDocumentSize } from "../useDocumentSize.js";
import { useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { CANVAS_PATTERN_OPTIONS } from "../../../features/canvas/canvasPatterns.jsx";
import { useAppearance } from "../../../features/navigation/appearanceContext.js";
import { BackgroundSwatches, useBackgroundColor } from "../../../features/navigation/appearanceParts.jsx";
import { NOTION_PUBLISH_EVENT } from "../../../features/notion/NotionTabButton.jsx";
import { choiceForTabMode } from "../../../features/workspace/welcomeChoices.js";
import { getWorkspaceTabMode } from "../../../features/workspace/WorkspaceModeIcon.jsx";
import { offerExport } from "../../../features/navigation/exportStudioShortcut.js";
import { downloadSceneImage } from "../../../features/export/quickCanvasExport.js";
import { clearCanvas } from "../AppMenu.jsx";
import { inviteLinks } from "../inviteLinks.js";
import { END_SESSION_EVENT } from "../ShareMenu.jsx";
import { CreateChoices } from "./PhoneHome.jsx";
import { PathIcon, PhIcon, PhoneAsk, PhoneRow, PhoneSegment, PhoneSheet, PhoneSwitch, useSheet } from "./phoneParts.jsx";

const THEMES = [["light", "Light"], ["dark", "Dark"], ["system", "System"]];
const tabChoice = (tab) => choiceForTabMode(tab.isTodoTab ? "todo" : getWorkspaceTabMode(tab));

function NameSheet({ name, status, measure, places, onRename, pin, onHistory, onSlides, onBackup, tabs, activeId, onSelect, onCloseTab, onClose, onNew }) {
  const [draft, setDraft] = useState(null), [copies, setCopies] = useState(false), size = useDocumentSize(measure);
  const done = () => { const next = draft?.trim(); setDraft(null); if (next && next !== name) onRename(next); };
  const away = (action) => () => { onClose(); action(); };
  const cloud = places.find((place) => place.id === "cloud"), others = places.filter((place) => place !== cloud);
  const place = ({ id, icon, label, note, name: title, state, disabled, bad, run }) => <PhoneRow key={id} icon={icon} label={label} note={note} hint={state} danger={bad} aria-label={title} disabled={disabled} onClick={away(run)} />;
  return (
    <PhoneSheet title={draft === null ? name : "Rename"} label="Canvas options" onClose={onClose}>
      {draft === null ? <p className="ph-lead">{status}{size && ` Size: ${size}.`}</p> : (
        <form className="ph-compose is-inline" onSubmit={(event) => { event.preventDefault(); done(); }}>
          <input autoFocus aria-label="Canvas name" maxLength={120} value={draft} enterKeyHint="done" onFocus={(event) => event.currentTarget.select()} onChange={(event) => setDraft(event.target.value)} /><button type="submit">Rename</button>
        </form>
      )}
      {onRename && draft === null && <PhoneRow icon="rename" label="Rename" aria-label="Rename canvas" onClick={() => setDraft(name)} />}
      {cloud && place({ ...cloud, label: cloud.id === "cloud" && cloud.label === "Sketchizi cloud" ? "Keep a copy in the cloud" : cloud.label, note: "" })}
      {copies ? others.map(place) : <PhoneRow icon="files" label="Save somewhere else" hint="This phone, a file" aria-expanded={false} onClick={() => setCopies(true)} />}
      {onHistory && <PhoneRow icon="clock" label="Version history" onClick={away(onHistory)} />}
      {onSlides && <PhoneRow icon="slides" label="Slides" onClick={away(onSlides)} />}
      {pin && <PhoneRow icon="pin" label={pin.pinned ? "Unpin this canvas" : "Pin this canvas"} hint={pin.blocked ? pin.limit : ""} aria-disabled={pin.blocked || undefined} onClick={pin.blocked ? undefined : away(pin.toggle)} />}
      {onBackup && <PhoneRow icon="backup" label="Recovery backup" aria-label="Download recovery backup" onClick={away(onBackup)} />}
      <hr />
      <h3>Open canvases</h3>
      {tabs.map((tab) => { const choice = tabChoice(tab); return (
        <PhoneRow key={tab.id} hot={tab.id === activeId} art={<span className="ph-kind" data-canvas={choice.mode}><PathIcon d={choice.icon} /></span>} label={tab.name} hint={choice.label} aria-label={tab.name} aria-current={tab.id === activeId || undefined} onClick={away(() => onSelect(tab.id))}>
          <button type="button" className="ph-icon" aria-label={`Close ${tab.name}`} onClick={() => { if (tab.id === activeId || tabs.length === 1) onClose(); onCloseTab(tab); }}><PhIcon name="close" size={18} /></button>
        </PhoneRow>
      ); })}
      <PhoneRow icon="plus" label="New canvas" onClick={onNew} />
    </PhoneSheet>
  );
}

function ShareSheet({ session, starting, signedOut, tasksOnly = false, onStart, onExport, onPicture, onNotion, onFile, onClose }) {
  const [copied, setCopied] = useState("");
  const away = (action) => () => { onClose(); action(); };
  const copy = async () => { try { await navigator.clipboard.writeText(session.link); setCopied("Copied"); } catch { setCopied("Copy it by hand"); } };
  return (
    <PhoneSheet title={session ? "You are live" : "Share"} label="Share" onClose={onClose}>
      {session ? <>
        <p className="ph-lead">{session.isHost ? "Anyone with this link can join. They ask you when they want to edit." : "You joined someone else’s session."}</p>
        {session.isHost && <>
          <div className="ph-compose is-inline"><input readOnly value={session.link} aria-label="Link to this session" onFocus={(event) => event.currentTarget.select()} /><button type="button" className="is-gold" onClick={copy}><span role="status">{copied || "Copy"}</span></button></div>
          <div className="ph-three">
            {navigator.share && <button type="button" className="ph-plain" onClick={() => navigator.share({ title: session.name || "Sketchizi", url: session.link }).catch(() => {})}>Send…</button>}
            {inviteLinks(session.link, session.name).slice(0, navigator.share ? 2 : 3).map(([label, open]) => <button key={label} type="button" className="ph-plain" aria-label={`Share through ${label}`} onClick={open}>{label}</button>)}
          </div>
        </>}
        <button type="button" className="ph-plain is-danger is-wide" onClick={away(() => window.dispatchEvent(new CustomEvent(END_SESSION_EVENT)))}>{session.isHost ? "End the session" : "Leave the session"}</button>
      </> : tasksOnly ? <p className="ph-lead">Your tasks are only yours. Open a canvas, notebook, board or network to share it live.</p> : <>
        <p className="ph-lead">{signedOut ? "Sign in first, then send a link. Others see each change as it happens." : "Work together, live. Others see each change as it happens."}</p>
        <button type="button" className="ph-gold" disabled={starting} aria-label={starting ? "Creating collaboration" : "Collab"} onClick={away(() => onStart?.())}>{starting ? "Starting…" : "Start a live session"}</button>
      </>}
      {onExport && <>
        <h3>Send a copy</h3>
        <PhoneRow icon="picture" label="Picture" hint="PNG" aria-label="Download as PNG" onClick={away(onPicture)} />
        <PhoneRow icon="notion" label="Save to Notion" onClick={away(onNotion)} />
        <PhoneRow icon="files" label="Sketchizi file" aria-label="Download canvas" onClick={away(onFile)} />
        <PhoneRow icon="view" label="All export options" aria-label="Export studio" onClick={away(onExport)} />
      </>}
    </PhoneSheet>
  );
}

const SHORT = { dots: "Dots", normal: "Grid", focus: "Focus", local: "Local" };
function Background({ gridEnabled, gridStyle, onGridStyleChange, onToggleGrid }) {
  const value = gridEnabled ? gridStyle : "blank";
  const pick = (next) => { if (next !== "blank") onGridStyleChange?.(next); if (gridEnabled === (next === "blank")) onToggleGrid?.(); };
  const options = [...CANVAS_PATTERN_OPTIONS.map(([id, label]) => [id, SHORT[id] || label]), ["blank", "Plain"]];
  return <><h3>Background</h3><PhoneSegment label="Canvas patterns" value={value} options={options} onChange={pick} /></>;
}

function MoreSheet({ canvas, map, onFocus, onFit, run, onClose, onDev, devOn, clearApi }) {
  const look = useAppearance() || {};
  const color = useBackgroundColor(look);
  const [asking, setAsking] = useState(false);
  const [snap, setSnap] = useState(() => { try { return Boolean(look.api?.getAppState?.()?.gridModeEnabled); } catch { return false; } });
  const away = (action) => () => { onClose(); action(); };
  const command = (id) => { const execute = run(id); return execute ? away(execute) : null; };
  const templates = command("templates.design-catalog"), library = command("tools.icon-library"), text = command("tools.text-to-diagram"), keys = command("application.shortcuts");
  if (asking) return <PhoneSheet title="Clear this canvas?" onClose={onClose}><PhoneAsk question="Clear this canvas?" note="Everything on it goes. Undo brings it back." go="Clear it" onKeep={() => setAsking(false)} onGo={away(() => clearCanvas(clearApi))} /></PhoneSheet>;
  return (
    <PhoneSheet title="View and more" onClose={onClose}>
      <h3>Theme</h3>
      <PhoneSegment label="Theme" value={look.themeMode} options={THEMES} onChange={look.setThemeMode} />
      {canvas && <Background {...canvas} />}
      <h3>Page colour{!color.atDefault && <button type="button" className="ph-link" disabled={color.disabled} onClick={color.reset}>Reset</button>}</h3>
      <div className="ob-view-panel ph-colours"><BackgroundSwatches color={color} /></div>
      {onFit && <PhoneRow icon="fit" label="Fit the drawing" onClick={away(onFit)} />}
      {onFocus && <PhoneRow icon="focus" label="Focus mode" hint="Hide the bars" onClick={away(onFocus)} />}
      {canvas && <PhoneSwitch label="Snap to grid" on={snap} onChange={(next) => { setSnap(next); try { look.api?.updateScene?.({ appState: { gridModeEnabled: next }, captureUpdate: CaptureUpdateAction.NEVER }); } catch { /* not ready */ } }} />}
      {map && <PhoneSwitch label="Map" on={map.on} onChange={map.toggle} />}
      <hr />
      {templates && <PhoneRow icon="templates" label="Templates" onClick={templates} />}
      {library && <PhoneRow icon="library" label="Icon library" onClick={library} />}
      {text && <PhoneRow icon="picture" label="Text to diagram" hint="AI" onClick={text} />}
      {keys && <PhoneRow icon="keys" label="Keyboard shortcuts" onClick={keys} />}
      <PhoneRow icon="code" label="Dev mode" hint={devOn ? "On" : ""} aria-label="Developer Mode" onClick={away(onDev)} />
      {clearApi && <PhoneRow icon="trash" label="Clear this canvas" danger onClick={() => setAsking(true)} />}
    </PhoneSheet>
  );
}

/** The bar over an open canvas: back to the first page, its name with the save state, Ask AI, Share, and the rest. */
export default function PhoneBar({ name, note, details, tabs, activeId, onSelect, onCloseTab, onHome, onChoose, aiOpen, onAi, share, more, onBeforeOpen }) {
  const [sheet, setSheet, close] = useSheet();
  const open = (id) => () => { onBeforeOpen?.(); setSheet(id); };
  return (
    <header className="ph ph-bar">
      <button type="button" className="ph-icon" aria-label="Home" onClick={onHome}><PhIcon name="back" size={24} /></button>
      <button type="button" className="ph-name" aria-label={`${name}. ${note[0]}. Canvas options`} aria-haspopup="dialog" onClick={open("name")}>
        <span><strong>{name}</strong><PhIcon name="down" size={16} /></span>
        <small className={note[1] ? `is-${note[1]}` : ""}>{note[1] && <i aria-hidden="true" />}{note[0]}</small>
      </button>
      <button type="button" className={`ph-icon desktop-app-ai-trigger${aiOpen ? " is-open" : ""}`} aria-label="AI Assistant" aria-expanded={Boolean(aiOpen)} onClick={onAi}><PhIcon name="spark" size={23} /></button>
      <button type="button" className="ph-share" aria-label="Share" aria-haspopup="dialog" onClick={open("share")}>{share.session ? "Live" : "Share"}</button>
      <button type="button" className="ph-icon" aria-label="View and more" aria-haspopup="dialog" onClick={open("more")}><PhIcon name="dots" size={23} /></button>
      {sheet === "name" && <NameSheet {...details} name={name} tabs={tabs} activeId={activeId} onSelect={onSelect} onCloseTab={onCloseTab} onClose={close} onNew={() => setSheet("new")} />}
      {sheet === "new" && <PhoneSheet title="New canvas" onClose={close}><CreateChoices onChoose={(mode) => { close(); onChoose(mode); }} /></PhoneSheet>}
      {sheet === "share" && <ShareSheet {...share} onClose={close} />}
      {sheet === "more" && <MoreSheet {...more} onClose={close} />}
    </header>
  );
}

/** The drawing as a picture; a tab that is no drawing makes its own. */
export const downloadPicture = (api, name, onFailed) => { if (offerExport("png")) Promise.resolve(downloadSceneImage({ api, format: "png", name })).catch((error) => onFailed?.(error)); };
export { NOTION_PUBLISH_EVENT };
