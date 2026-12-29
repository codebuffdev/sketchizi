import { useIncomingFiles } from "../../devops/useIncomingFiles.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StudioBack from "../../devops/StudioBack.jsx";
import StudioDiagram from "../../devops/StudioDiagram.jsx";
import StudioSwitch from "../../devops/StudioSwitch.jsx";
import StudioTabs from "../../devops/StudioTabs.jsx";
import StudioDivider from "../../devops/StudioDivider.jsx";
import StudioFindings from "../../devops/StudioFindings.jsx";
import DiagramActions from "../../devops/DiagramActions.jsx";
import StudioEditor, { colourLines } from "../../devops/StudioEditor.jsx";
import StudioCompare from "../../devops/compare/StudioCompare.jsx";
import { readStudioDraft, writeStudioDraft } from "../../devops/devopsStudio.js";
import { closeOnEscape } from "../../hud/popoverEscape.js";
import { groupFindings, summarizeGroups } from "../../studio-validation/findingGroups.js";
import { compareSql } from "../sqlComparison.js";
import { checkSqlSchema } from "../sqlFindings.js";
import { DIALECT_NAMES, TABLE_ICONS, isJoinTable } from "../sqlDiagramScene.js";
import { parseSqlSchema } from "../sqlSchema.js";
import { SQL_STARTER } from "../sqlStarter.js";
import { tokenizeSql } from "../sqlTokens.js";
import { describeLink } from "../sqlWords.js";
import "../../docker-compose/ui/docker-compose-studio.css"; // the frame, the editor and the bars are the same

/** A dump with its data can be huge, and only the tables are needed. */
const MAX_FILE_BYTES = 2_000_000;
const KEYWORDS = new Set("CREATE TABLE ALTER ADD COLUMN CONSTRAINT PRIMARY KEY FOREIGN REFERENCES UNIQUE NOT NULL DEFAULT CHECK INDEX ON DELETE UPDATE CASCADE RESTRICT SET ACTION NO IF EXISTS DROP RENAME TO TYPE AS ENUM ONLY USING GENERATED ALWAYS BY IDENTITY AUTO_INCREMENT AUTOINCREMENT INSERT INTO VALUES COMMENT IS WITH ENGINE CHARACTER COLLATE USE DATABASE GO AND OR IN BEGIN COMMIT PARTITION OF".split(" "));
const CLASSES = { comment: "docker-yaml-comment", text: "docker-yaml-string", number: "docker-yaml-number", name: "docker-yaml-value", sign: "docker-yaml-punctuation" };
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const colourSql = (sql) => colourLines(sql, tokenizeSql(sql), (token, text) => (token.kind === "word" ? (KEYWORDS.has(text.toUpperCase()) ? "docker-yaml-key" : "docker-yaml-value") : CLASSES[token.kind]));

/** SQL on the right, what it means on the left, and a button that draws it. Looks and works like the other studios. */
export default function SqlStudio({ onClose, onCreateDiagram, onCompare, onSwitch, diagramTabs = [], blankStart = false, incomingFiles = null }) {
  const [comparing, setComparing] = useState(null); // what draws the comparison, once there is one
  const [sql, setSql] = useState(() => readStudioDraft("sql") ?? SQL_STARTER);
  const [savedSql, setSavedSql] = useState(SQL_STARTER);
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState("diagram");
  const [fileName, setFileName] = useState("schema.sql");
  const [message, setMessage] = useState(null); // { text, error }
  const fileInputRef = useRef(null);
  const editorRef = useRef(null);

  const schema = useMemo(() => parseSqlSchema(sql), [sql]);
  const findings = useMemo(() => checkSqlSchema(schema), [schema]);
  const checks = useMemo(() => summarizeGroups(groupFindings(findings)), [findings]);
  const worst = useMemo(() => {
    const found = new Map();
    findings.forEach(({ table, severity }) => { if (severity !== "info" && found.get(table) !== "error") found.set(table, severity); });
    return found;
  }, [findings]);
  const { tables, links } = schema;
  const build = useMemo(() => (schema.tables.length ? (scenes) => scenes.buildSqlScene(schema) : null), [schema]);
  const known = links.filter((link) => link.to);
  const dirty = sql !== savedSql;
  useEffect(() => { if (sql !== SQL_STARTER || readStudioDraft("sql") !== null) writeStudioDraft("sql", sql); }, [sql]);
  // Nothing is lost by closing: the SQL is still there when the studio is opened again.
  const close = useCallback(() => onClose?.(), [onClose]);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => closeOnEscape(() => closeRef.current()), []);

  const showLine = (line, name) => editorRef.current?.showLine(line, name);
  const showTable = (id) => { setSelected(id); showLine(tables.find((table) => table.id === id)?.line, id); };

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
      setFileName(file.name);
      setMessage({ text: `Imported ${file.name}: ${plural(found, "table")}.` });
    } catch (cause) { setMessage({ text: `${file.name} was not imported: ${cause?.message || "it could not be read."}`, error: true }); }
  };
  useIncomingFiles(incomingFiles, importSql);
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
  const createComparison = async (comparison, target) => {
    if (await onCompare?.("sql", comparison, { target }) === false) return false;
    close();
    return true;
  };

  return <div className="docker-studio-overlay docker-studio-k8s-layout" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="docker-studio docker-studio-yaml-first sql-studio" role="dialog" aria-modal="true" aria-labelledby="sql-studio-title">
      <header className="docker-studio-header docker-studio-header-compact">
        <h1 id="sql-studio-title" className="devops-sr-only">SQL Studio</h1>
        <StudioBack studio="SQL Studio" onClick={close} />
        <StudioSwitch active="sql" onSwitch={onSwitch} />
        <div className="docker-studio-toolbar-context" aria-label="Schema summary">
          <span>{plural(tables.length, "table")}, {plural(known.length, "link")}</span>
        </div>
        <div className="docker-studio-toolbar-actions" role="group" aria-label="SQL actions">
          <input ref={fileInputRef} type="file" accept=".sql,.ddl,.txt,application/sql,text/plain" hidden onChange={importSql} aria-label="Import a SQL file" />
          <button type="button" className="docker-studio-secondary" onClick={() => fileInputRef.current?.click()}>Import file</button>
          <button type="button" className="docker-studio-secondary" onClick={exportSql} disabled={!sql.trim()}>Export SQL</button>
          <DiagramActions prefix="docker-studio" comparing={tab === "compare" ? comparing || {} : null} tabs={diagramTabs} blankStart={blankStart} onCreate={createDiagram} disabled={!tables.length} />
        </div>
      </header>
      <div className="docker-studio-k8s-workspace">
        <StudioEditor ref={editorRef} name="SQL" file={fileName} edited={dirty} value={sql} onChange={(text) => { setSql(text); setMessage(null); }} colour={colourSql} opens={/\($/} status={schema.dialect && <span>{DIALECT_NAMES[schema.dialect]}</span>} />
        <StudioDivider />
        <aside className="docker-studio-resource-pane" aria-label="What the SQL describes">
          <StudioTabs label="SQL Studio views" active={tab} onSelect={setTab} tabs={[{ id: "diagram", label: "Diagram" }, { id: "list", label: "List" }, { id: "compare", label: "Compare" }]} checks={sql.trim() ? checks : null} />
          {tab === "diagram" && <StudioDiagram build={build} selected={selected} onSelect={showTable} nameOf={(id) => id} problemOf={(id) => worst.get(id)} empty="Write or paste a CREATE TABLE statement to see its table here." />}
          {tab === "compare" && <StudioCompare id="sql" text={sql} onText={(text) => { setSql(text); setMessage(null); }} compare={compareSql} accept=".sql,.ddl,.txt,application/sql,text/plain" onOpen={(item) => showTable(item.open)} onCreate={createComparison} onReady={setComparing} />}
          {!tables.length && tab === "list" && <div className="docker-studio-empty-check">Write or paste a CREATE TABLE statement to see its table here.</div>}
          {tab === "list" && tables.length > 0 && <div className="devops-tiles" aria-label="Tables">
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
          {tab === "list" && tables.length > 0 && <section className="devops-links sql-links devops-list-part" aria-label="Links between tables">
            <h3>Links <span>{links.length}</span></h3>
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
