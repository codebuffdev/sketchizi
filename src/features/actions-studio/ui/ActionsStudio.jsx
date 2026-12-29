import TextStudio, { StudioLinks, StudioTile } from "../../devops/TextStudio.jsx";
import { jobFacts, jobIcon, jobKind } from "../workflowDiagramScene.js";
import { compareWorkflows } from "../workflowComparison.js";
import { joinWorkflowFiles } from "../workflowFiles.js";
import { checkWorkflows } from "../workflowFindings.js";
import { parseWorkflows } from "../workflowModel.js";
import { WORKFLOW_STARTER } from "../workflowStarter.js";
import { describeWorkflowLink } from "../workflowWords.js";
import { colourYaml } from "../yamlColours.js";

const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;
/** The job or workflow a card stands for; the card of an environment belongs to its job. */
const partOf = ({ workflows, jobs }, id) => jobs.find((job) => job.id === id.replace(/:environment$/, "")) || workflows.find((workflow) => workflow.id === id);
const STUDIO = {
  id: "actions", title: "GitHub Actions", editorName: "Workflow YAML", starter: WORKFLOW_STARTER, colour: colourYaml, opens: /(?::|:\s*[|>][+-]?)$/,
  parse: parseWorkflows, check: checkWorkflows, compare: compareWorkflows, canDraw: (model) => model.jobs.length > 0,
  summary: ({ jobs }) => ({ words: `${plural(jobs.length, "job")}, ${plural(jobs.reduce((sum, job) => sum + job.steps.length, 0), "step")}` }),
  files: { accept: ".yml,.yaml", many: true, title: "Pick all files from .github/workflows at once", join: joinWorkflowFiles, nothing: "There is no workflow with jobs" },
  build: (model) => (scenes) => scenes.buildWorkflowScene(model), lineOf: (model, id) => partOf(model, id)?.onLine ?? partOf(model, id)?.line, nameOf: (model, id) => partOf(model, id)?.name || "",
  problemKey: ({ workflows, jobs }, id) => { const job = jobs.find((item) => item.id === id); return job ? (workflows.length > 1 ? `${workflows[job.workflow].name} / ${job.key}` : job.key) : id; },
  exportName: "workflow.yml", empty: "Write or paste a workflow",
  tabs: ({ jobs, links }) => [{ id: "jobs", label: "Jobs", count: jobs.length }, { id: "order", label: "Order", count: links.filter((link) => link.kind !== "start").length }],
};

/** Workflows on the right, their jobs and steps on the left, and a button that draws them. */
export default function ActionsStudio(props) {
  return <TextStudio studio={STUDIO} {...props}>{({ tab, model: { workflows, jobs, links }, worst, selected, select }) => {
    if (tab === "order") {
      const named = (id) => jobs.find((job) => job.id === id) || workflows.find((workflow) => workflow.id === id);
      return <StudioLinks label="What waits for what" none="No job waits for another one. They all start at the same time." onOpen={(line) => select("", line)}
        links={links.filter((link) => link.kind !== "start").map((link) => ({ key: `${link.from}>${link.to}`, from: named(link.from).name, to: named(link.to).name, words: describeWorkflowLink(link, named), line: link.line }))} />;
    }
    const problem = (workflow, job) => worst.get(workflows.length > 1 ? `${workflow.name} / ${job.key}` : job.key);
    return workflows.filter((workflow) => workflow.jobs.length).map((workflow) => <section key={workflow.id} className="actions-workflow" aria-label={workflow.name}>
      <button type="button" className="actions-workflow-start" onClick={() => select(workflow.id, workflow.onLine)} title="Show in the text">
        <strong>{workflows.length > 1 ? workflow.name : "Starts with"}</strong> <span>{workflow.triggers.map((trigger) => trigger.words).join(" · ") || "Nothing yet"}</span>
      </button>
      <div className="devops-tiles">{workflow.jobs.map((job) => {
        const about = [jobKind(job.kind), ...jobFacts(job), job.steps.length ? plural(job.steps.length, "step") : ""].filter(Boolean).join(" · ");
        return <StudioTile key={job.id} icon={jobIcon(job.kind)} name={job.name} about={about} title={[about, ...job.steps.map((step) => `${step.label}. ${step.words}`)].join("\n")} selected={selected === job.id} problem={problem(workflow, job)} onClick={() => select(job.id, job.line)} />;
      })}</div>
    </section>);
  }}</TextStudio>;
}
