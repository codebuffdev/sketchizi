import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StudioSwitch from "../../devops/StudioSwitch.jsx";
import StudioTabs from "../../devops/StudioTabs.jsx";
import StudioFindings from "../../devops/StudioFindings.jsx";
import DiagramActions from "../../devops/DiagramActions.jsx";
import { EDITOR_FONT_SIZE, editorGutter, replaceEditorText } from "../../devops/studioEditor.js";
import { readStudioDraft, writeStudioDraft } from "../../devops/devopsStudio.js";
import { closeOnEscape } from "../../hud/popoverEscape.js";
import { groupFindings, summarizeGroups } from "../../studio-validation/findingGroups.js";
import { checkSqlSchema } from "../sqlFindings.js";
import { DIALECT_NAMES, TABLE_ICONS, isJoinTable } from "../sqlDiagramScene.js";
import { parseSqlSchema } from "../sqlSchema.js";
import { SQL_STARTER } from "../sqlStarter.js";
import { tokenizeSql } from "../sqlTokens.js";
import { describeLink } from "../sqlWords.js";
import "../../docker-compose/ui/docker-compose-studio.css"; // the frame, the editor and the bars are the same

const LINE_HEIGHT = 1.65;
/** A dump with its data can be huge, and only the tables are needed. */
const MAX_FILE_BYTES = 2_000_000;
const KEYWORDS = new Set("CREATE TABLE ALTER ADD COLUMN CONSTRAINT PRIMARY KEY FOREIGN REFERENCES UNIQUE NOT NULL DEFAULT CHECK INDEX ON DELETE UPDATE CASCADE RESTRICT SET ACTION NO IF EXISTS DROP RENAME TO TYPE AS ENUM ONLY USING GENERATED ALWAYS BY IDENTITY AUTO_INCREMENT AUTOINCREMENT INSERT INTO VALUES COMMENT IS WITH ENGINE CHARACTER COLLATE USE DATABASE GO AND OR IN BEGIN COMMIT PARTITION OF".split(" "));
const CLASSES = { comment: "docker-yaml-comment", text: "docker-yaml-string", number: "docker-yaml-number", name: "docker-yaml-value", sign: "docker-yaml-punctuation" };
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** The text cut into lines of coloured pieces: [[{ text, className }]]. */
function colourSql(sql) {
  const lines = [[]];
  const put = (text, className) => text.split("\n").forEach((piece, i) => { if (i) lines.push([]); if (piece) lines[lines.length - 1].push({ text: piece, className }); });
  let at = 0;
  tokenizeSql(sql).forEach((token) => {
    put(sql.slice(at, token.start), "");
    const text = sql.slice(token.start, token.end);
    put(text, token.kind === "word" ? (KEYWORDS.has(text.toUpperCase()) ? "docker-yaml-key" : "docker-yaml-value") : CLASSES[token.kind]);
    at = token.end;
  });
  put(sql.slice(at), "");
  return lines;
}

/** SQL on the right, what it means on the left, and a button that draws it. Looks and works like the other two studios. */
export default function SqlStudio({ onClose, onCreateDiagram, onSwitch, canvas = null, blankStart = false }) {
  const [sql, setSql] = useState(() => readStudioDraft("sql") ?? SQL_STARTER);
  const [savedSql, setSavedSql] = useState(SQL_STARTER);
  const [fontSize, setFontSize] = useState(EDITOR_FONT_SIZE);
  const [scrollTop, setScrollTop] = useState(0);
  const [shown, setShown] = useState(null); // { line, sql }: the line picked on the left, until the SQL changes
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState("tables");
  const [message, setMessage] = useState(null); // { text, error }
  const fileInputRef = useRef(null);
  const editorRef = useRef(null);
  const highlightRef = useRef(null);

  const schema = useMemo(() => parseSqlSchema(sql), [sql]);
  const findings = useMemo(() => checkSqlSchema(schema), [schema]);
  const checks = useMemo(() => summarizeGroups(groupFindings(findings)), [findings]);
  const worst = useMemo(() => {
    const found = new Map();
    findings.forEach(({ table, severity }) => { if (severity !== "info" && found.get(table) !== "error") found.set(table, severity); });
    return found;
  }, [findings]);
  const { tables, links } = schema;
  const known = links.filter((link) => link.to);
  const dirty = sql !== savedSql;
  useEffect(() => { if (sql !== SQL_STARTER || readStudioDraft("sql") !== null) writeStudioDraft("sql", sql); }, [sql]);
  // Nothing is lost by closing: the SQL is still there when the studio is opened again.
  const close = useCallback(() => onClose?.(), [onClose]);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => closeOnEscape(() => closeRef.current()), []);

  const showLine = (line) => {
    const editor = editorRef.current;
    if (!editor || line === undefined) return;
    const start = sql.split("\n").slice(0, line).reduce((sum, text) => sum + text.length + 1, 0);
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(start, start);
    editor.scrollTop = Math.max(0, (line - 2) * fontSize * LINE_HEIGHT);
    editor.scrollLeft = 0;
    editor.scrollIntoView({ block: "nearest" });
    setShown({ line, sql });
  };
  const showTable = (id) => { setSelected(id); showLine(tables.find((table) => table.id === id)?.line); };

  const importSql = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setMessage({ text: `${file.name} is too large, most likely because it holds data. Export only the structure: pg_dump --schema-only, or mysqldump --no-data.`, error: true }); return; }
    try {
      const text = await file.text();
      const found = parseSqlSchema(text).tables.length;
      if (!found) throw new Error("it has no CREATE TABLE statement.");
      setSql(text);
      setSavedSql(text);
      setSelected("");
      setMessage({ text: `Imported ${file.name}: ${plural(found, "table")}.` });
    } catch (cause) { setMessage({ text: `${file.name} was not imported: ${cause?.message || "it could not be read."}`, error: true }); }
  };
  const exportSql = () => {
    const url = URL.createObjectURL(new Blob([sql.endsWith("\n") ? sql : `${sql}\n`], { type: "application/sql;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "schema.sql";
    anchor.click();
    URL.revokeObjectURL(url);
    setSavedSql(sql);
    setMessage({ text: "schema.sql downloaded." });
  };
  const createDiagram = async (target) => {
    try {
      if (await onCreateDiagram?.(schema, { target }) === false) return;
      setSavedSql(sql);
      close();
    } catch (cause) { setMessage({ text: cause?.message || "Could not create the diagram.", error: true }); }
  };
  const handleKeyDown = (event) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    // The new line starts where this one does, and further in after an opening bracket.
    const editor = event.currentTarget;
    const before = sql.slice(0, editor.selectionStart);
    const line = before.slice(before.lastIndexOf("\n") + 1);
    const inserted = `\n${line.match(/^\s*/)[0]}${line.trimEnd().endsWith("(") ? "  " : ""}`;
    event.preventDefault();
    const caret = editor.selectionStart + inserted.length;
    const next = before + inserted + sql.slice(editor.selectionEnd);
    replaceEditorText(editor, () => setSql(next), caret);
  };

  const coloured = useMemo(() => colourSql(sql), [sql]);
  const lineCount = coloured.length;
  const lineNumbers = useMemo(() => Array.from({ length: lineCount }, (_, i) => <span key={i}>{i + 1}</span>), [lineCount]);
  const highlighted = useMemo(() => coloured.map((pieces, i) => (
    <span className={shown?.sql === sql && shown.line === i ? "docker-yaml-line devops-shown-line" : "docker-yaml-line"} key={i}>
      {pieces.map((piece, k) => <span key={k} className={piece.className}>{piece.text}</span>)}{"\n"}
    </span>
  )), [coloured, shown, sql]);
  const text = { fontSize: `${fontSize}px`, lineHeight: LINE_HEIGHT };

  return <div className="docker-studio-overlay docker-studio-k8s-layout" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="docker-studio docker-studio-yaml-first sql-studio" role="dialog" aria-modal="true" aria-labelledby="sql-studio-title">
      <header className="docker-studio-header docker-studio-header-compact">
        <h1 id="sql-studio-title" className="devops-sr-only">SQL Studio</h1>
        <img className="devops-mark" src="/sketchizi-icon.svg" alt="" />
        <StudioSwitch active="sql" onSwitch={onSwitch} />
        <div className="docker-studio-toolbar-context" aria-label="Schema summary">
          <strong>{schema.name || DIALECT_NAMES[schema.dialect] || "Database"}</strong>
          <span>{plural(tables.length, "table")} · {plural(known.length, "link")}</span>
          {dirty && <em>Edited</em>}
        </div>
        <div className="docker-studio-toolbar-actions" role="group" aria-label="SQL actions">
          <input ref={fileInputRef} type="file" accept=".sql,.ddl,.txt,application/sql,text/plain" hidden onChange={importSql} aria-label="Import a SQL file" />
          <button type="button" className="docker-studio-secondary" onClick={() => fileInputRef.current?.click()}>Import SQL</button>
          <button type="button" className="docker-studio-secondary" onClick={exportSql} disabled={!sql.trim()}>Export SQL</button>
          <DiagramActions prefix="docker-studio" canvas={canvas} blankStart={blankStart} onCreate={createDiagram} disabled={!tables.length} />
        </div>
        <button type="button" className="docker-studio-close" onClick={close} aria-label="Close SQL Studio">×</button>
      </header>
      <div className="docker-studio-k8s-workspace">
        <section className="docker-studio-yaml-pane" aria-label="SQL editor">
          <div className="docker-studio-pane-heading">
            <div><h2>SQL</h2></div>
            <div className="docker-studio-font-controls">
              <button type="button" onClick={() => setFontSize((size) => Math.max(10, size - 1))} disabled={fontSize <= 10} aria-label="Decrease SQL font size">A−</button>
              <output>{fontSize}px</output>
              <button type="button" onClick={() => setFontSize((size) => Math.min(20, size + 1))} disabled={fontSize >= 20} aria-label="Increase SQL font size">A+</button>
            </div>
          </div>
          <div className="docker-studio-yaml-shell" style={{ "--ds-gutter": `${editorGutter(lineCount, fontSize)}px` }}>
            <div className="docker-studio-yaml-gutter" aria-hidden="true" style={text}><div style={{ transform: `translateY(-${scrollTop}px)` }}>{lineNumbers}</div></div>
            <pre className="docker-studio-yaml-highlight" aria-hidden="true" ref={highlightRef} style={text}>{highlighted}</pre>
            <textarea ref={editorRef} className="docker-studio-yaml-input" aria-label="SQL" value={sql} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" style={text}
              onChange={(event) => { setSql(event.target.value); setMessage(null); }} onKeyDown={handleKeyDown}
              onScroll={(event) => { setScrollTop(event.target.scrollTop); if (highlightRef.current) { highlightRef.current.scrollTop = event.target.scrollTop; highlightRef.current.scrollLeft = event.target.scrollLeft; } }} />
          </div>
          <div className="docker-studio-yaml-status"><span>{lineCount} lines</span>{schema.dialect && <span>{DIALECT_NAMES[schema.dialect]}</span>}</div>
        </section>
        <aside className="docker-studio-resource-pane" aria-label="What the SQL describes">
          <StudioTabs label="SQL Studio views" active={tab} onSelect={setTab} tabs={[
            { id: "tables", label: "Tables", count: tables.length },
            { id: "links", label: "Links", count: known.length },
            { id: "validation", label: "Validation", count: checks.count, tone: checks.severity },
          ]} />
          {!tables.length && tab !== "validation" && <div className="docker-studio-empty-check">Write or paste a CREATE TABLE statement to see its table here.</div>}
          {tab === "tables" && tables.length > 0 && <div className="devops-tiles" aria-label="Tables">
            {tables.map((table) => {
              const join = isJoinTable(schema, table);
              const about = [plural(table.columns.length, "column"), join ? "joins other tables" : ""].filter(Boolean).join(" · ");
              return <article key={table.id} className={selected === table.id ? "devops-tile is-selected" : "devops-tile"}>
                <button type="button" className="devops-tile-main" onClick={() => showTable(table.id)} aria-pressed={selected === table.id} title={`${table.id}\n${about}`}>
                  <img src={TABLE_ICONS[join ? "join" : "table"]} alt="" />
                  <span><strong>{table.id}</strong><small>{about}</small></span>
                  {worst.has(table.id) && <i className={`is-${worst.get(table.id)}`} role="img" aria-label={worst.get(table.id) === "error" ? "Has an error" : "Has a warning"} />}
                </button>
              </article>;
            })}
          </div>}
          {tab === "links" && tables.length > 0 && <section className="devops-links sql-links" aria-label="Links between tables">
            {!links.length && <p className="devops-none">No table points to another one (REFERENCES or FOREIGN KEY).</p>}
            <dl>{links.map((link, index) => <div key={index}>
              <dt><button type="button" onClick={() => showLine(link.line)} title="Show in the SQL">{link.from}.{link.columns.join(", ")} <span aria-label="points to">→</span> {link.to || link.target}{link.toColumns.length > 0 && `.${link.toColumns.join(", ")}`}</button></dt>
              <dd className={link.to ? "" : "is-missing"}>{link.to ? describeLink(link) : `${link.target} is not in this file.`}</dd>
            </div>)}</dl>
          </section>}
          {tab === "validation" && (tables.length || findings.length
            ? <StudioFindings findings={findings} nameOf={(resource) => resource} onOpen={(resource) => showLine(findings.find((finding) => finding.resource === resource)?.line)} />
            : <div className="docker-studio-empty-check">Write or paste a CREATE TABLE statement to have it checked.</div>)}
        </aside>
      </div>
      {message && <div className={message.error ? "docker-studio-message error" : "docker-studio-message"} role={message.error ? "alert" : "status"}>{message.text}</div>}
    </section>
  </div>;
}
