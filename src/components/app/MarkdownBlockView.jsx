import { useEffect, useState } from "react";
import { parseBlocks, parseInline } from "../../features/canvas/markdownBox/markdownParse.js";
import { renderMermaid } from "../../features/canvas/markdownBox/mermaidRender.js";
import { languageForFilename } from "../../features/canvas/codeBlock/codeLanguages.js";
import { getCodeTheme, isItalicToken } from "../../features/canvas/codeBlock/codeSyntaxTheme.js";
import { tokenizeCode } from "../../features/canvas/codeBlock/codeTokenizer.js";

function Inline({ text, base }) {
  return parseInline(text, base).map((run, index) => {
    let node = run.text;
    if (run.code) node = <code className="sk-md-inline-code">{node}</code>;
    if (run.strike) node = <del>{node}</del>;
    if (run.underline && !run.href) node = <u>{node}</u>;
    if (run.bold) node = <strong>{node}</strong>;
    if (run.italic) node = <em>{node}</em>;
    // Links are shown but never navigated from inside the canvas editor.
    if (run.href) node = <span className="sk-md-link" title={run.href}>{node}</span>;
    return <span key={index}>{node}</span>;
  });
}

function CodeView({ code, language, label, theme }) {
  const palette = getCodeTheme(theme);
  const lines = tokenizeCode(code, language);
  return (
    <pre className="sk-md-code">
      {label ? <span className="sk-md-code__label">{label}</span> : null}
      {lines.map((tokens, row) => (
        <span key={row} className="sk-md-code__line">
          {tokens.map((token, i) => <span key={i} style={{ color: palette.tokens[token.type] || palette.tokens.plain, fontStyle: isItalicToken(token.type) ? "italic" : undefined }}>{token.text}</span>)}
          {"\n"}
        </span>
      ))}
    </pre>
  );
}

function MermaidView({ code, theme }) {
  const [entry, setEntry] = useState(undefined);
  useEffect(() => {
    let alive = true;
    setEntry(undefined);
    renderMermaid(code, theme).then((result) => { if (alive) setEntry(result); });
    return () => { alive = false; };
  }, [code, theme]);
  if (entry) return <div className="sk-md-mermaid" data-testid="markdown-mermaid" dangerouslySetInnerHTML={{ __html: entry.svg }} />;
  return (
    <div className="sk-md-mermaid sk-md-mermaid--fallback" data-testid="markdown-mermaid-fallback">
      <CodeView code={code} language="plain" label="mermaid" theme={theme} />
      <span className="sk-md-mermaid__note">{entry === undefined ? "Rendering diagram…" : "Diagram could not be drawn – showing source"}</span>
    </div>
  );
}

/** One rendered (not being edited) Markdown block. Pure display: the parent handles clicks. */
export default function MarkdownBlockView({ raw, theme }) {
  return parseBlocks(raw).map((block, index) => {
    const key = `${index}-${block.type}`;
    switch (block.type) {
      case "heading": {
        const Tag = `h${block.level}`;
        return <Tag key={key} className={`sk-md-h sk-md-h${block.level}`}><Inline text={block.text} /></Tag>;
      }
      case "paragraph": return <p key={key} className="sk-md-p"><Inline text={block.text} /></p>;
      case "quote": return <blockquote key={key} className="sk-md-quote">{block.text.split("\n").map((line, i) => <p key={i}><Inline text={line} /></p>)}</blockquote>;
      case "list": {
        const counters = [];
        return (
          <div key={key} className="sk-md-list" role="list">
            {block.items.map((item, i) => {
              let marker = "•";
              if (item.ordered) { counters[item.depth] = (counters[item.depth] ?? (item.number || 1) - 1) + 1; marker = `${counters[item.depth]}.`; counters.length = item.depth + 1; } else counters.length = Math.min(counters.length, item.depth);
              if (item.checked !== null) marker = item.checked ? "☑" : "☐";
              return (
                <div key={i} role="listitem" className="sk-md-li" data-done={item.checked ? "true" : undefined} style={{ paddingLeft: item.depth * 22 }}>
                  <span className="sk-md-li__marker">{marker}</span>
                  <span className="sk-md-li__text"><Inline text={item.text} /></span>
                </div>
              );
            })}
          </div>
        );
      }
      case "table":
        return (
          <div key={key} className="sk-md-table-wrap">
            <table className="sk-md-table">
              <thead><tr>{block.header.map((cell, c) => <th key={c} style={{ textAlign: block.align[c] }}><Inline text={cell} /></th>)}</tr></thead>
              <tbody>{block.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => <td key={c} style={{ textAlign: block.align[c] }}><Inline text={cell} /></td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      case "code": return <CodeView key={key} code={block.code} language={languageForFilename(`x.${block.lang}`)} label={block.lang} theme={theme} />;
      case "mermaid": return <MermaidView key={key} code={block.code} theme={theme} />;
      case "hr": return <hr key={key} className="sk-md-hr" />;
      default: return null;
    }
  });
}
