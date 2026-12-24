import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StudioSwitch from "../../devops/StudioSwitch.jsx";
import StudioTabs from "../../devops/StudioTabs.jsx";
import StudioFindings from "../../devops/StudioFindings.jsx";
import DiagramActions from "../../devops/DiagramActions.jsx";
import StudioEditor, { colourLines } from "../../devops/StudioEditor.jsx";
import { readStudioDraft, writeStudioDraft } from "../../devops/devopsStudio.js";
import { closeOnEscape } from "../../hud/popoverEscape.js";
import { groupFindings, summarizeGroups, worstByResource } from "../../studio-validation/findingGroups.js";
import { tokenizeHcl } from "../hcl.js";
import { terraformIcon } from "../terraformDiagramScene.js";
import { checkTerraform } from "../terraformFindings.js";
import { joinTerraformFiles } from "../terraformFiles.js";
import { parseTerraform } from "../terraformProject.js";
import { PROVIDERS } from "../terraformTypes.js";
import { TERRAFORM_STARTER } from "../terraformStarter.js";
import { describeTerraformLink } from "../terraformWords.js";
import "../../docker-compose/ui/docker-compose-studio.css"; // the frame, the editor and the bars are the same

const CLASSES = { comment: "docker-yaml-comment", text: "docker-yaml-string", heredoc: "docker-yaml-string", number: "docker-yaml-number", key: "docker-yaml-key", word: "docker-yaml-value", sign: "docker-yaml-punctuation" };
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** The first word of a line names an attribute or a block. */
function colourHcl(source) {
  let first = true;
  const tokens = tokenizeHcl(source).map((token) => {
    const kind = token.kind === "word" && first ? "key" : token.kind;
    first = token.kind === "newline" || (first && token.kind === "comment");
    return { ...token, kind };
  });
  return colourLines(source, tokens, (token) => CLASSES[token.kind] || "");
}

/** Terraform on the right, what it builds on the left, and a button that draws it. Looks and works like the other studios. */
export default function TerraformStudio({ onClose, onCreateDiagram, onSwitch, canvas = null, blankStart = false }) {
  const [text, setText] = useState(() => readStudioDraft("terraform") ?? TERRAFORM_STARTER);
  const [savedText, setSavedText] = useState(TERRAFORM_STARTER);
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState("resources");
  const [message, setMessage] = useState(null); // { text, error }
  const fileInputRef = useRef(null);
  const editorRef = useRef(null);

  const project = useMemo(() => parseTerraform(text), [text]);
  const findings = useMemo(() => checkTerraform(project), [project]);
  const checks = useMemo(() => summarizeGroups(groupFindings(findings)), [findings]);
  const worst = useMemo(() => worstByResource(findings), [findings]);
  const { cards, links, nodes } = project;
  const helpers = useMemo(() => [...nodes.values()].filter((node) => node.fold && node.mode !== "data" && !node.off), [nodes]);
  const dirty = text !== savedText;
  useEffect(() => { if (text !== TERRAFORM_STARTER || readStudioDraft("terraform") !== null) writeStudioDraft("terraform", text); }, [text]);
  // Nothing is lost by closing: the text is still there when the studio is opened again.
  const close = useCallback(() => onClose?.(), [onClose]);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => closeOnEscape(() => closeRef.current()), []);

  const showLine = (line) => editorRef.current?.showLine(line);
  const showNode = (id) => { setSelected(id); showLine(nodes.get(id)?.line); };

  const importFiles = async (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = "";
    if (!files.length) return;
    try {
      const joined = await joinTerraformFiles(files);
      const found = parseTerraform(joined.text).nodes.size;
      if (!found) throw new Error(`There is no resource or module in ${files.length === 1 ? files[0].name : "these files"}.`);
      setText(joined.text);
      setSavedText(joined.text);
      setSelected("");
      setMessage({ text: `Imported ${files.length === 1 ? files[0].name : plural(joined.count, "file")}.${joined.skipped.length ? ` Left out: ${joined.skipped.join(", ")}.` : ""}` });
    } catch (cause) { setMessage({ text: `Nothing was imported. ${cause?.message || "The file could not be read."}`, error: true }); }
  };
  const exportText = () => {
    const url = URL.createObjectURL(new Blob([text.endsWith("\n") ? text : `${text}\n`], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "main.tf";
    anchor.click();
    URL.revokeObjectURL(url);
    setSavedText(text);
    setMessage({ text: "main.tf downloaded." });
  };
  const createDiagram = async (target) => {
    try {
      if (await onCreateDiagram?.(project, { target }) === false) return;
      setSavedText(text);
      close();
    } catch (cause) { setMessage({ text: cause?.message || "Could not create the diagram.", error: true }); }
  };
  const tile = (node) => {
    const about = [node.label, node.many === "several" ? "several" : node.many > 1 ? `${node.many}×` : "", ...(node.facts || [])].filter(Boolean).join(" · ");
    return <article key={node.id} className={selected === node.id ? "devops-tile is-selected" : "devops-tile"}>
      <button type="button" className="devops-tile-main" onClick={() => showNode(node.id)} aria-pressed={selected === node.id} title={`${node.id}\n${about}`}>
        <img src={terraformIcon(node)} alt="" />
        <span><strong>{node.title || node.name}</strong><small>{about}</small></span>
        {worst.has(node.id) && <i className={`is-${worst.get(node.id)}`} role="img" aria-label={worst.get(node.id) === "error" ? "Has an error" : "Has a warning"} />}
      </button>
    </article>;
  };

  return <div className="docker-studio-overlay docker-studio-k8s-layout" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="docker-studio docker-studio-yaml-first terraform-studio" role="dialog" aria-modal="true" aria-labelledby="terraform-studio-title">
      <header className="docker-studio-header docker-studio-header-compact">
        <h1 id="terraform-studio-title" className="devops-sr-only">Terraform Studio</h1>
        <img className="devops-mark" src="/sketchizi-icon.svg" alt="" />
        <StudioSwitch active="terraform" onSwitch={onSwitch} />
        <div className="docker-studio-toolbar-context" aria-label="Project summary">
          <strong>{project.providers.map(({ id }) => PROVIDERS[id] || id).join(" and ") || "Terraform"}</strong>
          <span>{plural(cards.length, "resource")} · {plural(links.length, "link")}</span>
          {dirty && <em>Edited</em>}
        </div>
        <div className="docker-studio-toolbar-actions" role="group" aria-label="Terraform actions">
          <input ref={fileInputRef} type="file" multiple accept=".tf,.tofu,.hcl,text/plain" hidden onChange={importFiles} aria-label="Import Terraform files" />
          <button type="button" className="docker-studio-secondary" onClick={() => fileInputRef.current?.click()} title="Pick all .tf files of a project at once">Import .tf files</button>
          <button type="button" className="docker-studio-secondary" onClick={exportText} disabled={!text.trim()}>Export</button>
          <DiagramActions prefix="docker-studio" canvas={canvas} blankStart={blankStart} onCreate={createDiagram} disabled={!cards.length} />
        </div>
        <button type="button" className="docker-studio-close" onClick={close} aria-label="Close Terraform Studio">×</button>
      </header>
      <div className="docker-studio-k8s-workspace">
        <StudioEditor ref={editorRef} name="Terraform" value={text} onChange={(next) => { setText(next); setMessage(null); }} colour={colourHcl} opens={/[{[(]$/} />
        <aside className="docker-studio-resource-pane" aria-label="What the Terraform builds">
          <StudioTabs label="Terraform Studio views" active={tab} onSelect={setTab} tabs={[
            { id: "resources", label: "Resources", count: cards.length },
            { id: "links", label: "Links", count: links.length },
            { id: "validation", label: "Validation", count: checks.count, tone: checks.severity },
          ]} />
          {!nodes.size && tab !== "validation" && <div className="docker-studio-empty-check">Write or paste a resource block to see it here.</div>}
          {tab === "resources" && nodes.size > 0 && <>
            <div className="devops-tiles" aria-label="Resources in the diagram">{cards.map(tile)}</div>
            {helpers.length > 0 && <details className="terraform-helpers">
              <summary>{plural(helpers.length, "supporting resource")}</summary>
              <p className="devops-none">Networks, rules, roles and settings. In the diagram they are boxes, arrows and details instead of cards.</p>
              <div className="devops-tiles">{helpers.map(tile)}</div>
            </details>}
          </>}
          {tab === "links" && nodes.size > 0 && <section className="devops-links sql-links" aria-label="Links between resources">
            {!links.length && <p className="devops-none">No resource leads to another one.</p>}
            <dl>{links.map((link) => <div key={`${link.from}>${link.to}`}>
              <dt><button type="button" onClick={() => showLine(link.line)} title="Show in the Terraform">{nodes.get(link.from).title} <span aria-label="to">→</span> {nodes.get(link.to).title}</button></dt>
              <dd>{describeTerraformLink(link, nodes)}</dd>
            </div>)}</dl>
          </section>}
          {tab === "validation" && (text.trim()
            ? <StudioFindings findings={findings} nameOf={(resource) => resource} onOpen={(resource) => showLine(findings.find((finding) => finding.resource === resource)?.line)} />
            : <div className="docker-studio-empty-check">Write or paste a resource block to have it checked.</div>)}
        </aside>
      </div>
      {message && <div className={message.error ? "docker-studio-message error" : "docker-studio-message"} role={message.error ? "alert" : "status"}>{message.text}</div>}
    </section>
  </div>;
}
