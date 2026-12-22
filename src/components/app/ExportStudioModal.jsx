import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { infraGraph, isSystemDesignEdge, isSystemDesignNode, readGraph } from "../../features/system-design/sceneModel.js";
import { simulateTraffic } from "../../features/system-design/trafficSimulator.js";
import { buildSystemDesignSvg, svgToCanvas } from "../../features/system-design/exportSystemDesignImage.js";
import { canvasColorForScene } from "../../features/navigation/canvasColors.js";
import { exportSceneToPng, exportSceneToSvg } from "../../features/export/sceneExport.js";
import { MAX_EMBED_CHARS, buildDiagramMarkdown, buildDiagramModel, buildMarkdownPackage, safeBaseName } from "../../features/export/markdownExport.js";

const EMPTY_SNAPSHOT = Object.freeze({ elements: [] });
const noopSubscribe = () => () => {};
const getEmptySnapshot = () => EMPTY_SNAPSHOT;

export default function ExportStudioModal({ isOpen, onClose, apiRef, filename = "architecture-diagram", isDarkTheme = true }) {
  const [scale, setScale] = useState(2);
  const [bgMode, setBgMode] = useState(isDarkTheme ? "dark" : "light");
  const [darkMode, setDarkMode] = useState(Boolean(isDarkTheme));
  useEffect(() => { if (isOpen) { setDarkMode(Boolean(isDarkTheme)); setBgMode(isDarkTheme ? "dark" : "light"); } }, [isOpen, isDarkTheme]);
  // Dark ink on the dark surface (or light on light) cannot be read, so a surface brings its own ink along.
  // The checkbox still changes it, which is what a transparent background needs.
  const chooseBackground = (id) => {
    setBgMode(id);
    if (id !== "transparent") setDarkMode(id === "dark");
  };
  const [exportOnlySelected, setExportOnlySelected] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const workspace = apiRef?.current?.systemDesignWorkspace;
  const activeTabId = workspace?.activeTabId;
  const activeTabState = workspace?.workspaceByTabId?.[activeTabId] || null;
  const activeTabEnabled = activeTabState?.active ?? workspace?.enabled;
  const activeTabMode = activeTabState?.studioMode || workspace?.mode || "canvas";
  const activeTabSimRunning = activeTabState?.simRunning ?? workspace?.simulate;
  const activeTabBaseRps = activeTabState?.baseRps ?? workspace?.loadRps ?? 0;
  const subscribe = workspace?.store?.subscribe || noopSubscribe;
  const getSnapshot = workspace?.store?.getSnapshot || getEmptySnapshot;
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const sceneElements = apiRef?.current?.getSceneElements?.() || [];
  const systemGraph = useMemo(() => workspace ? (activeTabEnabled ? readGraph(snapshot.elements) : { nodes: [], edges: [] }) : readGraph(sceneElements), [workspace, activeTabEnabled, snapshot.elements, sceneElements]);
  const simulation = useMemo(() => {
    const infra = infraGraph(systemGraph); // Notes and Sections are not simulated
    return infra.nodes.length ? simulateTraffic({
      nodes: infra.nodes, edges: infra.edges,
      totalRps: activeTabSimRunning ? activeTabBaseRps : 0,
    }) : null;
  }, [systemGraph, activeTabSimRunning, activeTabBaseRps]);
  const mode = activeTabMode;
  const systemSvg = useMemo(() => systemGraph.nodes.length ? buildSystemDesignSvg({
    ...systemGraph, simulation, mode, background: bgMode, darkMode, padding: 24,
  }) : "", [systemGraph, simulation, mode, bgMode, darkMode]);

  if (!isOpen) return null;

  const getExportData = () => {
    const api = apiRef?.current;
    if (!api) return null;
    const allElements = api.getSceneElements?.() || [];
    const appState = api.getAppState?.() || {};
    const selectedIds = new Set(Object.entries(appState.selectedElementIds || {}).filter(([, selected]) => selected).map(([id]) => id));
    const elements = exportOnlySelected && selectedIds.size
      ? allElements.filter((element) => selectedIds.has(element.id))
      : allElements.filter((element) => !element.isDeleted && !element.deleted);
    return {
      elements,
      appState: {
        ...appState,
        exportBackground: bgMode !== "transparent",
        exportWithDarkMode: darkMode,
        // A dark export maps every color, the background too: hand it the color that comes out
        // as the chosen surface (#131517 for the dark one, the closest the mapping can get to #12141c).
        viewBackgroundColor: canvasColorForScene(bgMode === "dark" ? "#12141c" : "#ffffff", darkMode),
        exportPadding: 24,
      },
      files: api.getFiles?.() || {},
    };
  };

  const getCombinedSystemSvg = async () => {
    const data = getExportData();
    if (!data?.elements.length) throw new Error("No elements to export");
    const nativeElements = data.elements.filter((element) => !isSystemDesignNode(element) && !isSystemDesignEdge(element));
    const overlayGraph = exportOnlySelected
      ? { nodes: systemGraph.nodes.filter((node) => data.elements.some((element) => element.id === node.id)),
          edges: systemGraph.edges.filter((edge) => data.elements.some((element) => element.id === edge.from) && data.elements.some((element) => element.id === edge.to)) }
      : systemGraph;
    const overlay = buildSystemDesignSvg({
      ...overlayGraph, simulation, mode,
      background: nativeElements.length ? "transparent" : bgMode,
      darkMode, padding: 24,
    });
    if (!nativeElements.length) return overlay;
    const nativeSvg = await exportSceneToSvg({ elements: nativeElements, appState: data.appState, files: data.files });
    const nativeMarkup = new XMLSerializer().serializeToString(nativeSvg);
    if (!overlay) return nativeMarkup;
    const inner = overlay.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
    const nativeBox = nativeMarkup.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/[\s,]+/).map(Number);
    const overlayBox = overlay.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/[\s,]+/).map(Number);
    if (!nativeBox || !overlayBox || nativeBox.length !== 4 || overlayBox.length !== 4) {
      return nativeMarkup.replace(/<\/svg>\s*$/, "<g>" + inner + "</g></svg>");
    }
    const minX = Math.min(nativeBox[0], overlayBox[0]);
    const minY = Math.min(nativeBox[1], overlayBox[1]);
    const maxX = Math.max(nativeBox[0] + nativeBox[2], overlayBox[0] + overlayBox[2]);
    const maxY = Math.max(nativeBox[1] + nativeBox[3], overlayBox[1] + overlayBox[3]);
    const width = maxX - minX;
    const height = maxY - minY;
    const root = nativeMarkup.match(/^<svg\b[^>]*>/)?.[0];
    if (!root) throw new Error("Unable to compose exported SVG");
    const expandedRoot = root.replace(/\swidth="[^"]*"/i, "").replace(/\sheight="[^"]*"/i, "").replace(/\sviewBox="[^"]*"/i, "")
      .replace(/>$/, ' width="' + width + '" height="' + height + '" viewBox="' + minX + " " + minY + " " + width + " " + height + '">');
    return nativeMarkup.replace(root, expandedRoot).replace(/<\/svg>\s*$/, "<g>" + inner + "</g></svg>");
  };

  /** `{ blob, scale }`: `scale` is what the picture really has (a huge canvas may not fit at the requested one). */
  const makePng = async (value = scale) => {
    if (systemSvg) {
      const combinedSvg = await getCombinedSystemSvg();
      const canvas = await svgToCanvas(combinedSvg, value);
      return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve({ blob, scale: value }) : reject(new Error("Unable to encode PNG")), "image/png"));
    }
    const data = getExportData();
    if (!data?.elements.length) throw new Error("No elements to export");
    return exportSceneToPng({ elements: data.elements, appState: data.appState, files: data.files, mimeType: "image/png", scale: value });
  };
  const scaleLabel = (value) => `${Math.floor(value * 10) / 10}x`;
  const scaleNote = (value) => (value < scale ? ` at ${scaleLabel(value)}, the largest size this canvas allows` : "");
  const downloadBlob = (blob, extension, pngScale = scale) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = extension === "png" ? `${filename}_${scaleLabel(pngScale)}.png` : `${filename}.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const handleCopyToClipboard = async () => {
    setBusy(true); setStatusMessage("Generating image…");
    try {
      const { blob, scale: actual } = await makePng();
      if (!navigator.clipboard?.write || !window.ClipboardItem) throw new Error("Clipboard API not supported in this browser");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setStatusMessage(`✓ Copied PNG to clipboard${scaleNote(actual) || "!"}`);
    } catch (error) { console.error(error); setStatusMessage(error.message === "Clipboard API not supported in this browser" ? error.message : "Failed to copy image"); }
    finally { setBusy(false); }
  };
  const handleDownloadPng = async () => {
    setBusy(true);
    try {
      const { blob, scale: actual } = await makePng();
      downloadBlob(blob, "png", actual); setStatusMessage(`✓ PNG downloaded${scaleNote(actual)}`);
    }
    catch (error) { console.error(error); setStatusMessage("Failed to download PNG"); }
    finally { setBusy(false); }
  };
  const handleDownloadSvg = async () => {
    setBusy(true);
    try {
      let blob;
      if (systemSvg) blob = new Blob([await getCombinedSystemSvg()], { type: "image/svg+xml;charset=utf-8" });
      else {
        const data = getExportData();
        if (!data?.elements.length) throw new Error("No elements to export");
        const svg = await exportSceneToSvg({ elements: data.elements, appState: data.appState, files: data.files });
        blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" });
      }
      downloadBlob(blob, "svg"); setStatusMessage("✓ SVG downloaded");
    } catch (error) { console.error(error); setStatusMessage("Failed to download SVG"); }
    finally { setBusy(false); }
  };
  const blobToDataUri = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Unable to encode image"));
    reader.readAsDataURL(blob);
  });
  const getMarkdownModel = () => {
    const data = getExportData();
    if (!data?.elements.length) throw new Error("No elements to export");
    const ids = new Set(data.elements.map((element) => element.id));
    const graph = exportOnlySelected
      ? { nodes: systemGraph.nodes.filter((node) => ids.has(node.id)), edges: systemGraph.edges.filter((edge) => ids.has(edge.from) && ids.has(edge.to)) }
      : systemGraph;
    return buildDiagramModel({ graph, elements: data.elements });
  };
  /** Self-contained Markdown: Base64 image + Mermaid + component/connection text. Never a relative file path. */
  const buildSelfContainedMarkdown = async () => {
    const model = getMarkdownModel();
    let imageRef = "";
    for (const attempt of scale === 1 ? [1] : [scale, 1]) { // retry at 1x when the data URI is too large to paste reliably
      const uri = await blobToDataUri((await makePng(attempt)).blob);
      if (uri.length <= MAX_EMBED_CHARS) { imageRef = uri; break; }
    }
    return { markdown: buildDiagramMarkdown({ title: filename, imageRef, model }), embedded: Boolean(imageRef) };
  };
  const saveBlob = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = name; link.click();
    URL.revokeObjectURL(url);
  };
  const embedNote = (embedded) => embedded ? "" : " Image was too large to embed, so the diagram is included as Mermaid + text; use the ZIP for the picture.";
  const handleCopyMarkdown = async () => {
    setBusy(true); setStatusMessage("Building Markdown…");
    try {
      const { markdown, embedded } = await buildSelfContainedMarkdown();
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API not supported in this browser");
      await navigator.clipboard.writeText(markdown);
      setStatusMessage(`✓ Copied self-contained Markdown.${embedNote(embedded)}`);
    } catch (error) { console.error(error); setStatusMessage(error.message === "Clipboard API not supported in this browser" || error.message === "No elements to export" ? error.message : "Failed to copy Markdown"); }
    finally { setBusy(false); }
  };
  const handleDownloadMarkdown = async () => {
    setBusy(true); setStatusMessage("Building Markdown…");
    try {
      const { markdown, embedded } = await buildSelfContainedMarkdown();
      saveBlob(new Blob([markdown], { type: "text/markdown;charset=utf-8" }), `${safeBaseName(filename)}.md`);
      setStatusMessage(`✓ Markdown (.md) downloaded.${embedNote(embedded)}`);
    } catch (error) { console.error(error); setStatusMessage(error.message === "No elements to export" ? error.message : "Failed to download Markdown"); }
    finally { setBusy(false); }
  };
  const handleDownloadMarkdownZip = async () => {
    setBusy(true); setStatusMessage("Building package…");
    try {
      const model = getMarkdownModel();
      const pngBytes = new Uint8Array(await (await makePng()).blob.arrayBuffer());
      const pkg = buildMarkdownPackage({ title: filename, pngBytes, model });
      saveBlob(new Blob([pkg.zip], { type: "application/zip" }), pkg.zipName);
      setStatusMessage("✓ Markdown package (.zip) downloaded — import it in Notion via Import → Markdown & CSV.");
    } catch (error) { console.error(error); setStatusMessage(error.message === "No elements to export" ? error.message : "Failed to download Markdown package"); }
    finally { setBusy(false); }
  };

  return (
    <div className="sketchizi-export-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="sketchizi-export-modal" role="dialog" aria-modal="true" aria-labelledby="export-modal-title">
        <div className="sketchizi-export-header">
          <div><h2 id="export-modal-title">Export Studio</h2><p>Generate high-resolution PNGs, SVGs, or copy directly to Slack/Notion.</p></div>
          <button type="button" className="sketchizi-modal-close" onClick={onClose} aria-label="Close export studio">×</button>
        </div>
        <div className="sketchizi-export-body">
          <div className="sketchizi-export-control-group"><label className="sketchizi-export-label">Resolution Scale</label>
            <div className="sketchizi-export-pill-row">{[1, 2, 3].map((value) => <button key={value} type="button" className={`sketchizi-export-pill ${scale === value ? "is-active" : ""}`} onClick={() => setScale(value)}>{value}× {value === 2 ? "(Retina)" : value === 3 ? "(Ultra-HD)" : "(Standard)"}</button>)}</div>
          </div>
          <div className="sketchizi-export-control-group"><label className="sketchizi-export-label">Background</label>
            <div className="sketchizi-export-pill-row">{[{ id: "dark", label: "Dark Surface" }, { id: "light", label: "Light Surface" }, { id: "transparent", label: "Transparent" }].map((item) => <button key={item.id} type="button" className={`sketchizi-export-pill ${bgMode === item.id ? "is-active" : ""}`} onClick={() => chooseBackground(item.id)}>{item.label}</button>)}</div>
          </div>
          <div className="sketchizi-export-control-group"><label className="sketchizi-export-checkbox-label"><input type="checkbox" checked={darkMode} onChange={(event) => setDarkMode(event.target.checked)} /><span>Dark mode rendering</span></label></div>
          {systemSvg && <div className="sketchizi-export-control-group"><label className="sketchizi-export-label">Diagram preview</label><div className="sketchizi-system-export-preview" style={{ background: bgMode === "transparent" ? "repeating-conic-gradient(#ddd 0% 25%, #fff 0% 50%) 50% / 16px 16px" : bgMode === "dark" ? "#12141c" : "#fff" }} dangerouslySetInnerHTML={{ __html: systemSvg }} /></div>}
          <div className="sketchizi-export-control-group"><label className="sketchizi-export-checkbox-label"><input type="checkbox" checked={exportOnlySelected} onChange={(event) => setExportOnlySelected(event.target.checked)} /><span>Export selected elements only</span></label></div>
          <div className="sketchizi-export-primary-action"><button type="button" className="sketchizi-export-copy-btn" onClick={handleCopyToClipboard} disabled={busy}><span>Copy Image to Clipboard</span></button></div>
          <div className="sketchizi-export-downloads-row"><button type="button" className="sketchizi-export-sub-btn" onClick={handleDownloadPng} disabled={busy}>Download PNG</button><button type="button" className="sketchizi-export-sub-btn" onClick={handleDownloadSvg} disabled={busy}>Download SVG</button></div>
          <div className="sketchizi-export-control-group"><label className="sketchizi-export-label">Markdown (not an image export)</label></div>
          <div className="sketchizi-export-downloads-row"><button type="button" className="sketchizi-export-sub-btn" onClick={handleCopyMarkdown} disabled={busy} title="Copies the full Markdown (embedded image + Mermaid + text) to the clipboard">Copy as Markdown</button><button type="button" className="sketchizi-export-sub-btn" onClick={handleDownloadMarkdown} disabled={busy} title="Self-contained .md file">Download .md</button><button type="button" className="sketchizi-export-sub-btn" onClick={handleDownloadMarkdownZip} disabled={busy} title=".md + image in a ZIP, for Notion Import">Download .zip</button></div>
          {statusMessage && <div className="sketchizi-export-status" role="status">{statusMessage}</div>}
        </div>
      </section>
    </div>
  );
}
