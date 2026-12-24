/** Why one thing comes after another, in plain words. `named(id)` is the job or workflow with that id. */
export function describeWorkflowLink({ from, to, kind }, named) {
  const [a, b] = [named(from), named(to)];
  if (kind === "start") return "Starts right away.";
  if (kind === "call") return `Runs the workflow ${b.name}.`;
  if (kind === "after") return `${b.name} starts when ${a.name} has finished.`;
  const handed = b.downloads.filter((name) => a.uploads.includes(name));
  const passes = handed.length ? ` It gets the files that ${a.name} uploaded.` : "";
  return `${b.name} waits for ${a.name}${b.condition === "Even after a failure" ? ", but runs even when it failed" : ""}.${passes}`;
}
