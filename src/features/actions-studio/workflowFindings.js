// What is worth a second look in a workflow. Only what the text itself shows.
import { actionOf } from "./workflowModel.js";

/** Pictures of machines that GitHub no longer offers (github.com/actions/runner-images, December 2026). */
const RETIRED_RUNNER = /^(?:ubuntu-(?:16|18|20)\.04|macos-(?:10\.15|11|12|13|14)(?:-(?:large|xlarge))?|windows-(?:2016|2019))$/;
/** Versions that fail on github.com since the services behind them were switched off. */
const RETIRED_ACTION = { "actions/upload-artifact": /^v[123](?:\.|$)/, "actions/download-artifact": /^v[123](?:\.|$)/, "actions/cache": /^v[12](?:\.|$)/ };
/** What a stranger can write: the title of an issue, the name of a branch. */
const FOREIGN = /\$\{\{[^}]*\bgithub\.(?:head_ref|event\.(?:issue|pull_request|comment|review|review_comment|discussion|head_commit|workflow_run)\.(?:title|body|message|head_branch|head\.ref|head\.label|author\.(?:name|email)))\b[^}]*\}\}/;
const SECRET_NAME = /(?:password|passwd|secret|token|api_?key|private_?key)$/i;
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** `[{ id, severity, message, remediation, resource, line }]`, the worst first. `resource` is a job, or a workflow. */
export function checkWorkflows({ workflows, errors }) {
  const findings = [];
  const add = (severity, message, remediation, resource, line) => findings.push({ id: `gha:${findings.length}`, severity, message, remediation, resource, line });
  errors.forEach(({ line, message }) => add("error", message, "", `Line ${line + 1}`, line));
  const secretsWritten = (env, resource, line) => {
    if (!isRecord(env)) return;
    Object.entries(env).forEach(([name, value]) => { if (SECRET_NAME.test(name) && typeof value === "string" && value.length > 5 && !value.includes("${{")) add("warning", "A password or token is written in the file", "Everyone who can read the repository can read it. Save it as a secret and use ${{ secrets.NAME }}.", resource, line); });
  };
  workflows.forEach((workflow) => {
    const { raw, jobs, triggers } = workflow;
    const nameOf = (job) => (workflows.length > 1 ? `${workflow.name} / ${job.key}` : job.key);
    if (!workflow.hasOn) add("error", "The workflow never starts", "Add on:, for example on: push.", workflow.name, workflow.line);
    if (!jobs.length) add("error", "The workflow has no jobs", "Add jobs: with at least one job.", workflow.name, workflow.line);
    if (raw.permissions === "write-all") add("warning", "Every job may change everything in the repository", "Replace write-all by the permissions that are needed, for example contents: read.", workflow.name, workflow.line);
    else if (jobs.length && raw.permissions === undefined && jobs.some((job) => job.raw.permissions === undefined)) add("info", "The permissions are not set", "Add permissions: contents: read at the top. Otherwise the settings of the repository decide.", workflow.name, workflow.line);
    triggers.filter((trigger) => /^\*(?:\/[1-4])?$/.test(String(trigger.cron || "x").trim().split(/\s+/)[0])).forEach(() => add("info", "The schedule asks for more than GitHub does", "GitHub starts a schedule at most every 5 minutes, and later when it is busy.", workflow.name, workflow.onLine));
    secretsWritten(raw.env, workflow.name, workflow.line);
    const strangers = triggers.some((trigger) => trigger.event === "pull_request_target");
    const keys = new Set(jobs.map((job) => job.key));
    jobs.forEach((job) => {
      const resource = nameOf(job);
      const say = (severity, message, remediation, line = job.line) => add(severity, message, remediation, resource, line);
      if (!job.valid) { say("error", "The job is empty", "Add runs-on: and steps:."); return; }
      job.needs.filter((key) => !keys.has(key)).forEach((key) => say("error", `Waits for a job that does not exist: ${key}`, "Check the name under needs:. It must be the key of the job, not its name.", job.needsLine));
      if (job.circular) say("error", "Waits for itself, over other jobs", "Remove one of the needs: in this circle.", job.needsLine);
      if (!job.uses && !job.raw["runs-on"]) say("error", "The job has no runs-on", "Say which machine it runs on, for example runs-on: ubuntu-latest.");
      if (!job.uses && !job.steps.length) say("error", "The job has no steps", "Add steps: with at least one step.");
      if (job.uses && job.steps.length) say("error", "A job that runs another workflow cannot have steps", "Move the steps to a job of their own.");
      const machines = [job.runner, ...job.matrix.axes.flatMap((axis) => axis.values)].flatMap((value) => value.split(", "));
      machines.filter((machine) => RETIRED_RUNNER.test(machine)).forEach((machine) => say("warning", `Runs on ${machine}, which GitHub no longer offers`, "The job waits and is then cancelled. Use a current one, for example ubuntu-latest."));
      if (!job.uses && job.timeout === undefined && job.steps.length) say("info", "No time limit", "A job that hangs runs for 6 hours. Add timeout-minutes: with a value that fits.");
      if (job.raw.permissions === "write-all") say("warning", "This job may change everything in the repository", "Name the permissions it needs instead of write-all.");
      secretsWritten(job.raw.env, resource, job.line);
      job.steps.forEach((step) => {
        const { uses, run } = step.raw;
        if (!uses && run === undefined && !["wait", "wait-all", "cancel"].some((key) => key in step.raw)) say("error", "A step does nothing", "Every step needs uses: or run:.", step.line);
        if (uses && run !== undefined) say("error", "A step has both uses and run", "Make two steps of it.", step.line);
        secretsWritten(step.raw.env, resource, step.line);
        if (typeof run === "string" && FOREIGN.test(run)) say("warning", "Text from strangers becomes part of a script", "The title of a pull request, for example, can hold commands. Put it in env: and use the variable in the script, in quotes.", step.line);
        if (typeof run === "string" && /::set-output\b|::save-state\b/.test(run)) say("warning", "Uses an old way to hand on a value", "Write it to the file instead: echo \"name=value\" >> \"$GITHUB_OUTPUT\".", step.line);
        if (/^\$\/.*@/.test(String(uses))) say("error", "An action of this repository has a version", "Leave out the part from @ on. $/ always takes the version that is running.", step.line);
        const action = actionOf(uses);
        if (!action) return;
        const id = `${action.owner}/${action.name}`;
        if (RETIRED_ACTION[id]?.test(action.version)) say("warning", `Uses ${id}@${action.version}, which no longer works on github.com`, "Use a newer version. Its page on GitHub says what changed.", step.line);
        if (!action.version) say("error", `Uses ${id} without a version`, "Add one, for example @v4.", step.line);
        else if (["main", "master", "HEAD", "develop"].includes(action.version)) say("warning", "Uses an action at its newest state", "A change there reaches you at once, also a bad one. Use a version or a commit.", step.line);
        else if (!["actions", "github"].includes(action.owner) && !/^[0-9a-f]{40}$/.test(action.version) && !action.version.includes("${{")) say("info", "Uses an action of somebody else by its version", "Its owner can move a version to other code. The number of a commit cannot be moved.", step.line);
        if (strangers && id === "actions/checkout" && /github\.(?:event\.pull_request\.head|head_ref)/.test(JSON.stringify(step.raw.with ?? ""))) say("warning", "Checks out code from strangers with your secrets at hand", "pull_request_target runs with write access. Use pull_request to build and test code from forks.", step.line);
      });
    });
  });
  const order = { error: 0, warning: 1, info: 2 };
  return findings.sort((a, b) => order[a.severity] - order[b.severity] || a.line - b.line);
}
