import { Fragment } from "react";
import { parseInlineNodes, parseMarkdownBlocks } from "../markdown/markdownDocModel.js";
import { CANVAS_FENCE, formatBytes } from "./notionSnapshot.js";

/**
 * Preview of exactly what will be published: it renders the snapshot the server stored (title, Markdown, canvas
 * selection and order, image references), not the live editor, so later edits can never differ from the preview.
 * Rendering is plain React elements — no HTML from the document is injected.
 */
export default function NotionPublishPreview({ snapshot, assetUrls, destinationLabel }) {
  const canvases = new Map((snapshot.canvases || []).map((c) => [c.canvasId, c]));
  const placed = new Set();
  const blocks = parseMarkdownBlocks(snapshot.markdown || "");
  const trailing = [...canvases.values()].sort((a, b) => a.order - b.order)
    .filter((c) => c.status !== "NOT_SELECTED" && !blocks.some((b) => b.type === "code" && b.lang === CANVAS_FENCE && b.code.split("\n")[0].trim() === c.canvasId));
  const warnings = snapshot.warnings || [];
  const stats = snapshot.stats || {};

  const canvasFigure = (canvas, key) => {
    if (!canvas || canvas.status === "NOT_SELECTED") return null;
    placed.add(canvas.canvasId);
    if (canvas.status === "INCLUDED" && assetUrls.get(canvas.assetId)) {
      return <figure key={key}><img src={assetUrls.get(canvas.assetId)} alt={canvas.name} /><figcaption>{canvas.name}{canvas.editUrl ? " · Edit in Sketchizi" : ""}</figcaption></figure>;
    }
    const reason = canvas.status === "EXCLUDED_OVERSIZED" ? `not published — its image is ${formatBytes(canvas.bytes)}, above the ${formatBytes(stats.imageWarningLimitBytes)} limit` : "has no picture to publish";
    return <div key={key} className="notion-placeholder">🖼️ Diagram “{canvas.name}” {reason}. A link to it in Sketchizi is included.</div>;
  };

  const inline = (nodes, keyBase = "i") => (nodes || []).map((n, i) => {
    const key = `${keyBase}-${i}`;
    switch (n.t) {
      case "text": return <Fragment key={key}>{n.text}</Fragment>;
      case "br": return <br key={key} />;
      case "code": return <code key={key}>{n.text}</code>;
      case "strong": return <strong key={key}>{inline(n.children, key)}</strong>;
      case "em": return <em key={key}>{inline(n.children, key)}</em>;
      case "del": return <s key={key}>{inline(n.children, key)}</s>;
      case "u": return <u key={key}>{inline(n.children, key)}</u>;
      case "color": return <span key={key}>{inline(n.children, key)}</span>;
      case "link": return <a key={key} href={/^(https?:|mailto:)/i.test(n.href) ? n.href : undefined} target="_blank" rel="noreferrer noopener">{inline(n.children, key)}</a>;
      case "image": return image(n, key);
      default: return null;
    }
  });

  const image = (n, key) => {
    const src = String(n.src || "");
    if (src.startsWith("sketchizi-asset:")) {
      const url = assetUrls.get(src.slice("sketchizi-asset:".length));
      return url ? <img key={key} className="notion-preview-img" src={url} alt={n.alt} /> : <span key={key} className="notion-placeholder">[image]</span>;
    }
    if (src.startsWith("sketchizi-omitted:")) {
      return <span key={key} className="notion-placeholder">🖼️ Image “{n.alt || "untitled"}” not published ({formatBytes(Number(src.slice(18)))}, over the limit)</span>;
    }
    if (/^https?:\/\//i.test(src)) return <img key={key} className="notion-preview-img" src={src} alt={n.alt} referrerPolicy="no-referrer" />;
    return <span key={key} className="notion-placeholder">🖼️ Image “{n.alt || "untitled"}” cannot be published from its source</span>;
  };

  const renderBlocks = (list, keyBase = "b") => list.map((b, i) => {
    const key = `${keyBase}-${i}`;
    if (b.type === "heading") { const H = `h${Math.min(3, b.level)}`; return <H key={key}>{inline(parseInlineNodes(b.text), key)}</H>; }
    if (b.type === "paragraph") return <p key={key}>{inline(parseInlineNodes(b.text), key)}</p>;
    if (b.type === "hr") return <hr key={key} />;
    if (b.type === "quote") {
      const first = b.children[0];
      const callout = first?.type === "paragraph" && /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i.test(first.text);
      if (callout) {
        const kids = [{ ...first, text: first.text.replace(/^\[!\w+\]\s*/, "") }, ...b.children.slice(1)];
        return <div key={key} className="notion-callout">{renderBlocks(kids, key)}</div>;
      }
      return <blockquote key={key}>{renderBlocks(b.children, key)}</blockquote>;
    }
    if (b.type === "code" && b.lang === CANVAS_FENCE) return canvasFigure(canvases.get(b.code.split("\n")[0].trim()), key);
    if (b.type === "code" || b.type === "mermaid") return <pre key={key}><code>{b.code}</code></pre>;
    if (b.type === "table") {
      return (
        <table key={key}><thead><tr>{b.header.map((c, ci) => <th key={ci}>{inline(parseInlineNodes(c), `${key}-h${ci}`)}</th>)}</tr></thead>
          <tbody>{b.rows.map((r, ri) => <tr key={ri}>{b.header.map((_, ci) => <td key={ci}>{inline(parseInlineNodes(r[ci] ?? ""), `${key}-${ri}-${ci}`)}</td>)}</tr>)}</tbody></table>
      );
    }
    if (b.type === "list") {
      return (
        <ul key={key} style={{ listStyle: "none", paddingLeft: 4 }}>
          {b.items.map((item, ii) => (
            <li key={ii} style={{ marginLeft: Math.min(item.depth, 1) * 20 }}>
              {item.checked !== null ? (item.checked ? "☑ " : "☐ ") : item.ordered ? `${ii + 1}. ` : "• "}
              {inline(parseInlineNodes(item.text), `${key}-${ii}`)}
            </li>
          ))}
        </ul>
      );
    }
    return null;
  });

  const degraded = warnings.filter((w) => w.severity === "DEGRADED");
  const omitted = warnings.filter((w) => w.severity === "OMITTED");
  const info = warnings.filter((w) => w.severity === "INFO");

  return (
    <div className="notion-section">
      <div className="notion-stats">
        <span>Destination: <b>{destinationLabel}</b></span>
        <span>Title: <b>{snapshot.title}</b></span>
        <span>Version: <b>{snapshot.documentVersion}</b></span>
        <span>Notion blocks: <b>{stats.blocks ?? "—"}</b></span>
        <span>Images: <b>{stats.images ?? 0}</b> ({formatBytes(stats.totalImageBytes || 0)})</span>
      </div>
      {omitted.length > 0 && (
        <div className="notion-alert is-warn"><strong>Not published (placeholders are shown instead)</strong>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{omitted.map((w) => <li key={w.code}>{w.message}{w.count > 1 ? ` (${w.count}×)` : ""}</li>)}</ul></div>
      )}
      {degraded.length > 0 && (
        <div className="notion-alert is-warn"><strong>Formatting that changes in Notion</strong>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{degraded.map((w) => <li key={w.code}>{w.message}{w.count > 1 ? ` (${w.count}×)` : ""}{w.sample ? ` — e.g. “${w.sample}”` : ""}</li>)}</ul></div>
      )}
      {info.length > 0 && <div className="notion-note">{info.map((w) => <div key={w.code}>{w.message}</div>)}</div>}
      <div className="notion-preview" aria-label="Notion page preview">
        <div className="notion-managed"><strong>✏️ Published from Sketchizi</strong><br />Future updates from Sketchizi will replace the content in this section. Notes you add above or below it are kept.</div>
        <h1>{snapshot.title}</h1>
        {renderBlocks(blocks)}
        {trailing.length > 0 && <><h2>Diagrams</h2>{trailing.map((c) => canvasFigure(c, `t-${c.canvasId}`))}</>}
      </div>
    </div>
  );
}
