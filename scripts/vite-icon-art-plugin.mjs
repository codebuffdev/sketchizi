/**
 * Build step that packs the drawings of the icon library (logos, AWS, Google Cloud, Kubernetes) into a few files.
 *
 * As single files every icon was a request of its own, repeated on every visit. The packed files have a content hash in
 * their names, so a browser keeps them for good. The single files stay where they are: saved icons and other features
 * refer to them, and they are the fallback (and what the development server uses).
 *
 * `virtual:icon-art` is [[url, [path, ...]], ...]; each file holds the SVG texts of its paths in the same order.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ID = "virtual:icon-art";
const RESOLVED = `\0${ID}`;
// The first file has what the opened library shows first.
const FIRST = { logos: 20, aws: 10, gcp: 10, kubernetes: 10 };
const PER_FILE = 80;

/** Pure: { pack: [path, ...] } in the order the packs are listed -> [{ name, paths }]. */
export function splitIconArt(packs, { first = FIRST, perFile = PER_FILE } = {}) {
  const seen = new Set();
  const lists = Object.entries(packs).map(([id, paths]) => [id, paths.filter((path) => !seen.has(path) && seen.add(path))]);
  const files = [{ name: "first", paths: lists.flatMap(([id, paths]) => paths.slice(0, first[id] || 0)) }];
  for (const [id, paths] of lists) {
    const rest = paths.slice(first[id] || 0);
    for (let at = 0; at < rest.length; at += perFile) files.push({ name: `${id}-${at / perFile + 1}`, paths: rest.slice(at, at + perFile) });
  }
  return files.filter((file) => file.paths.length);
}

/** The paths of the stored icons of every pack, in the order the library lists them. */
export async function storedIconPaths(root) {
  const load = (path) => import(pathToFileURL(resolve(root, "src", path)).href);
  const json = (name) => JSON.parse(readFileSync(resolve(root, `src/features/icon-library/packs/${name}.json`), "utf8"));
  const [{ buildPacks, gcpIcons, logoIcons }, { awsIcons }, { kubernetesIcons }] = await Promise.all([
    load("features/icon-library/packs/iconPacks.js"), load("awsArchitectureLibrary.js"), load("kubernetesArchitectureLibrary.js"),
  ]);
  const packs = buildPacks({ logos: logoIcons(json("logoPack")), aws: awsIcons, gcp: gcpIcons(json("gcpPack")), kubernetes: kubernetesIcons });
  return Object.fromEntries(Object.keys(FIRST).map((id) => [id, packs[id].map((icon) => icon.src).filter((src) => existsSync(resolve(root, `public${src}`)))]));
}

export function iconArtPlugin() {
  let root = process.cwd();
  let build = false;
  return {
    name: "sketchizi-icon-art",
    configResolved(config) { root = config.root; build = config.command === "build"; },
    resolveId(id) { return id === ID ? RESOLVED : null; },
    async load(id) {
      if (id !== RESOLVED) return null;
      if (!build) return "export default [];";
      const rows = splitIconArt(await storedIconPaths(root)).map(({ name, paths }) => {
        const source = JSON.stringify(paths.map((path) => readFileSync(resolve(root, `public${path}`), "utf8")));
        const ref = this.emitFile({ type: "asset", name: `icon-art-${name}.json`, source });
        return `[import.meta.ROLLUP_FILE_URL_${ref}, ${JSON.stringify(paths)}]`;
      });
      return `export default [${rows.join(",\n")}];`;
    },
  };
}
