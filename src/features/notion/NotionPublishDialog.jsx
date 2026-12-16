import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import NotionDialogShell from "./NotionDialogShell.jsx";
import NotionConnectionStatus from "./NotionConnectionStatus.jsx";
import NotionDestinationPicker from "./NotionDestinationPicker.jsx";
import NotionRoute from "./NotionRoute.jsx";
import NotionDestinationTabs from "./NotionDestinationTabs.jsx";
import NotionCanvasSelector from "./NotionCanvasSelector.jsx";
import NotionImageWarnings from "./NotionImageWarnings.jsx";
import NotionPublishPreview from "./NotionPublishPreview.jsx";
import NotionPublishProgress from "./NotionPublishProgress.jsx";
import NotionPublishedDestinations from "./NotionPublishedDestinations.jsx";
import NotionPublishingHistory from "./NotionPublishingHistory.jsx";
import { notionClient, rememberPublishedDocument } from "./notionClient.js";
import {
  DEFAULT_IMAGE_LIMIT_BYTES, buildSnapshotMarkdown, canvasEditUrl, collectCanvasCandidates, dataUriToBytes, documentIdentity,
  extractDataImages, formatBytes, newIdempotencyKey, safeFilename, utf8Bytes,
} from "./notionSnapshot.js";
import { getLinkHost } from "../links/linkBridge.js";
import { pictureForEmbed, renderTabSvg, svgToPngBlob } from "../links/diagramPicture.js";
import { getWorkspaceTabMode } from "../workspace/WorkspaceModeIcon.jsx";
import { pageTitleOf } from "./notionTitles.js";

const PENDING_KEY = "sketchizi.notion.pendingPublish";
const STEPS = [["destination", "Destination"], ["content", "Content"], ["preview", "Preview"], ["progress", "Publish"]];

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

/**
 * Markdown/Export → Write in Notion.
 *
 * 1. Destination: update a linked page, publish to an existing Notion page, or create a page under a chosen parent.
 * 2. Content: the document is captured once (later edits are not included); choose canvases; review sizes. Images
 *    over the limit need an explicit "continue without" — nothing is compressed or dropped silently.
 * 3. Preview: rendered from the snapshot the server stored, with compatibility warnings.
 * 4. Publish: a durable server job; progress, retry/resume and reconnect are handled here.
 */
export default function NotionPublishDialog({ tabId, title, getMarkdown, getContent = null, isDarkTheme = true, storageMode = "local", onClose, onCopyFallback = null, resume = null }) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const host = getLinkHost();
  const tab = host?.getTabs?.().find((t) => t.id === tabId) || { id: tabId };
  const identity = useMemo(() => documentIdentity(tab, { storageMode, origin }), [tab, storageMode, origin]);

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState(resume?.jobId ? "progress" : "destination");
  const [message, setMessage] = useState(resume?.message || null);
  const [targets, setTargets] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [destination, setDestination] = useState({ mode: "", target: null, page: null, parent: null });
  const [capture, setCapture] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [exports, setExports] = useState(new Map());
  const [acceptOversized, setAcceptOversized] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [assetUrls, setAssetUrls] = useState(new Map());
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [jobId, setJobId] = useState(resume?.jobId || "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const urlsRef = useRef([]);

  const limit = status?.imageWarningLimitBytes || DEFAULT_IMAGE_LIMIT_BYTES;

  useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);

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
        if (!cancelled) setError(e.code === "unauthorized" ? "Sign in to Sketchizi to publish to Notion." : e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [loadTargets]);

  // Default destination: the most recently published linked page.
  useEffect(() => {
    if (destination.mode || !targets.length) return;
    const first = targets.find((t) => t.available);
    if (first) setDestination({ mode: "target", target: first, page: null, parent: null });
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
      let svg = "";
      if (candidate.render) svg = (await candidate.render()) || "";
      else if (candidate.kind === "embed") svg = (await pictureForEmbed(candidate.code, getLinkHost()))?.svg || "";
      else if (candidate.tab) svg = await renderTabSvg(candidate.tab);
      if (!svg || !svg.startsWith("<svg")) return { status: "unavailable", bytes: 0 };
      const blob = await svgToPngBlob(svg, 2);
      if (!blob) return { status: "unavailable", bytes: 0 };
      return { status: "ok", blob, bytes: blob.size };
    } catch {
      return { status: "unavailable", bytes: 0 };
    }
  }, []);

  const ensureExported = useCallback(async (candidates) => {
    for (const candidate of candidates) {
      const result = await exportCanvas(candidate);
      setExports((current) => { const next = new Map(current); next.set(candidate.key, result); return next; });
    }
  }, [exportCanvas]);

  const startContent = () => {
    // Markdown tabs pass their text; other tabs pass ready-made content (see notionTabContent.js).
    const content = getContent ? getContent() : null;
    const markdown = content ? content.markdown : String(getMarkdown() ?? "");
    const tabs = getLinkHost()?.getTabs?.() || [];
    const candidates = content ? content.candidates : collectCanvasCandidates(markdown, tabs, { markdownTabId: tabId, getMode: getWorkspaceTabMode });
    const images = extractDataImages(markdown).map((img, i) => ({ ...img, key: `img-${i + 1}`, label: img.alt ? `Picture “${img.alt}”` : `Picture ${i + 1}` }));
    const initial = new Set(candidates.filter((c) => c.defaultSelected).map((c) => c.key));
    setCapture({ markdown, title: String(title || "Untitled"), capturedAt: new Date(), candidates, images });
    setSelected(initial);
    setExports(new Map());
    setAcceptOversized(false);
    setSnapshot(null);
    setPhase("content");
    ensureExported(candidates.filter((c) => initial.has(c.key)));
  };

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
    if (!capture) return { oversized: [], unsupported: [], totalBytes: 0, pending: false, docBytes: 0 };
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
    return { oversized, unsupported, totalBytes, pending, docBytes: utf8Bytes(capture.markdown.replace(/data:image\/[^)\s]+/g, "")) };
  }, [capture, selected, exports, limit]);

  /* ---------------------------------------------------------------- snapshot + preview */

  const buildPreview = async () => {
    if (!capture) return;
    setBusy("preview");
    setError("");
    try {
      const urls = new Map();
      const addUrl = (assetId, blob) => { const u = URL.createObjectURL(blob); urlsRef.current.push(u); urls.set(assetId, u); };
      const canvasKeyForCode = new Map();
      const canvases = [];
      for (const c of capture.candidates) {
        if (c.kind === "embed") canvasKeyForCode.set(c.code, c.key);
        const exported = exports.get(c.key);
        const editTab = c.tab || null;
        const editUrl = editTab ? canvasEditUrl(editTab, { storageMode, origin }) : identity.editUrl;
        if (!selected.has(c.key)) { canvases.push({ canvasId: c.key, name: c.name, order: c.order, status: "NOT_SELECTED", editUrl }); continue; }
        if (!exported || exported.status !== "ok") { canvases.push({ canvasId: c.key, name: c.name, order: c.order, status: "UNAVAILABLE", editUrl }); continue; }
        if (exported.bytes > limit) { canvases.push({ canvasId: c.key, name: c.name, order: c.order, status: "EXCLUDED_OVERSIZED", bytes: exported.bytes, editUrl }); continue; }
        const uploaded = await notionClient.uploadAsset(exported.blob, safeFilename(c.name));
        addUrl(uploaded.assetId, exported.blob);
        canvases.push({ canvasId: c.key, name: c.name, order: c.order, status: "INCLUDED", assetId: uploaded.assetId, editUrl, bytes: exported.bytes });
      }
      const imageSrcForUri = new Map();
      const imageAssetIds = [];
      for (const img of capture.images) {
        if (!img.publishable) { imageSrcForUri.set(img.uri, `sketchizi-unsupported:${img.mime}`); continue; }
        if (img.bytes > limit) { imageSrcForUri.set(img.uri, `sketchizi-omitted:${img.bytes}`); continue; }
        const blob = new Blob([dataUriToBytes(img.uri)], { type: img.mime });
        const uploaded = await notionClient.uploadAsset(blob, safeFilename(img.alt || "picture", img.mime.split("/")[1] === "jpeg" ? "jpg" : img.mime.split("/")[1]));
        addUrl(uploaded.assetId, blob);
        imageSrcForUri.set(img.uri, `sketchizi-asset:${uploaded.assetId}`);
        imageAssetIds.push(uploaded.assetId);
      }
      const tabs = getLinkHost()?.getTabs?.() || [];
      const markdown = buildSnapshotMarkdown(capture.markdown, {
        canvasKeyForCode, imageSrcForUri,
        linkForTab: (linkedTabId) => { const linked = tabs.find((t) => t.id === linkedTabId); return linked ? canvasEditUrl(linked, { storageMode, origin }) : ""; },
      });
      const stored = await notionClient.createSnapshot({
        documentId: identity.documentId,
        documentUpdatedAt: capture.capturedAt.toISOString(),
        title: capture.title,
        markdown,
        documentEditUrl: identity.editUrl,
        canvases,
        imageAssetIds,
      });
      setAssetUrls(urls);
      setSnapshot(stored);
      setIdempotencyKey(newIdempotencyKey());
      setPhase("preview");
    } catch (e) {
      setError(e.code === "image_too_large" ? `${e.message}` : e.message);
    } finally {
      setBusy("");
    }
  };

  const destinationPayload = () => {
    if (destination.mode === "target") return { mode: "UPDATE", targetId: destination.target.id };
    if (destination.mode === "existing") return { mode: "UPDATE", notionPageId: destination.page.id };
    return { mode: "CREATE", parentPageId: destination.parent.id };
  };

  const destinationLabel = destination.mode === "target" ? `Update “${pageTitleOf(destination.target, "linked page")}”`
    : destination.mode === "existing" ? `Existing page “${destination.page?.title || "Untitled"}”`
    : destination.mode === "create" ? `New page in “${destination.parent?.title || "Untitled"}”` : "—";

  const sourceTitle = String(title || "Untitled");
  const route = destination.mode === "target" && destination.target ? { title: pageTitleOf(destination.target, "linked page"), note: "Linked page", relation: "replaces section" }
    : destination.mode === "existing" && destination.page ? { title: destination.page.title || "Untitled", note: "Existing page", relation: "adds section" }
    : destination.mode === "create" && destination.parent ? { title: "New page", note: `Inside “${destination.parent.title || "Untitled"}”`, relation: "creates page" } : null;

  const selectMode = (mode) => {
    if (mode === "target") setDestination({ mode: "target", target: destination.target || targets.find((t) => t.available) || null, page: null, parent: null });
    else setDestination({ mode, target: null, page: null, parent: null });
  };

  const publish = async () => {
    if (!snapshot) return;
    setBusy("publish");
    setError("");
    try {
      const job = await notionClient.publish({ snapshotId: snapshot.snapshotId, destination: destinationPayload(), idempotencyKey });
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

  const onFinished = useCallback(() => { loadTargets(); setRefreshKey((k) => k + 1); }, [loadTargets]);

  /* ---------------------------------------------------------------- render */

  const connected = Boolean(status?.connected);
  const destinationReady = (destination.mode === "target" && destination.target) || (destination.mode === "existing" && destination.page) || (destination.mode === "create" && destination.parent);
  const contentReady = capture && !report.pending && (report.oversized.length === 0 || acceptOversized);

  let body;
  let footer;
  if (loading) {
    body = <div className="notion-muted">Checking your Notion connection…</div>;
    footer = <><span className="notion-spacer" /><button type="button" className="notion-btn" onClick={onClose}>Cancel</button></>;
  } else if (!identity.documentId) {
    body = <div className="notion-alert is-error">This document cannot be published yet. Save it first, then try again.</div>;
    footer = <><span className="notion-spacer" /><button type="button" className="notion-btn" onClick={onClose}>Close</button></>;
  } else if (!connected && phase !== "progress") {
    body = (
      <>
        <div className="notion-section"><h3>Notion</h3><NotionConnectionStatus status={status} /></div>
        {error && <div className="notion-alert is-error">{error}</div>}
        {status?.configured ? (
          <div className="notion-note">Connect your Notion workspace to publish this document and its diagrams to a Notion page, and update it later.
            In Notion's authorization screen, choose the pages Sketchizi may publish into. Your Notion token stays on the Sketchizi server.</div>
        ) : status && <div className="notion-note">The Notion integration is not configured on this Sketchizi server.</div>}
      </>
    );
    footer = (
      <>
        {onCopyFallback && <button type="button" className="notion-link-btn" onClick={() => { onCopyFallback(); onClose(); }}>Copy for pasting into Notion instead</button>}
        <span className="notion-spacer" />
        <button type="button" className="notion-btn" onClick={onClose}>Cancel</button>
        {status?.configured && <button type="button" className="notion-btn is-primary" onClick={() => startConnect()}>{status?.needsReconnect ? "Reconnect Notion" : "Connect Notion"}</button>}
      </>
    );
  } else if (phase === "destination") {
    body = (
      <>
        {message && <div className={`notion-alert is-${message.kind === "ok" ? "ok" : "error"}`}>{message.text}</div>}
        <NotionRoute sourceTitle={sourceTitle} destination={route} />
        <NotionDestinationTabs mode={destination.mode} linkedCount={targets.length} onSelect={selectMode} />
        {destination.mode === "target" && (
          <NotionPublishedDestinations
            targets={targets}
            selectedTargetId={destination.target?.id || ""}
            onUpdate={(target) => setDestination({ mode: "target", target, page: null, parent: null })}
            onRemoved={(target) => { if (destination.target?.id === target.id) setDestination({ mode: "", target: null, page: null, parent: null }); loadTargets(); }}
            onShowJob={(id) => { if (id) { setJobId(id); setPhase("progress"); } }}
          />
        )}
        {destination.mode === "create" && <NotionDestinationPicker purpose="parent" selectedId={destination.parent?.id} onSelect={(page) => setDestination({ mode: "create", parent: page, page: null, target: null })} />}
        {destination.mode === "existing" && <NotionDestinationPicker purpose="page" selectedId={destination.page?.id} onSelect={(page) => setDestination({ mode: "existing", page, parent: null, target: null })} />}
        <details className="notion-section notion-disclosure"><summary>Publishing history</summary><NotionPublishingHistory documentId={identity.documentId} refreshKey={refreshKey} /></details>
        {error && <div className="notion-alert is-error">{error}</div>}
      </>
    );
    footer = (
      <>
        <span className="notion-connection"><NotionConnectionStatus status={status} /></span>
        <span className="notion-spacer" />
        <button type="button" className="notion-btn" onClick={onClose}>Cancel</button>
        <button type="button" className="notion-btn is-primary" disabled={!destinationReady} onClick={startContent}>Next</button>
      </>
    );
  } else if (phase === "content") {
    body = (
      <>
        {route && <NotionRoute sourceTitle={sourceTitle} destination={route} />}
        <div className="notion-note">Content captured at {capture.capturedAt.toLocaleTimeString()}. Edits you make after this are not included in this publish.{" "}
          <button type="button" className="notion-link-btn" onClick={startContent}>Capture again</button></div>
        <div className="notion-stats">
          <span>Document: <b>{formatBytes(report.docBytes)}</b></span>
          <span>Canvases selected: <b>{selected.size}</b></span>
          <span>Images to upload: <b>{formatBytes(report.totalBytes)}</b></span>
          <span>Limit per image: <b>{formatBytes(limit)}</b></span>
        </div>
        <div className="notion-section"><h3>Canvases</h3>
          <NotionCanvasSelector canvases={capture.candidates} selected={selected} exports={exports} limitBytes={limit} onToggle={toggleCanvas} onSetAll={setAllCanvases} />
        </div>
        {capture.images.length > 0 && (
          <div className="notion-section"><h3>Pictures in the page</h3>
            <ul className="notion-list">{capture.images.map((img) => (
              <li key={img.key} className="notion-row"><span className="notion-row-main"><span className="notion-row-title">{img.label}</span></span>
                <span className={`notion-badge${img.bytes > limit || !img.publishable ? " is-error" : ""}`}>{formatBytes(img.bytes)}{!img.publishable ? " · unsupported format" : img.bytes > limit ? " · over limit" : ""}</span></li>
            ))}</ul>
          </div>
        )}
        <NotionImageWarnings oversized={report.oversized} unsupported={report.unsupported} limitBytes={limit} accepted={acceptOversized} onAcceptChange={setAcceptOversized} />
        {error && <div className="notion-alert is-error">{error}</div>}
      </>
    );
    footer = (
      <>
        <button type="button" className="notion-btn" onClick={() => setPhase("destination")} disabled={busy === "preview"}>Back</button>
        <span className="notion-spacer" />
        <button type="button" className="notion-btn" onClick={onClose} disabled={busy === "preview"}>Cancel</button>
        <button type="button" className="notion-btn is-primary" onClick={buildPreview} disabled={!contentReady || busy === "preview"}>{busy === "preview" ? "Preparing preview…" : report.pending ? "Exporting diagrams…" : "Preview"}</button>
      </>
    );
  } else if (phase === "preview" && snapshot) {
    body = (
      <>
        {route && <NotionRoute sourceTitle={sourceTitle} destination={route} />}
        <NotionPublishPreview snapshot={snapshot} assetUrls={assetUrls} destinationLabel={destinationLabel} />
        {error && <div className="notion-alert is-error">{error}</div>}
      </>
    );
    footer = (
      <>
        <button type="button" className="notion-btn" onClick={() => setPhase("content")} disabled={busy === "publish"}>Back</button>
        <span className="notion-spacer" />
        <button type="button" className="notion-btn" onClick={onClose} disabled={busy === "publish"}>Cancel</button>
        <button type="button" className="notion-btn is-primary" onClick={publish} disabled={busy === "publish"}>{busy === "publish" ? "Starting…" : "Publish to Notion"}</button>
      </>
    );
  } else {
    body = (
      <>
        {message && <div className={`notion-alert is-${message.kind === "ok" ? "ok" : "error"}`}>{message.text}</div>}
        {jobId ? <NotionPublishProgress jobId={jobId} onFinished={onFinished} onReconnect={(job) => startConnect(job.jobId)} /> : <div className="notion-muted">Nothing is being published.</div>}
        <div className="notion-note">You can close this window: publishing continues on the Sketchizi server. Reopen “Write in Notion” to see its status.</div>
      </>
    );
    footer = (
      <>
        <button type="button" className="notion-btn" onClick={() => { setPhase("destination"); setJobId(""); setMessage(null); loadTargets(); }}>Publish again</button>
        <span className="notion-spacer" />
        <button type="button" className="notion-btn is-primary" onClick={onClose}>Close</button>
      </>
    );
  }

  const currentStep = STEPS.findIndex(([id]) => id === phase);
  return (
    <NotionDialogShell
      title="Write in Notion"
      subtitle={currentStep >= 0 ? (
        <ol className="notion-stepper" aria-label="Publishing steps">
          {STEPS.map(([id, label], i) => (
            <li key={id} className={i === currentStep ? "is-current" : i < currentStep ? "is-done" : ""} aria-current={i === currentStep ? "step" : undefined}>
              <span className="notion-step-dot" aria-hidden="true">{i < currentStep ? "✓" : i + 1}</span>
              <span className="notion-step-label">{label}</span>
            </li>
          ))}
        </ol>
      ) : null}
      onClose={onClose}
      isDarkTheme={isDarkTheme}
      footer={footer}
      labelId="notion-publish-title"
    >
      {body}
    </NotionDialogShell>
  );
}
