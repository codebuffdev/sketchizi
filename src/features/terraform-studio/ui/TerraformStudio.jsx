import TextStudio, { StudioLinks, StudioTile } from "../../devops/TextStudio.jsx";
import { colourLines } from "../../devops/StudioEditor.jsx";
import { tokenizeHcl } from "../hcl.js";
import { compareTerraform } from "../terraformComparison.js";
import { terraformIcon } from "../terraformDiagramScene.js";
import { checkTerraform } from "../terraformFindings.js";
import { joinTerraformFiles } from "../terraformFiles.js";
import { parseTerraform } from "../terraformProject.js";
import { TERRAFORM_STARTER } from "../terraformStarter.js";
import { describeTerraformLink } from "../terraformWords.js";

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

const STUDIO = {
  id: "terraform", title: "Terraform", starter: TERRAFORM_STARTER, colour: colourHcl, opens: /[{[(]$/,
  parse: parseTerraform, check: checkTerraform, compare: compareTerraform, canDraw: (project) => project.cards.length > 0, hasContent: (project) => project.nodes.size > 0,
  summary: (project) => ({ words: `${plural(project.cards.length, "resource")}, ${plural(project.links.length, "link")}` }),
  files: { accept: ".tf,.tofu,.hcl,text/plain", many: true, title: "Pick all .tf files of a project at once", join: joinTerraformFiles, nothing: "There is no resource or module" },
  build: (project) => (scenes) => scenes.buildTerraformScene(project), lineOf: (project, id) => project.nodes.get(id)?.line, nameOf: (project, id) => project.nodes.get(id)?.title || project.nodes.get(id)?.name || id,
  exportName: "main.tf", empty: "Write or paste a resource block",
  tabs: (project) => [{ id: "resources", label: "Resources", count: project.cards.length }, { id: "links", label: "Links", count: project.links.length }],
};

/** Terraform on the right, what it builds on the left, and a button that draws it. */
export default function TerraformStudio(props) {
  return <TextStudio studio={STUDIO} {...props}>{({ tab, model: { cards, links, nodes }, worst, selected, select }) => {
    if (tab === "links") {
      return <StudioLinks label="Links between resources" none="No resource leads to another one." onOpen={(line) => select("", line)}
        links={links.map((link) => ({ key: `${link.from}>${link.to}`, from: nodes.get(link.from).title, to: nodes.get(link.to).title, words: describeTerraformLink(link, nodes), line: link.line }))} />;
    }
    const helpers = [...nodes.values()].filter((node) => node.fold && node.mode !== "data" && !node.off);
    const tile = (node) => {
      const about = [node.label, node.many === "several" ? "several" : node.many > 1 ? `${node.many}×` : "", ...(node.facts || [])].filter(Boolean).join(" · ");
      return <StudioTile key={node.id} icon={terraformIcon(node)} name={node.title || node.name} about={about} title={`${node.id}\n${about}`} selected={selected === node.id} problem={worst.get(node.id)} onClick={() => select(node.id, node.line)} />;
    };
    return <>
      <div className="devops-tiles" aria-label="Resources in the diagram">{cards.map(tile)}</div>
      {helpers.length > 0 && <details className="terraform-helpers">
        <summary>{plural(helpers.length, "supporting resource")}</summary>
        <p className="devops-none">Networks, rules, roles and settings. In the diagram they are boxes, arrows and details instead of cards.</p>
        <div className="devops-tiles">{helpers.map(tile)}</div>
      </details>}
    </>;
  }}</TextStudio>;
}
