import { Suspense, lazy, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAppearance } from "../../../features/navigation/appearanceContext.js";
import { WELCOME_CHOICES, choiceForTabMode } from "../../../features/workspace/welcomeChoices.js";
import { filterWelcomeGroups } from "../../../features/workspace/welcomeCatalog.js";
import { formatRelativeTime } from "../../../features/workspace/workspaceExport.js";
import { getWritingSettings, setGrammarEnabled, subscribeWritingSettings } from "../../../features/writing/writingSettings.js";
import { useSearchFiles } from "../../../hooks/useSearchFiles.js";
import { PathIcon, PhIcon, PhoneRow, PhoneSegment, PhoneSheet, PhoneSwitch, useSheet } from "./phoneParts.jsx";
import { useAccountState, useCloudFiles } from "./useCloudFiles.js";

const PhoneTasks = lazy(() => import("./PhoneTasks.jsx"));
const MAKER_URL = import.meta.env?.VITE_GITHUB_URL || "https://github.com/codebuffdev";
const KINDS = WELCOME_CHOICES.filter((choice) => !choice.fromFile), STUDIOS = WELCOME_CHOICES.filter((choice) => choice.fromFile);
const NOTES = { infinite: "Draw anything", thinking: "Collect ideas", "system-design": "Test under load", network: "Test the routes", todo: "Plan and track", markdown: "Write notes" };
const signIn = () => window.dispatchEvent(new CustomEvent("sketchizi:auth-required", { detail: { message: "Sign in to keep your files in the cloud and open them on any device.", returnTo: window.location.pathname + window.location.search + window.location.hash } }));
const KindIcon = ({ choice, size }) => <span className="ph-kind" data-canvas={choice.mode}>{choice.icon ? <PathIcon d={choice.icon} size={size} /> : <PhIcon name="files" size={size} />}</span>;

/** What can be made, from the first page, from + and from the name of the open canvas. */
export function CreateChoices({ onChoose }) {
  return <>
    <div className="ph-kinds">
      {KINDS.map((choice) => (
        <button key={choice.mode} type="button" className="ph-kind-card" data-canvas={choice.mode} aria-label={choice.label} onClick={() => onChoose(choice.mode)}>
          <PathIcon d={choice.icon} size={28} /><span><strong>{choice.label}</strong><small>{NOTES[choice.mode]}</small></span>
        </button>
      ))}
    </div>
    <h2>Turn a file into a diagram</h2>
    <div className="ph-chips">{STUDIOS.map((choice) => <button key={choice.mode} type="button" data-canvas={choice.mode} onClick={() => onChoose(choice.mode)}>{choice.label}</button>)}</div>
  </>;
}

export const NewCanvasSheet = ({ onClose, onChoose }) => <PhoneSheet title="New canvas" onClose={onClose}><CreateChoices onChoose={(mode) => { onClose(); onChoose(mode); }} /></PhoneSheet>;

const when = (at) => { const text = formatRelativeTime(at); return text ? text[0].toUpperCase() + text.slice(1) : ""; };

function SearchSheet({ files, onClose, onChoose }) {
  const [query, setQuery] = useState("");
  const word = query.trim().toLowerCase();
  const found = files.filter((file) => !word || file.name.toLowerCase().includes(word)).slice(0, word ? 20 : 5);
  const kinds = filterWelcomeGroups(WELCOME_CHOICES, { query }).flatMap((group) => group.choices);
  return (
    <PhoneSheet title="Search" onClose={onClose} tall>
      <input className="ph-input" autoFocus type="search" value={query} aria-label="Search files and canvas types" placeholder="Try flowchart, roadmap or SQL" autoComplete="off" spellCheck={false} onChange={(event) => setQuery(event.target.value)} />
      {found.map((file) => <PhoneRow key={file.id} art={<KindIcon choice={choiceForTabMode(file.tabMode)} />} label={file.name} hint={file.place === "cloud" ? "Cloud" : "This phone"} onClick={() => { onClose(); file.open(); }} />)}
      {found.length > 0 && kinds.length > 0 && <hr />}
      {kinds.map((choice) => <PhoneRow key={choice.mode} art={<KindIcon choice={choice} />} label={choice.fromFile ? choice.label : `New ${choice.label}`} hint={choice.fromFile ? "From a file" : ""} onClick={() => { onClose(); onChoose(choice.mode); }} />)}
      {!found.length && !kinds.length && <p className="ph-none" role="status">Nothing matches “{query.trim()}”. Try what you want to make, like “mindmap”.</p>}
    </PhoneSheet>
  );
}

function FilesPage({ phoneFiles, cloud, account, onDelete, onLocalFile, onNotion, onManage, onManageBrowser }) {
  const [place, setPlace] = useState("all");
  const [count, setCount] = useState(30);
  const files = useMemo(() => [...(place === "cloud" ? [] : phoneFiles), ...(place === "phone" ? [] : cloud.files)].sort((a, b) => Number(new Date(b.at || 0)) - Number(new Date(a.at || 0))), [place, phoneFiles, cloud.files]);
  const note = place === "phone" ? null
    : account === "out" ? <div className="ph-note"><p>Sign in to see the files you keep in the cloud.</p><button type="button" className="ph-plain" onClick={signIn}>Sign in</button></div>
      : cloud.status === "failed" ? <div className="ph-note" role="status"><p>The cloud did not answer.</p><button type="button" className="ph-plain" onClick={cloud.retry}>Try again</button></div>
        : cloud.status === "loading" ? <p className="ph-none" role="status">Looking in the cloud…</p> : null;
  return (
    <div className="ph-page">
      <h1>Files</h1>
      <PhoneSegment label="Where to look" value={place} options={[["all", "All"], ["phone", "This phone"], ["cloud", "Cloud"]]} onChange={setPlace} />
      <div className="ph-list" role="group" aria-label="Files">
        {files.slice(0, count).map((file) => (
          <PhoneRow key={file.id} art={<KindIcon choice={choiceForTabMode(file.tabMode)} />} label={file.name} note={[file.isOpen ? "Open now" : when(file.at), file.place].filter(Boolean).join(", ")} aria-label={file.name} onClick={file.open}>
            {file.closedId && <button type="button" className="ph-icon" aria-label={`Delete draft ${file.name}`} onClick={() => onDelete(file.closedId)}><PhIcon name="trash" size={20} /></button>}
          </PhoneRow>
        ))}
        {files.length > count && <button type="button" className="ph-link" onClick={() => setCount(count + 60)}>Show more</button>}
        {!files.length && !note && <p className="ph-none">No files here yet.</p>}
      </div>
      {note}
      <hr />
      <PhoneRow icon="files" label="Open from this phone" onClick={onLocalFile} />
      <PhoneRow icon="notion" label="Open a Notion page" onClick={onNotion} />
      <PhoneRow icon="browser" label="Saved on this phone" hint="Rename, delete" onClick={onManageBrowser} />
      <PhoneRow icon="cloud" label={account === "own" ? "Your database" : "Projects in the cloud"} onClick={account === "out" ? signIn : onManage} />
    </div>
  );
}

function YouPage({ account, dev, onDevMode, onManage }) {
  const look = useAppearance() || {};
  const grammar = useSyncExternalStore(subscribeWritingSettings, getWritingSettings);
  return (
    <div className="ph-page">
      <h1>You</h1>
      <h2>Theme</h2>
      <PhoneSegment label="Theme" value={look.themeMode} options={[["light", "Light"], ["dark", "Dark"], ["system", "System"]]} onChange={look.setThemeMode} />
      <div className="ph-list">
        <PhoneRow icon="cloud" label="Sketchizi cloud" hint={{ in: "Signed in", out: "Sign in", own: "Not in use" }[account] || ""} onClick={account === "out" ? signIn : onManage} />
        <PhoneRow icon="code" label="Dev mode" hint={dev.connected ? "On" : "Own database"} aria-label="Developer Mode" onClick={onDevMode} />
        <PhoneSwitch label="Check my grammar" note={grammar.enabled && grammar.status === "failed" ? "Could not load. It tries again while you write." : ""} on={grammar.enabled} onChange={setGrammarEnabled} />
        <PhoneRow icon="help" label="Guides" href="/resources/" />
        <PhoneRow icon="star" label="Write a review" href="/reviews" />
        <PhoneRow icon="people" label="Connect with the maker" href={MAKER_URL} target="_blank" rel="noreferrer noopener" />
      </div>
      <p className="ph-none">Big drawings are easier on a computer. Everything you save in the cloud is there too.</p>
    </div>
  );
}

const PAGES = [["home", "Home"], ["files", "Files"], ["new", "New canvas"], ["tasks", "Tasks"], ["you", "You"]];

/** The first page on phones, with the files, the tasks and the settings of the app behind the bar at the bottom. */
export default function PhoneHome({ page, onPage, tabs, activeTabId, closedTabs, searchRef, dev, account, isDarkTheme, onSelectTab, onReopen, onOpenBrowserFile, onOpenCloudFile, onDelete, onFailed, onChoose, onLocalFile, onNotion, onManage, onManageBrowser, onDevMode, onPlanner }) {
  const [sheet, setSheet, closeSheet] = useSheet();
  const scrollRef = useRef(null);
  const signedIn = useAccountState();
  const cloud = useCloudFiles(signedIn !== "out" && signedIn !== "checking");
  const [opening, setOpening] = useState("");
  const local = useSearchFiles({ open: true, openTabs: tabs, selectTab: onSelectTab, closedTabs, reopenClosedTab: onReopen, openBrowserFile: onOpenBrowserFile, onFailed });
  useEffect(() => { scrollRef.current?.scrollTo?.(0, 0); }, [page]);

  const phoneFiles = useMemo(() => local.map((file) => ({ ...file, at: file.isOpen ? Date.now() - (file.id === `open-${activeTabId}` ? 0 : 1000) : file.at, place: "this phone" })), [local, activeTabId]);
  const cloudFiles = useMemo(() => cloud.files.map((file) => ({ ...file, place: "cloud", open: async () => {
    setOpening(file.name);
    try { if (await onOpenCloudFile(file.project, file.chapter) === false) onFailed?.(); } catch { onFailed?.(); } finally { setOpening(""); }
  } })), [cloud.files]); // eslint-disable-line react-hooks/exhaustive-deps
  const recent = useMemo(() => [...phoneFiles, ...cloudFiles].sort((a, b) => Number(new Date(b.at || 0)) - Number(new Date(a.at || 0))), [phoneFiles, cloudFiles]);
  const choose = (mode) => (mode === "todo" ? onPage("tasks") : onChoose(mode));

  return (
    <section className={`ph ph-home startup-canvas-chooser${isDarkTheme ? " is-dark" : ""}`} aria-label="Sketchizi home">
      <header className="ph-home-top">
        <img src="/sketchizi-icon.svg" alt="" width="32" height="32" /><strong>Sketchizi</strong>
        {dev.badge && <span className="ph-dev" role="status">{dev.badge}</span>}
        <div className="ph-account startup-canvas-auth">{account}</div>
      </header>
      <div className="ph-home-scroll" ref={scrollRef}>
        {page === "home" && (
          <div className="ph-page">
            {!recent.length && <h1 className="is-big">What would you like to create today?</h1>}
            <button type="button" className="ph-search" ref={searchRef} onClick={() => setSheet("search")}><PhIcon name="search" size={21} />Search or type what you need</button>
            {recent.length > 0 && <section aria-label="Continue">
              <h2>Continue</h2>
              <div className="ph-list">{recent.slice(0, 3).map((file) => <PhoneRow key={file.id} art={<KindIcon choice={choiceForTabMode(file.tabMode)} />} label={file.name} note={[when(file.at), file.place].filter(Boolean).join(", ")} aria-label={file.name} onClick={file.open} />)}</div>
            </section>}
            {recent.length > 0 && <h2>Create</h2>}
            <CreateChoices onChoose={choose} />
          </div>
        )}
        {page === "files" && <FilesPage phoneFiles={phoneFiles} cloud={{ ...cloud, files: cloudFiles }} account={signedIn} onDelete={onDelete} onLocalFile={onLocalFile} onNotion={onNotion} onManage={onManage} onManageBrowser={onManageBrowser} />}
        {page === "tasks" && <Suspense fallback={<div className="ph-page" aria-busy="true" />}><PhoneTasks isDarkTheme={isDarkTheme} onOpenPlanner={onPlanner} onOpenTab={onSelectTab} /></Suspense>}
        {page === "you" && <YouPage account={signedIn} dev={dev} onDevMode={onDevMode} onManage={onManage} />}
      </div>
      {opening && <p className="ph-opening" role="status">Opening {opening}…</p>}
      <nav className="ph-nav" aria-label="Sketchizi">
        {PAGES.map(([id, label]) => (id === "new"
          ? <button key={id} type="button" className="ph-new" aria-label={label} aria-haspopup="dialog" onClick={() => setSheet("new")}><PhIcon name="plus" size={26} /></button>
          : <button key={id} type="button" aria-current={page === id ? "page" : undefined} onClick={() => onPage(id)}><PhIcon name={id} size={23} /><span>{label}</span></button>))}
      </nav>
      {sheet === "new" && <NewCanvasSheet onClose={closeSheet} onChoose={choose} />}
      {sheet === "search" && <SearchSheet files={recent} onClose={closeSheet} onChoose={choose} />}
    </section>
  );
}
