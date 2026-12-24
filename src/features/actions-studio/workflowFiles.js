const MAX_BYTES = 2_000_000;

/** The workflow files of a repository as one text, each under a comment with its name: `{ text, count, skipped }`. */
export async function joinWorkflowFiles(files) {
  const wanted = files.filter((file) => /\.ya?ml$/i.test(file.name)).sort((a, b) => a.name.localeCompare(b.name));
  const skipped = files.filter((file) => !wanted.includes(file)).map((file) => file.name);
  if (!wanted.length) throw new Error("Pick the .yml files from .github/workflows.");
  if (wanted.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) throw new Error("These files are too large.");
  const texts = await Promise.all(wanted.map((file) => file.text()));
  // One file stays as it is, so that it can be exported again unchanged.
  return { text: wanted.length === 1 ? texts[0] : texts.map((text, i) => `# ===== ${wanted[i].name} =====\n\n${text.replace(/^\s*---\s*\n/, "").trim()}\n`).join("\n---\n"), count: wanted.length, skipped };
}
