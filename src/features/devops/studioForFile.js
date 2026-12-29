// Which studio draws a file, by its name and, for YAML, by what is in it. Pure except for reading the file.

/** What the file picker offers for each studio. */
export const STUDIO_FILES = Object.freeze({
  docker: ".yaml,.yml", kubernetes: ".yaml,.yml,.zip", sql: ".sql,.ddl,.txt", terraform: ".tf,.tofu,.hcl", actions: ".yaml,.yml",
});

export function studioForText(name, text = "") {
  const file = String(name || "").toLowerCase();
  if (/\.zip$/.test(file) || /^(chart|kustomization)\.ya?ml$/.test(file)) return "kubernetes";
  if (/\.(tf|tofu|hcl)$/.test(file)) return "terraform";
  if (/\.(sql|ddl)$/.test(file)) return "sql";
  if (/\.ya?ml$/.test(file)) {
    if (/^apiVersion\s*:/m.test(text) && /^kind\s*:/m.test(text)) return "kubernetes";
    if (/^jobs\s*:/m.test(text) && /^(on|"on"|'on')\s*:/m.test(text)) return "actions";
    if (/^services\s*:/m.test(text)) return "docker";
    return "";
  }
  return /\.txt$/.test(file) && /\bcreate\s+table\b/i.test(text) ? "sql" : "";
}

/** The studio for what was dropped, and the files it can use; "" when none of them can become a diagram. */
export async function studioForFiles(list) {
  const found = await Promise.all([...list].map(async (file) => {
    const text = /\.(ya?ml|txt)$/i.test(file.name) ? await file.slice(0, 512 * 1024).text().catch(() => "") : "";
    return { file, studio: studioForText(file.name, text) };
  }));
  const studio = found.find((entry) => entry.studio)?.studio || "";
  return { studio, files: found.filter((entry) => entry.studio === studio && studio).map((entry) => entry.file) };
}
