// What a GitHub Actions workflow does: when it starts, its jobs, what they wait for and what each step is. Read from the
// text alone; expressions only GitHub can work out are kept as they are written. No DOM.
import { LineCounter, isMap, isScalar, isSeq, parseAllDocuments } from "yaml";
import { scheduleWords } from "../kubernetes-studio/kubernetesFacts.js";
import { listOf } from "../diagram-tour/tourWords.js";

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const listFrom = (value) => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).filter((item) => ["string", "number", "boolean"].includes(typeof item)).map(String);
const isExpression = (value) => typeof value === "string" && /^\s*\$\{\{[\s\S]*\}\}\s*$/.test(value);
const plural = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;
const firstLetter = (text) => (text ? text[0].toUpperCase() + text.slice(1) : "");

const SETUPS = { node: "Node.js", python: "Python", java: "Java", go: "Go", dotnet: ".NET", ruby: "Ruby", php: "PHP", buildx: "Docker Buildx", bun: "Bun", deno: "Deno", uv: "uv", terraform: "Terraform", helm: "Helm", kubectl: "kubectl", gcloud: "gcloud", gradle: "Gradle", pnpm: "pnpm", qemu: "QEMU", "rust-toolchain": "Rust" };
const EVENTS = {
  pull_request: "Pull request", pull_request_target: "Pull request, with write access", workflow_dispatch: "Started by hand", workflow_call: "Called by another workflow", repository_dispatch: "Called through the API", release: "Release",
  merge_group: "Merge queue", issue_comment: "Comment on an issue", issues: "Issue", create: "New branch or tag", delete: "Deleted branch or tag", pull_request_review: "Review of a pull request", deployment_status: "Status of a deployment", push: "Push",
};

/** "actions/checkout@v4" → { owner, name, version }, null for a local path or a container. */
export function actionOf(uses) {
  const match = String(uses || "").match(/^([\w.-]+)\/([^@\s]+)(?:@(\S+))?$/);
  return match && !String(uses).startsWith(".") ? { owner: match[1], name: match[2], version: match[3] || "" } : null;
}

/** A step in a few words. */
export function stepWords(step) {
  if (!isRecord(step)) return "Empty step";
  return `${plainWords(step)}${step.background === true ? " (in the background)" : ""}`;
}
function plainWords(step) {
  if (isText(step.name)) return step.name.trim();
  if (step.wait !== undefined) return `Wait for ${listOf(listFrom(step.wait))}`;
  if ("wait-all" in step) return "Wait for everything in the background";
  if (step.cancel !== undefined) return `Stop ${step.cancel}`;
  const options = isRecord(step.with) ? step.with : {};
  const uses = String(step.uses || "");
  const action = actionOf(uses);
  if (action) {
    const id = `${action.owner}/${action.name}`;
    const setup = action.name.match(/^(?:setup-)?([\w-]+)$/)?.[1];
    if (id === "actions/checkout") return isText(options.repository) ? `Check out ${options.repository}` : "Check out the code";
    if (id === "actions/cache" || id.startsWith("actions/cache/")) return "Cache files";
    if (id === "actions/upload-artifact") return isText(options.name) ? `Upload artifact ${options.name}` : "Upload an artifact";
    if (id === "actions/download-artifact") return isText(options.name) ? `Download artifact ${options.name}` : "Download the artifacts";
    if (id === "docker/build-push-action") return options.push === true || isExpression(options.push) ? "Build and push a Docker image" : "Build a Docker image";
    if (id === "docker/login-action") return isText(options.registry) && !isExpression(options.registry) ? `Log in to ${options.registry}` : "Log in to the registry";
    if (SETUPS[setup] && (action.name.startsWith("setup-") || setup === "rust-toolchain")) {
      const version = Object.entries(options).find(([key, value]) => /version$/.test(key) && ["string", "number"].includes(typeof value) && !isExpression(value))?.[1];
      return `Set up ${SETUPS[setup]}${version !== undefined ? ` ${version}` : ""}`;
    }
    return firstLetter(action.name.replace(/\/action$/, "").replace(/-/g, " "));
  }
  if (uses.startsWith("docker://")) return `Run the container ${uses.slice(9)}`;
  // An action of the repository itself: ./.github/actions/setup
  if (uses) return firstLetter(uses.replace(/\/$/, "").split("/").pop().replace(/-/g, " "));
  const line = String(step.run ?? "").split("\n").map((text) => text.trim()).find((text) => text && !/^(?:#|set\s+-)/.test(text));
  return line || "Empty step";
}
const isText = (value) => typeof value === "string" && value.trim() !== "";

/** An `if:` in words where it is a usual one, else as it is written. */
export function conditionWords(condition) {
  const text = String(condition ?? "").trim().replace(/^\$\{\{([\s\S]*)\}\}$/, "$1").trim().replace(/^\(([^()]*(?:\(\)[^()]*)*)\)$/, "$1").trim();
  if (!text) return "";
  if (!text.includes("||")) {
    const words = text.split("&&").map((part) => {
      const piece = part.trim().replace(/^\((.*)\)$/, "$1").trim();
      const match = (pattern) => piece.match(pattern)?.[1];
      const branch = match(/^github\.ref(?:_name)?\s*==\s*'(?:refs\/heads\/)?([^']+)'$/);
      const event = match(/^github\.event_name\s*==\s*'(\w+)'$/);
      if (branch) return branch.startsWith("refs/tags/") ? `for tag ${branch.slice(10)}` : `on ${branch}`;
      if (event) return event === "workflow_dispatch" ? "when started by hand" : `on ${event.replace(/_/g, " ")}`;
      if (/^startsWith\(\s*github\.ref\s*,\s*'refs\/tags\/[^']*'\s*\)$/.test(piece)) return "for tags";
      if (piece === "success()" || piece === "!failure()") return "after success";
      if (piece === "failure()") return "after a failure";
      if (piece === "!cancelled()") return null; // says nothing beside another one
      return "";
    });
    if (words.some(Boolean) && !words.includes("")) return `Only ${words.filter(Boolean).join(" and ")}`;
  }
  if (/^(?:always\(\)|!\s*cancelled\(\))$/.test(text)) return "Even after a failure";
  return `Only if ${text.replace(/\s+/g, " ")}`;
}

/** Each event of `on:` as `{ event, words, details }`. */
function triggersOf(on) {
  const events = isRecord(on) ? Object.entries(on) : listFrom(on).map((event) => [event, null]);
  return events.flatMap(([event, options]) => {
    if (event === "schedule") return (Array.isArray(options) ? options : []).filter((item) => isText(item?.cron)).map(({ cron }) => { const words = scheduleWords(cron); return { event, cron, words: words && words !== cron ? `${words} UTC` : `Schedule ${cron}`, details: [] }; });
    const about = isRecord(options) ? options : {};
    const [branches, tags, types, paths] = ["branches", "tags", "types", "paths"].map((key) => listFrom(about[key]));
    if (event === "workflow_run") return [{ event, words: `After ${listOf(listFrom(about.workflows), 2) || "another workflow"}`, details: [], after: listFrom(about.workflows) }];
    const where = [branches.length ? `${event === "push" ? "to" : "into"} ${listOf(branches, 2)}` : "", tags.length ? `${branches.length ? "or " : "of "}tag ${listOf(tags, 2)}` : ""].filter(Boolean).join(" ");
    const words = [EVENTS[event] || firstLetter(event.replace(/_/g, " ")), where, types.length ? `(${listOf(types, 2)})` : ""].filter(Boolean).join(" ");
    const inputs = isRecord(about.inputs) ? Object.keys(about.inputs) : [];
    return [{ event, words, details: [paths.length ? `Only if ${plural(paths.length, "path")} changed` : "", inputs.length ? `Asks for ${listOf(inputs, 3)}` : ""].filter(Boolean) }];
  });
}

/** How often a job runs because of its matrix: `{ runs, axes }`; runs is null when only GitHub knows. */
export function matrixOf(job) {
  const matrix = job?.strategy?.matrix;
  if (matrix === undefined) return { runs: 1, axes: [] };
  if (!isRecord(matrix)) return { runs: null, axes: [] };
  const axes = Object.entries(matrix).filter(([key]) => key !== "include" && key !== "exclude");
  const known = axes.every(([, values]) => Array.isArray(values)) && [matrix.include, matrix.exclude].every((value) => value === undefined || Array.isArray(value));
  const shown = axes.map(([name, values]) => ({ name, values: Array.isArray(values) ? values.map((value) => (isRecord(value) ? Object.values(value).find((item) => typeof item !== "object") : value)).map(String) : [] }));
  if (!known || axes.reduce((product, [, values]) => product * values.length, 1) > 1000) return { runs: null, axes: shown };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let combinations = axes.length ? axes.reduce((all, [name, values]) => all.flatMap((one) => values.map((value) => ({ ...one, [name]: value }))), [{}]) : [];
  combinations = combinations.filter((one) => !(matrix.exclude || []).some((rule) => isRecord(rule) && Object.entries(rule).every(([key, value]) => same(one[key], value))));
  const names = new Set(axes.map(([name]) => name));
  const base = [...combinations];
  // An entry that agrees with a combination adds to it; one that agrees with none is a run of its own.
  const extra = (matrix.include || []).filter((entry) => isRecord(entry) && !base.some((one) => Object.entries(entry).every(([key, value]) => !names.has(key) || same(one[key], value)))).length;
  return { runs: combinations.length + extra, axes: shown };
}

const SECRET = /secrets\.([A-Za-z_]\w*)/g;
const secretsIn = (value) => [...new Set([...JSON.stringify(value ?? null).matchAll(SECRET)].map((match) => match[1]))];

/** What a job is for, going by its name first and its steps second. */
function kindOf(id, name, job, steps) {
  if (job.uses) return "call";
  const called = `${id} ${name}`;
  const does = steps.map((step) => `${stepWords(step)} ${step.uses || ""}`).join(" ");
  const tests = [["deploy", /deploy|publish|release|pages|rollout/i], ["check", /test|lint|check|fmt|clippy|typing|validat|e2e|verify|audit|scan|analy[sz]e|typecheck|format|quality|coverage/i], ["build", /build|compile|package|image|docker|bundle/i]];
  if (job.environment) return "deploy";
  const byName = tests.find(([, pattern]) => pattern.test(called));
  if (byName) return byName[0];
  return [["deploy", /deploy|kubectl apply|helm upgrade|terraform apply|npm publish/i], ["check", /\b(?:test|lint|pytest|jest|vitest|playwright|eslint)\b/i], ["build", /\bbuild\b|build-push-action/i]].find(([, pattern]) => pattern.test(does))?.[0] || "work";
}

/**
 * `{ workflows, jobs, links, errors }`. A workflow: `{ id, name, file, line, triggers, jobs, permissions }`.
 * A job: `{ id, key, workflow, name, line, kind, runner, needs, condition, matrix, steps, environment, secrets, uses, … }`.
 * A link: `{ from, to, kind, implied, line }` between ids of jobs and of starts ("0:start"): kind "start", "needs", "call" or "after".
 */
export function parseWorkflows(source) {
  const lines = new LineCounter();
  const errors = [];
  const workflows = [];
  let documents = [];
  try { documents = parseAllDocuments(source, { lineCounter: lines, prettyErrors: false, uniqueKeys: true }); } catch (cause) { errors.push({ line: 0, message: cause?.message || "The YAML could not be read." }); }
  if (!Array.isArray(documents)) documents = [];
  const lineAt = (offset) => Math.max(0, lines.linePos(offset ?? 0).line - 1);
  let end = 0;
  documents.forEach((document) => {
    document.errors.forEach((error) => errors.push({ line: lineAt(error.pos?.[0]), message: error.message.split("\n")[0] }));
    const node = document.contents;
    const file = [...source.slice(end, node?.range?.[0] ?? end).matchAll(/^# =+ (.+?) =+\s*$/gm)].pop()?.[1] || "";
    end = node?.range?.[2] ?? end;
    if (!node) return;
    let plain;
    try { plain = document.toJS({ maxAliasCount: 100 }); } catch { errors.push({ line: lineAt(node.range?.[0]), message: "The YAML has too many aliases, or one that points nowhere." }); return; }
    if (!isMap(node) || !isRecord(plain)) { errors.push({ line: lineAt(node.range?.[0]), message: "A workflow starts with keys such as on: and jobs:." }); return; }
    const lineOf = (...path) => {
      let current = node;
      let line = lineAt(node.range[0]);
      for (const key of path) {
        if (isMap(current)) {
          const pair = current.items.find((item) => isScalar(item.key) && String(item.key.value) === String(key));
          if (!pair) return line;
          line = lineAt(pair.key.range[0]);
          current = pair.value;
        } else if (isSeq(current) && current.items[key]) { current = current.items[key]; line = lineAt(current.range?.[0]); } else return line;
      }
      return line;
    };
    const index = workflows.length;
    const jobs = Object.entries(isRecord(plain.jobs) ? plain.jobs : {}).map(([key, value]) => {
      const job = isRecord(value) ? value : {};
      // Steps that run side by side count as one: 3a, 3b.
      const flat = (Array.isArray(job.steps) ? job.steps : []).flatMap((step, at) => (Array.isArray(step?.parallel)
        ? step.parallel.map((inner, i) => ({ raw: inner, path: [at, "parallel", i], label: `${at + 1}${String.fromCharCode(97 + (i % 26))}` }))
        : [{ raw: step, path: [at], label: String(at + 1) }]));
      const steps = flat.map((step) => step.raw);
      const name = isText(job.name) && !/\$\{\{/.test(job.name) ? job.name.trim() : key;
      const environment = isRecord(job.environment) ? { name: String(job.environment.name ?? ""), url: isText(job.environment.url) && !/\$\{\{/.test(job.environment.url) ? job.environment.url : "" } : isText(job.environment) ? { name: job.environment, url: "" } : null;
      const artifact = (action) => steps.filter((step) => actionOf(step?.uses)?.name === action).map((step) => String(step.with?.name || "artifact"));
      return {
        id: `${index}:job:${key}`, key, workflow: index, name, line: lineOf("jobs", key), raw: job, valid: isRecord(value),
        kind: kindOf(key, name, job, steps.filter(isRecord)), needs: listFrom(job.needs), needsLine: lineOf("jobs", key, "needs"),
        runner: isRecord(job["runs-on"]) ? listFrom(job["runs-on"].labels ?? job["runs-on"].group).join(", ") : listFrom(job["runs-on"]).join(", "),
        condition: conditionWords(job.if), matrix: matrixOf(job), environment, secrets: secretsIn(job).filter((secret) => secret !== "GITHUB_TOKEN"),
        uploads: artifact("upload-artifact"), downloads: artifact("download-artifact"), uses: isText(job.uses) ? job.uses : "",
        services: isRecord(job.services) ? Object.keys(job.services) : [], timeout: job["timeout-minutes"],
        steps: flat.map(({ raw, path, label }) => ({ label, words: stepWords(raw), raw: isRecord(raw) ? raw : {}, line: lineOf("jobs", key, "steps", ...path) })),
      };
    });
    const name = isText(plain.name) ? plain.name.trim() : file ? file.replace(/^.*\//, "") : "Workflow";
    workflows.push({ id: `${index}:start`, index, name, file, line: lineAt(node.range[0]), onLine: lineOf("on"), hasOn: plain.on !== undefined && plain.on !== null, triggers: triggersOf(plain.on), jobs, raw: plain });
  });

  const links = [];
  workflows.forEach((workflow) => {
    const byKey = new Map(workflow.jobs.map((job) => [job.key, job]));
    /** Everything a job waits for, directly or not. */
    const before = (job) => {
      const found = new Set();
      const queue = [...job.needs];
      while (queue.length) {
        const key = queue.pop();
        if (found.has(key) || !byKey.has(key)) continue;
        found.add(key);
        queue.push(...byKey.get(key).needs);
      }
      return found;
    };
    workflow.jobs.forEach((job) => { job.before = [...before(job)]; job.circular = job.before.includes(job.key); });
    // Column by column: a job stands right of all it waits for. Jobs that wait for each other have no order.
    const depths = new Map();
    const depth = (job) => { if (!depths.has(job.key)) depths.set(job.key, job.circular ? 0 : Math.max(0, ...job.needs.map((key) => byKey.get(key)).filter(Boolean).map((other) => depth(other) + 1))); return depths.get(job.key); };
    workflow.jobs.forEach((job) => {
      job.depth = depth(job);
      const waits = [...new Set(job.needs)].filter((key) => byKey.has(key) && key !== job.key);
      if (!waits.length) links.push({ from: workflow.id, to: job.id, kind: "start", line: job.line });
      // An arrow that others already say adds nothing: build → test → deploy needs no build → deploy.
      waits.forEach((key) => links.push({ from: byKey.get(key).id, to: job.id, kind: "needs", line: job.needsLine, implied: !job.circular && waits.some((other) => other !== key && byKey.get(other).before.includes(key)) }));
    });
  });
  // From one workflow to another in the same text.
  workflows.forEach((workflow) => {
    workflow.jobs.filter((job) => /^[.$]\//.test(job.uses)).forEach((job) => {
      const called = workflows.find((other) => other.file && other.file.split("/").pop() === job.uses.split("@")[0].split("/").pop());
      if (called && called !== workflow) links.push({ from: job.id, to: called.id, kind: "call", line: job.line });
    });
    workflow.triggers.flatMap((trigger) => trigger.after || []).forEach((name) => {
      const first = workflows.find((other) => other !== workflow && other.name === name);
      if (first) links.push({ from: first.id, to: workflow.id, kind: "after", line: workflow.onLine });
    });
  });
  return { workflows, jobs: workflows.flatMap((workflow) => workflow.jobs), links, errors };
}

/** "3 runs: 18, 20, 22" for a matrix, else "". */
export function matrixWords({ runs, axes }) {
  if (runs === 1 && !axes.length) return "";
  const values = axes.length === 1 && axes[0].values.length <= 4 ? axes[0].values.join(", ") : axes.map((axis) => axis.name).join(" × ");
  return [runs === null ? "Several runs" : plural(runs, "run"), values].filter(Boolean).join(": ");
}
