const MAX_BYTES = 2_000_000;
/** The usual order to read a project in; other files follow by name. */
const FIRST = ["versions", "providers", "provider", "variables", "locals", "network", "vpc", "main"];
const place = (name) => { const found = FIRST.indexOf(name.replace(/\.[^.]*$/, "").toLowerCase()); return found < 0 ? FIRST.length : found; };

/**
 * The .tf files of one folder as one text, each under a comment with its name: `{ text, count, skipped }`. Files with values
 * (.tfvars) and state are left out: they often hold passwords, and the diagram does not need them.
 */
export async function joinTerraformFiles(files) {
  const wanted = files.filter((file) => /\.(?:tf|tofu|hcl|txt)$/i.test(file.name) && !/\.lock\.hcl$/i.test(file.name));
  const skipped = files.filter((file) => !wanted.includes(file)).map((file) => file.name);
  if (!wanted.length) throw new Error("Pick the .tf files of the project.");
  if (wanted.reduce((sum, file) => sum + file.size, 0) > MAX_BYTES) throw new Error("These files are too large.");
  const sorted = [...wanted].sort((a, b) => place(a.name) - place(b.name) || a.name.localeCompare(b.name));
  const texts = await Promise.all(sorted.map((file) => file.text()));
  return { text: sorted.length === 1 ? texts[0] : texts.map((text, i) => `# ===== ${sorted[i].name} =====\n\n${text.trim()}\n`).join("\n"), count: sorted.length, skipped };
}
