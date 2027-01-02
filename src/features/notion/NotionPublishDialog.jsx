import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import NotionSavePanel from "./NotionSavePanel.jsx";
import NotionDestinationField from "./NotionDestinationField.jsx";
import NotionCanvasSelector from "./NotionCanvasSelector.jsx";
import NotionImageWarnings from "./NotionImageWarnings.jsx";
import NotionPublishProgress from "./NotionPublishProgress.jsx";
import NotionPublishingHistory from "./NotionPublishingHistory.jsx";
import { notionClient, rememberPublishedDocument } from "./notionClient.js";
import {
  DEFAULT_IMAGE_LIMIT_BYTES, buildSnapshotMarkdown, canvasEditUrl, collectCanvasCandidates, dataUriToBytes, documentIdentity,
  extractDataImages, formatBytes, newIdempotencyKey, safeFilename,
} from "./notionSnapshot.js";
import { notesToMarkdown } from "./notionTabContent.js";
import { autoCuts, isBigCanvas, loadCuts, outsideCuts, saveCuts } from "./canvasCuts.js";
import { dividedContent } from "./cutPictures.js";
import CanvasCutEditor from "./CanvasCutEditor.jsx";
import NotionDivideChoice from "./NotionDivideChoice.jsx";
import { getLinkHost } from "../links/linkBridge.js";
import { pictureForEmbed, renderTabSvg, svgToFittingPicture } from "../links/diagramPicture.js";
import { getWorkspaceTabMode } from "../workspace/WorkspaceModeIcon.jsx";
import { pageTitleOf } from "./notionTitles.js";

const PENDING_KEY = "sketchizi.notion.pendingPublish";
const PREFS_KEY = "sketchizi.notion.savePrefs";

/** Remembers which document to reopen the dialog for after a Notion OAuth round trip. */
export function rememberPendingPublish(tabId, jobId = "") {
  try { window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ tabId, jobId, at: Date.now() })); } catch { /* ignore */ }
}

/** The pending publish for this tab, consumed once (valid for 30 minutes). */
export function takePendingPublish(tabId) {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const pending = JSON.parse(raw);
    if (pending?.tabId !== tabId) return null;
    window.sessionStorage.removeItem(PENDING_KEY);
    return Date.now() - (pending.at || 0) < 30 * 60 * 1000 ? pending : null;
  } catch { return null; }
}

function readPrefs() {
  try { return { includeLink: true, ...JSON.parse(window.localStorage.getItem(PREFS_KEY) || "{}") }; } catch { return { includeLink: true }; }
}
function writePrefs(prefs) {
  try { window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* ignore */ }
}

const FormatIcon = {
  image: <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true"><rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1.5" /><circle cx="7.25" cy="8" r="1.4" /><path d="m3 14 4.25-3.75 3 2.5 2.75-2.25L17 13.5" /></svg>,
  blocks: <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M5.5 2.75h6.25L15.5 6.5v10a.75.75 0 0 1-.75.75h-9.25a.75.75 0 0 1-.75-.75v-13a.75.75 0 0 1 .75-.75Z" /><path d="M11.5 2.75V6.5h4M7.5 10h5M7.5 12.75h5M7.5 15.25h3" /></svg>,
};
const PropIcon = {
  source: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true"><rect x="2.75" y="3" width="5.5" height="4.5" rx="1" /><rect x="11.75" y="12.5" width="5.5" height="4.5" rx="1" /><path d="M8.25 5.25h2.5a1.5 1.5 0 0 1 1.5 1.5v5.75" /></svg>,
  pictures: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true"><rect x="2.75" y="3.75" width="14.5" height="12.5" rx="1.5" /><path d="m3 14 4.25-3.75 3 2.5 2.75-2.25L17 13.5" /></svg>,
  size: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><path d="M10 3v10M6 9.5 10 13.5l4-4M4 16.5h12" /></svg>,
  time: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="M10 6v4.25l2.75 1.75" /></svg>,
  history: <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 10a6.5 6.5 0 1 0 1.9-4.6L3.5 7.25" /><path d="M3.5 3.75v3.5H7M10 6.5v3.75l2.5 1.5" /></svg>,
  chevron: <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5.5 12 4.5-4.5 4.5 4.5" /></svg>,
};

/**
 * Save to Notion — one Notion-styled panel under the top-bar button.
 *
 * Format (picture of each canvas, or its notes / the document as Notion blocks) → destination (breadcrumb + search;
 * "Create new page in Notion" on creates a page inside the chosen one, off adds Sketchizi's section to it; linked
 * pages update in place) → title → Save. The content is captured when the panel opens. Drawings are made to
 * fit the size limit; an image that is still over it needs an explicit "continue without", nothing is dropped silently. Publishing is a durable
 * server job; its progress, retry/resume and reconnect are shown in the same panel.
 */
export default function NotionPublishDialog({ tabId, title, getMarkdown, getContent = null, getCanvasApi = null, isDarkTheme = true, storageMode = "local", onClose, onCopyFallback = null, resume = null }) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const host = getLinkHost();
  const tab = host?.getTabs?.().find((t) => t.id === tabId) || { id: tabId };
  const identity = useMemo(() => documentIdentity(tab, { storageMode, origin }), [tab, storageMode, origin]);
  // The tab's current name is what people see and rename; a Markdown document's own title can lag behind it.
  const sourceTitle = String(tab?.name || "").trim() || String(title || "").trim() || "Untitled";

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState(resume?.jobId ? "progress" : "compose");
  const [message, setMessage] = useState(resume?.message || null);
  const [targets, setTargets] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [destination, setDestination] = useState({ mode: "", target: null, page: null });
  const [capture, setCapture] = useState(null);
  const [format, setFormat] = useState("");
  const [selected, setSelected] = useState(new Set());
  const [exports, setExports] = useState(new Map());
  const [acceptOversized, setAcceptOversized] = useState(false);
  const [pageTitle, setPageTitle] = useState(sourceTitle);
  const [prefs, setPrefs] = useState(readPrefs);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [picturesOpen, setPicturesOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [thumbUrl, setThumbUrl] = useState("");
  const [jobId, setJobId] = useState(resume?.jobId || "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  // A big canvas goes out as one picture or in small ones: { source, small, cuts, own } (null: there is no such choice).
  const [division, setDivision] = useState(null);
  const [adjusting, setAdjusting] = useState(false);
  const urlsRef = useRef([]);
  const captureRound = useRef(0);
  const startedExports = useRef(new Set());

  const limit = status?.imageWarningLimitBytes || DEFAULT_IMAGE_LIMIT_BYTES;
  const connected = Boolean(status?.connected);

  useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const blobUrlsRef = useRef(new WeakMap());
  const objectUrl = (blob) => {
    const known = blobUrlsRef.current.get(blob);
    if (known) return known;
    const u = URL.createObjectURL(blob);
    urlsRef.current.push(u);
    blobUrlsRef.current.set(blob, u);
    return u;
  };

  const updatePrefs = (patch) => setPrefs((current) => { const next = { ...current, ...patch }; writePrefs(next); return next; });

  const loadTargets = useCallback(async () => {
    if (!identity.documentId) return;
    try { setTargets(await notionClient.targets(identity.documentId)); } catch (e) { setError(e.message); }
  }, [identity.documentId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const next = await notionClient.status();
        if (cancelled) return;
        setStatus(next);
        if (next.connected) await loadTargets();
      } catch (e) {
        if (!cancelled) setError(e.code === "unauthorized" ? "Sign in to Sketchizi to save to Notion." : e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [loadTargets]);

  // A page this document was published to before is the default: saving again updates it.
  useEffect(() => {
    if (destination.mode || !targets.length) return;
    const first = targets.find((t) => t.available);
    if (first) setDestination({ mode: "target", target: first, page: null });
  }, [targets, destination.mode]);

  const startConnect = (jobToResume = "") => {
    rememberPendingPublish(tabId, jobToResume);
    const url = new URL(window.location.href);
    for (const key of ["notionConnected", "notionError", "notionSettings"]) url.searchParams.delete(key);
    url.searchParams.set("sketchiziTab", tabId);
    notionClient.connect(url.pathname + url.search + url.hash).catch((e) => setError(e.message));
  };

  /* ---------------------------------------------------------------- content capture */

  const exportCanvas = useCallback(async (candidate) => {
    try {
      if (candidate.picture) {
        const made = await candidate.picture(limit);
        return made ? { status: "ok", ...made, bytes: made.blob.size } : { status: "unavailable", bytes: 0 };
      }
      let svg = "";
      if (candidate.render) svg = (await candidate.render()) || "";
      else if (candidate.kind === "embed") svg = (await pictureForEmbed(candidate.code, getLinkHost()))?.svg || "";
      else if (candidate.tab) svg = await renderTabSvg(candidate.tab);
      if (!svg || !svg.startsWith("<svg")) return { status: "unavailable", bytes: 0 };
      const picture = await svgToFittingPicture(svg, { limit });
      if (!picture) return { status: "unavailable", bytes: 0 };
      return { status: "ok", blob: picture.blob, bytes: picture.blob.size, scale: picture.scale };
    } catch {
      return { status: "unavailable", bytes: 0 };
    }
  }, [limit]);

  const ensureExported = useCallback(async (candidates) => {
    const round = captureRound.current;
    for (const candidate of candidates) {
      if (round !== captureRound.current) return; // captured again: these are pictures of an older drawing
      if (startedExports.current.has(candidate.key)) continue;
      startedExports.current.add(candidate.key);
      const result = await exportCanvas(candidate);
      if (round !== captureRound.current) return;
      setExports((current) => { const next = new Map(current); next.set(candidate.key, result); return next; });
    }
  }, [exportCanvas]);

  const showDivided = useCallback((next) => {
    const content = next.small ? { ...next.plain, ...dividedContent(next.source, next.cuts) } : next.plain;
    setCapture(content);
    setSelected(new Set(content.candidates.map((c) => c.key)));
    setAcceptOversized(false);
    ensureExported(content.candidates);
  }, [ensureExported]);
  const changeDivision = (patch) => { const next = { ...division, ...patch }; setDivision(next); showDivided(next); };

  const captureContent = useCallback(() => {
    // Markdown tabs pass their text; other tabs pass ready-made content (see notionTabContent.js).
    const content = getContent ? getContent() : null;
    const markdown = content ? String(content.markdown || "") : String(getMarkdown?.() ?? "");
    const tabs = getLinkHost()?.getTabs?.() || [];
    const candidates = content ? content.candidates || [] : collectCanvasCandidates(markdown, tabs, { markdownTabId: tabId, getMode: getWorkspaceTabMode });
    const kind = !content ? "markdown" : candidates.length ? "canvas" : "text";
    const images = kind === "markdown"
      ? extractDataImages(markdown).map((img, i) => ({ ...img, key: `img-${i + 1}`, label: img.alt ? `Picture “${img.alt}”` : `Picture ${i + 1}` }))
      : [];
    const initial = new Set(candidates.filter((c) => c.defaultSelected).map((c) => c.key));
    // A canvas tab with nothing drawn yields no pictures and no text; say so instead of offering to save a blank page.
    const empty = Boolean(content) && !candidates.length && !markdown.trim() && !(content.notes || []).length;
    const plain = { kind, markdown, notes: content?.notes || [], candidates, images, empty, capturedAt: new Date() };
    captureRound.current += 1;
    startedExports.current = new Set();
    setFormat((current) => current || (kind === "canvas" ? "image" : "blocks"));
    setExports(new Map());
    const source = content?.divide;
    const last = source ? loadCuts(identity.documentId) : null;
    const offered = source && (last?.small || isBigCanvas(source.elements)) ? last?.cuts || autoCuts(source.elements) : [];
    if (offered.length > 1) {
      const next = { source, plain, small: last ? last.small : true, cuts: offered, own: Boolean(last?.cuts) };
      setDivision(next);
      showDivided(next);
      return;
    }
    setDivision(null);
    setCapture(plain);
    setSelected(initial);
    setAcceptOversized(false);
    ensureExported(candidates.filter((c) => initial.has(c.key)));
  }, [getContent, getMarkdown, tabId, ensureExported, identity.documentId, showDivided]);

  useEffect(() => {
    if (connected && identity.documentId && !capture && phase === "compose") captureContent();
  }, [connected, identity.documentId, capture, phase, captureContent]);

  // Thumbnail beside the page title: the first selected picture, as Notion would show it.
  useEffect(() => {
    if (!capture) return;
    const first = capture.candidates.find((c) => selected.has(c.key) && exports.get(c.key)?.status === "ok");
    setThumbUrl(first ? objectUrl(exports.get(first.key).blob) : "");
  }, [capture, selected, exports]); // eslint-disable-line react-hooks/exhaustive-deps

  const formats = useMemo(() => {
    const kind = capture?.kind;
    return [
      { id: "image", label: "High-Res Image Embed", note: "Embed static visual canvas snapshot",
        available: kind === "canvas", reason: kind === "canvas" ? "" : "Available for canvases" },
      { id: "blocks", label: "Export as Notion Page Blocks", note: kind === "canvas" ? "Convert canvas notes to Notion blocks" : "Convert markdown to Notion blocks",
        available: kind !== "canvas" || (capture?.notes?.length || 0) > 0, reason: "This canvas has no text notes" },
    ];
  }, [capture]);

  // Only formats that can actually be used are offered, and the picker disappears when there is no real choice
  // (a plain Markdown document can only be exported as page blocks).
  const visibleFormats = formats.filter((f) => f.available);

  // Pictures go out with the image format, and with a Markdown document (its embedded diagrams stay in place).
  const usesPictures = capture && (capture.kind === "markdown" || (capture.kind === "canvas" && format === "image"));

  const toggleCanvas = (key) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
    if (!exports.has(key)) {
      const candidate = capture?.candidates.find((c) => c.key === key);
      if (candidate) ensureExported([candidate]);
    }
  };

  const setAllCanvases = (on) => {
    const all = capture?.candidates || [];
    setSelected(on ? new Set(all.map((c) => c.key)) : new Set());
    if (on) ensureExported(all.filter((c) => !exports.has(c.key)));
  };

  const report = useMemo(() => {
    if (!capture || !usesPictures) return { oversized: [], unsupported: [], totalBytes: 0, pending: false };
    const oversized = [];
    let totalBytes = 0;
    let pending = false;
    for (const c of capture.candidates) {
      if (!selected.has(c.key)) continue;
      const e = exports.get(c.key);
      if (!e) { pending = true; continue; }
      if (e.bytes > limit) oversized.push({ key: c.key, label: `Diagram “${c.name}”`, bytes: e.bytes });
      else totalBytes += e.bytes;
    }
    const unsupported = [];
    for (const img of capture.images) {
      if (!img.publishable) unsupported.push(img);
      else if (img.bytes > limit) oversized.push({ key: img.key, label: img.label, bytes: img.bytes });
      else totalBytes += img.bytes;
    }
    return { oversized, unsupported, totalBytes, pending };
  }, [capture, usesPictures, selected, exports, limit]);

  /* ---------------------------------------------------------------- save = snapshot + publish */

  const destinationPayload = () => {
    if (destination.mode === "target") return { mode: "UPDATE", targetId: destination.target.id };
    if (destination.mode === "existing") return { mode: "UPDATE", notionPageId: destination.page.id };
    return { mode: "CREATE", parentPageId: destination.page.id };
  };

  const snapshotMarkdown = () => {
    if (capture.kind === "canvas" && format === "blocks") return notesToMarkdown(capture.notes);
    return capture.markdown;
  };

  const save = async () => {
    if (!capture) return;
    setError("");
    try {
      setBusy(usesPictures && capture.candidates.some((c) => selected.has(c.key)) ? "Uploading pictures…" : "Preparing…");
      const canvasKeyForCode = new Map();
      const canvases = [];
      const imageAssetIds = [];
      const imageSrcForUri = new Map();
      for (const c of capture.candidates) {
        if (c.kind === "embed") canvasKeyForCode.set(c.code, c.key);
        const exported = exports.get(c.key);
        const editTab = c.tab || null;
        const editUrl = prefs.includeLink && !c.noLink ? (editTab ? canvasEditUrl(editTab, { storageMode, origin }) : identity.editUrl) : undefined;
        const base = { canvasId: c.key, name: c.name, order: c.order, ...(editUrl ? { editUrl } : {}) };
        if (!usesPictures || !selected.has(c.key)) { canvases.push({ ...base, status: "NOT_SELECTED" }); continue; }
        if (!exported || exported.status !== "ok") { canvases.push({ ...base, status: "UNAVAILABLE" }); continue; }
        if (exported.bytes > limit) { canvases.push({ ...base, status: "EXCLUDED_OVERSIZED", bytes: exported.bytes }); continue; }
        const uploaded = await notionClient.uploadAsset(exported.blob, safeFilename(c.name, exported.blob.type === "image/webp" ? "webp" : "png"));
        canvases.push({ ...base, status: "INCLUDED", assetId: uploaded.assetId, bytes: exported.bytes });
      }
      for (const img of capture.images) {
        if (!img.publishable) { imageSrcForUri.set(img.uri, `sketchizi-unsupported:${img.mime}`); continue; }
        if (img.bytes > limit) { imageSrcForUri.set(img.uri, `sketchizi-omitted:${img.bytes}`); continue; }
        const blob = new Blob([dataUriToBytes(img.uri)], { type: img.mime });
        const uploaded = await notionClient.uploadAsset(blob, safeFilename(img.alt || "picture", img.mime.split("/")[1] === "jpeg" ? "jpg" : img.mime.split("/")[1]));
        imageSrcForUri.set(img.uri, `sketchizi-asset:${uploaded.assetId}`);
        imageAssetIds.push(uploaded.assetId);
      }
      setBusy("Saving to Notion…");
      const tabs = getLinkHost()?.getTabs?.() || [];
      const markdown = buildSnapshotMarkdown(snapshotMarkdown(), {
        canvasKeyForCode, imageSrcForUri,
        linkForTab: (linkedTabId) => {
          if (!prefs.includeLink) return "";
          const linked = tabs.find((t) => t.id === linkedTabId);
          return linked ? canvasEditUrl(linked, { storageMode, origin }) : "";
        },
      });
      const stored = await notionClient.createSnapshot({
        documentId: identity.documentId,
        documentUpdatedAt: capture.capturedAt.toISOString(),
        title: pageTitle.trim() || sourceTitle,
        markdown,
        documentEditUrl: identity.editUrl,
        canvases,
        imageAssetIds,
      });
      if (division) saveCuts(identity.documentId, { small: division.small, cuts: division.own ? division.cuts : null });
      const job = await notionClient.publish({ snapshotId: stored.snapshotId, destination: destinationPayload(), idempotencyKey: newIdempotencyKey() });
      rememberPublishedDocument(identity.documentId);
      setJobId(job.jobId);
      setPhase("progress");
    } catch (e) {
      setError(e.message);
      if (e.code === "publish_in_progress" && e.details?.jobId) { setJobId(e.details.jobId); setPhase("progress"); }
    } finally {
      setBusy("");
    }
  };

  const onFinished = useCallback((job) => {
    loadTargets();
    setRefreshKey((k) => k + 1);
    // Notion is never opened automatically: the progress panel asks first (see OpenInNotionPrompt).
  }, [loadTargets]);

  const saveAgain = () => { setPhase("compose"); setJobId(""); setMessage(null); setCapture(null); loadTargets(); };

  /* ---------------------------------------------------------------- render */

  const destinationReady = (destination.mode === "target" && destination.target) || ((destination.mode === "create" || destination.mode === "existing") && destination.page);
  const formatReady = formats.find((f) => f.id === format)?.available;
  const canSave = capture && !capture.empty && destinationReady && formatReady && !report.pending && (report.oversized.length === 0 || acceptOversized) && !busy;
  const destinationHint = destination.mode === "target" ? "Updates the Sketchizi section of this linked page. Anything else on the page stays as it is."
    : destination.mode === "existing" && destination.page ? `Adds a Sketchizi section to the end of “${destination.page.title || "Untitled"}”. Its content is kept.`
    : destination.mode === "create" && destination.page ? `Creates a new page inside “${destination.page.title || "Untitled"}”.`
    : "Choose the Notion page to save into. Only pages shared with Sketchizi are listed.";

  const canvasApi = adjusting && division ? getCanvasApi?.() : null;
  if (canvasApi) {
    return <CanvasCutEditor api={canvasApi} elements={division.source.elements} cuts={division.cuts} onCancel={() => setAdjusting(false)}
      onDone={(cuts) => { setAdjusting(false); changeDivision({ small: true, cuts, own: cuts !== division.cuts || division.own }); }} />;
  }

  const subtitle = loading ? <span>Checking your Notion connection…</span>
    : connected ? (
      <span>
        Connected to Workspace: {status.workspaceName || "Notion workspace"}
        {status.accountEmail || status.ownerEmail ? <> · Account: {status.accountEmail || status.ownerEmail}</> : null}{" "}
        <button type="button" className="nsv-switch" onClick={() => startConnect()}>[Switch]</button>
      </span>
    )
    : status?.needsReconnect ? <span>Reconnect needed{status.workspaceName ? ` · ${status.workspaceName}` : ""}</span>
    : <span>Not connected</span>;

  let body;
  let footer;
  if (loading) {
    body = <div className="nsv-muted nsv-pad">Checking your Notion connection…</div>;
    footer = <><button type="button" className="nsv-btn" onClick={onClose}>Cancel</button><span className="nsv-spacer" /></>;
  } else if (!identity.documentId) {
    body = <div className="nsv-alert is-error">This document cannot be saved to Notion yet. Save it first, then try again.</div>;
    footer = <><span className="nsv-spacer" /><button type="button" className="nsv-btn" onClick={onClose}>Close</button></>;
  } else if (!connected && phase !== "progress") {
    body = (
      <>
        {error && <div className="nsv-alert is-error">{error}</div>}
        {status?.configured ? (
          <div className="nsv-connect">
            <p><strong>Connect your Notion workspace</strong></p>
            <p className="nsv-muted">Save this {capture?.kind === "markdown" ? "document" : "board"} to a Notion page and update it later. In Notion’s authorization screen,
              choose the pages Sketchizi may save into. Your Notion token stays on the Sketchizi server.</p>
          </div>
        ) : status && <div className="nsv-alert">The Notion integration is not configured on this Sketchizi server.</div>}
        {onCopyFallback && <button type="button" className="nsv-textbtn" onClick={() => { onCopyFallback(); onClose(); }}>Copy for pasting into Notion instead</button>}
      </>
    );
    footer = (
      <>
        <button type="button" className="nsv-btn" onClick={onClose}>Cancel</button>
        <span className="nsv-spacer" />
        {status?.configured && <button type="button" className="nsv-btn nsv-btn-primary" onClick={() => startConnect()}>{status?.needsReconnect ? "Reconnect Notion" : "Connect Notion"}</button>}
      </>
    );
  } else if (phase === "compose") {
    const pictureCount = capture?.candidates.length || 0;
    body = (
      <>
        {message && <div className={`nsv-alert is-${message.kind === "ok" ? "ok" : "error"}`}>{message.text}</div>}
        {capture?.empty && <div className="nsv-alert is-error" role="alert">This canvas is empty, so there is nothing to save yet. Draw or write something on it, then open Save to Notion again.</div>}

        {visibleFormats.length > 1 && (
        <div className="nsv-formats" role="radiogroup" aria-label="Format" style={{ "--nsv-cols": visibleFormats.length }}>
          {visibleFormats.map((f) => (
            <label key={f.id} className={`nsv-format${format === f.id ? " is-selected" : ""}${f.available ? "" : " is-disabled"}`} title={f.available ? "" : f.reason}>
              <input type="radio" name="nsv-format" value={f.id} checked={format === f.id} disabled={!f.available} onChange={() => setFormat(f.id)} />
              <span className="nsv-format-icon">{FormatIcon[f.id]}</span>
              <span className="nsv-format-text">
                <span className="nsv-format-label">{f.label}</span>
                <span className="nsv-format-note">{f.available ? f.note : f.reason}</span>
              </span>
            </label>
          ))}
        </div>
        )}

        {division && format === "image" && capture && (
          <NotionDivideChoice division={division} outside={outsideCuts(division.cuts, division.source.elements)}
            withoutDrawing={division.small && exports.get(capture.candidates.find((c) => c.isMap)?.key)?.drawing === false}
            onChoose={(small) => { if (small !== division.small) changeDivision({ small }); }} onAdjust={getCanvasApi ? () => setAdjusting(true) : null} />
        )}

        <section className="nsv-field">
          <h3 className="nsv-label">Save Destination</h3>
          <NotionDestinationField destination={destination} targets={targets} workspaceName={status?.workspaceName || ""} onChange={setDestination} />
          <p className="nsv-hint">{destinationHint}</p>
        </section>

        <section className="nsv-field">
          <h3 className="nsv-label" id="nsv-title-label">Page Title</h3>
          <div className="nsv-titlebox">
            <span className={`nsv-thumb${thumbUrl ? "" : " is-empty"}`} aria-hidden="true">{thumbUrl ? <img src={thumbUrl} alt="" /> : FormatIcon[format === "image" ? "image" : "blocks"]}</span>
            <input className="nsv-titleinput" aria-labelledby="nsv-title-label" value={pageTitle} onChange={(event) => setPageTitle(event.target.value)}
              onBlur={() => { if (!pageTitle.trim()) setPageTitle(sourceTitle); }} placeholder={sourceTitle} maxLength={200} spellCheck />
            {pageTitle.trim() !== sourceTitle ? (
              <button type="button" className="nsv-titlereset" onClick={() => setPageTitle(sourceTitle)} title={`Use the tab name “${sourceTitle}”`}>Reset</button>
            ) : <span className="nsv-titlepen" aria-hidden="true" title="Click to rename"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12.75 4.25 15.75 7.25 7.5 15.5H4.5v-3Z" /><path d="m11 6 3 3" /></svg></span>}
          </div>
        </section>

        {destination.mode === "target" && pageTitleOf(destination.target, "") && pageTitleOf(destination.target, "") !== (pageTitle.trim() || sourceTitle) && (
          <p className="nsv-hint nsv-title-note">Currently “{pageTitleOf(destination.target, "")}” in Notion.</p>
        )}

        <section className="nsv-props">
          <button type="button" className="nsv-props-head" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((v) => !v)}>
            <span>Details</span><span className={`nsv-props-chevron${detailsOpen ? "" : " is-closed"}`}>{PropIcon.chevron}</span>
          </button>
          {detailsOpen && capture && (
            <dl className="nsv-proplist">
              <div><dt>{PropIcon.source}Source</dt><dd>{sourceTitle}</dd></div>
              {usesPictures && pictureCount > 0 && (
                <div>
                  <dt>{PropIcon.pictures}Pictures</dt>
                  <dd>
                    <button type="button" className="nsv-chip is-button" aria-expanded={picturesOpen} onClick={() => setPicturesOpen((v) => !v)}>
                      {selected.size} of {pictureCount} {division?.small ? "images" : pictureCount === 1 ? "canvas" : "canvases"}
                    </button>
                    {report.pending && <span className="nsv-muted"> Rendering…</span>}
                  </dd>
                </div>
              )}
              {picturesOpen && usesPictures && (
                <div className="nsv-prop-wide">
                  <NotionCanvasSelector canvases={capture.candidates} selected={selected} exports={exports} limitBytes={limit} onToggle={toggleCanvas} onSetAll={setAllCanvases} />
                </div>
              )}
              {usesPictures && <div><dt>{PropIcon.size}Upload size</dt><dd>{report.pending && !report.totalBytes ? "Measuring…" : formatBytes(report.totalBytes)} <span className="nsv-muted">· up to {formatBytes(limit)} per image{capture.candidates.some((c) => selected.has(c.key) && exports.get(c.key)?.scale < 2) ? ", drawn a little smaller to fit" : ""}</span></dd></div>}
              {!usesPictures && capture.kind === "canvas" && <div><dt>{PropIcon.pictures}Notes</dt><dd>{capture.notes.length} text {capture.notes.length === 1 ? "block" : "blocks"}</dd></div>}
              <div><dt>{PropIcon.time}Captured</dt><dd>{capture.capturedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} <button type="button" className="nsv-textbtn" onClick={captureContent}>Capture again</button></dd></div>
              <div>
                <dt>{PropIcon.history}History</dt>
                <dd><button type="button" className="nsv-textbtn" aria-expanded={historyOpen} onClick={() => setHistoryOpen((v) => !v)}>{historyOpen ? "Hide" : "Show"} publishing history</button></dd>
              </div>
              {historyOpen && <div className="nsv-prop-wide"><NotionPublishingHistory documentId={identity.documentId} refreshKey={refreshKey} /></div>}
            </dl>
          )}
        </section>

        <NotionImageWarnings oversized={report.oversized} unsupported={report.unsupported} limitBytes={limit} accepted={acceptOversized} onAcceptChange={setAcceptOversized} />

        <div className="nsv-checks">
          <label className="nsv-check"><input type="checkbox" checked={prefs.includeLink} onChange={(event) => updatePrefs({ includeLink: event.target.checked })} /><span>Include link back to Sketchizi canvas</span></label>
        </div>
        {error && <div className="nsv-alert is-error" role="alert">{error}</div>}
      </>
    );
    footer = (
      <>
        <button type="button" className="nsv-btn" onClick={onClose} disabled={Boolean(busy)}>Cancel</button>
        <span className="nsv-spacer" />
        {(busy || report.pending) && <span className="nsv-spinner" role="status" aria-label={busy || "Rendering pictures…"} title={busy || "Rendering pictures…"} />}
        <button type="button" className="nsv-btn nsv-btn-primary" onClick={save} disabled={!canSave}>
          <span className="nsv-mark is-small" aria-hidden="true" />{busy ? busy : "Save to Notion"}
        </button>
      </>
    );
  } else {
    body = (
      <>
        {message && <div className={`nsv-alert is-${message.kind === "ok" ? "ok" : "error"}`}>{message.text}</div>}
        {jobId ? <NotionPublishProgress jobId={jobId} onFinished={onFinished} onReconnect={(job) => startConnect(job.jobId)} /> : <div className="nsv-muted">Nothing is being saved.</div>}
        <p className="nsv-hint">You can close this panel: saving continues on the Sketchizi server. Open Save to Notion again to see its status.</p>
      </>
    );
    footer = (
      <>
        <button type="button" className="nsv-btn" onClick={saveAgain}>Save again</button>
        <span className="nsv-spacer" />
        <button type="button" className="nsv-btn nsv-btn-primary" onClick={onClose}>Done</button>
      </>
    );
  }

  const footnote = phase === "compose" && connected
    ? `Saved items appear in ${destination.mode === "target" ? `“${pageTitleOf(destination.target, "your linked page")}”` : destination.page ? `“${destination.page.title || "Untitled"}”` : "the page you choose"} in Notion.`
    : null;
  return (
    <NotionSavePanel title="Save to Notion" subtitle={subtitle} onClose={onClose} isDarkTheme={isDarkTheme} footer={footer} footnote={footnote} labelId="notion-publish-title">
      {body}
    </NotionSavePanel>
  );
}
