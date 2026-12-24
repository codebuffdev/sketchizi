// The steps that explain a workflow: when it starts, then each job in the order they run.
import { count, listOf } from "../diagram-tour/tourWords.js";

const MOST_STEPS = 24;
const lower = (text) => (/^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text);
const WHO = { deploy: "This job puts the result where people use it.", check: "This job checks the code.", build: "This job builds the project.", call: "This job runs another workflow.", work: "" };

/** `[{ kicker, title, text, show: [ids], links: [[from, to]], group }]`, ids of jobs and starts. */
export function workflowTour({ workflows, links }) {
  const drawn = links.filter((link) => !link.implied);
  const steps = [];
  const several = workflows.length > 1;
  const jobs = workflows.reduce((sum, workflow) => sum + workflow.jobs.length, 0);
  if (!jobs) return [];
  if (several) steps.push({ kicker: "GitHub Actions", title: "The whole picture", show: [], links: [], text: `${count(workflows.length, "workflow")} with ${count(jobs, "job")}. Each box is one workflow. Jobs below each other run at the same time.` });
  const told = new Set();
  workflows.forEach((workflow) => {
    if (!workflow.jobs.length) return;
    const out = (id) => drawn.filter((link) => link.from === id);
    const first = out(workflow.id).filter((link) => link.kind === "start");
    const nameOf = (id) => workflows.flatMap((other) => [other, ...other.jobs]).find((item) => item.id === id).name;
    const together = first.length === 1 ? `Then ${nameOf(first[0].to)} starts.` : first.length ? `Then ${listOf(first.map((link) => nameOf(link.to)))} start at the same time.` : "";
    steps.push({
      kicker: several ? "Workflow" : "When it runs", title: workflow.name, show: [workflow.id, ...first.map((link) => link.to)], links: first.map((link) => [link.from, link.to]),
      text: [workflow.triggers.length ? `It starts with: ${workflow.triggers.slice(0, 6).map((trigger) => lower(trigger.words)).join("; ")}${workflow.triggers.length > 6 ? `; and ${workflow.triggers.length - 6} more` : ""}.` : "The text does not say when it runs.", together, several ? "" : "Jobs below each other run at the same time."].filter(Boolean).join(" "),
    });
    [...workflow.jobs].sort((a, b) => a.depth - b.depth).forEach((job) => {
      const next = out(job.id);
      const waits = drawn.filter((link) => link.to === job.id && link.kind === "needs");
      const names = job.steps.map((step) => step.words);
      const { runs, axes } = job.matrix;
      const about = WHO[job.kind] && !told.has(job.kind) ? (told.add(job.kind), WHO[job.kind]) : "";
      const handed = job.downloads.filter((name) => workflow.jobs.some((other) => job.before.includes(other.key) && other.uploads.includes(name)));
      const shown = next.length ? next : waits;
      steps.push({
        kicker: several ? `Job · ${workflow.name}` : "Job", title: job.name, show: [job.id, ...shown.map((link) => (link.from === job.id ? link.to : link.from))], links: shown.map((link) => [link.from, link.to]),
        text: [
          about,
          job.needs.length ? `It waits for ${listOf(job.needs.map((key) => workflow.jobs.find((other) => other.key === key)?.name || key))}.` : "",
          job.condition.length > 90 ? "It runs only under a condition." : job.condition ? `${job.condition}.` : "",
          runs === null ? "It runs several times, with different values." : runs > 1 ? `It runs ${runs} times, once for each ${axes.map((axis) => axis.name).join(" and ") || "entry"}.` : "",
          job.uses ? `The work is in ${job.uses}.` : names.length > 1 ? `Its ${names.length} steps go from “${names[0]}” to “${names[names.length - 1]}”.` : names.length ? `Its only step is “${names[0]}”.` : "",
          handed.length ? `It gets ${listOf(handed)} from an earlier job.` : "",
          job.environment ? `It deploys to ${job.environment.name}.` : "",
          job.secrets.length ? `It uses the ${job.secrets.length === 1 ? "secret" : "secrets"} ${listOf(job.secrets, 3)}.` : "",
        ].filter(Boolean).join(" ") || "The text does not say what it does yet.",
      });
    });
  });
  return steps.slice(0, MOST_STEPS + 1);
}
