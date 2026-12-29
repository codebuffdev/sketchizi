// Stores Google's official Cloud icons in the app: public/icon-packs/gcp/*.svg and packs/gcpPack.json (their ids).
// Download and unpack "Core products" and "Legacy icons" from https://cloud.google.com/icons, then run:
//   node scripts/build-gcp-icons.mjs <legacy dir> <core products dir>
// Google draws only its main products anew; every other product keeps its icon of the older blue set.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { withSize } from "../src/features/icon-library/iconFile.js";

const [legacyDir, coreDir] = process.argv.slice(2);
if (!coreDir) { console.error("Usage: node scripts/build-gcp-icons.mjs <legacy dir> <core products dir>"); process.exit(1); }
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(root, "public/icon-packs/gcp");
const svgs = (dir) => readdirSync(dir, { recursive: true }).filter((file) => file.endsWith(".svg") && !file.includes("__MACOSX")).map((file) => join(dir, file));

// The new icon -> the id it has had in the library so far. The others are new products.
const NEW_ART = {
  AIHypercomputer: "ai-hypercomputer", AlloyDB: "alloydb", Anthos: "anthos", Apigee: "apigee-api-platform", BigQuery: "bigquery", CloudRun: "cloud-run", CloudSQL: "cloud-sql",
  CloudSpanner: "cloud-spanner", Cloud_Storage: "cloud-storage", ComputeEngine: "compute-engine", DistributedCloud: "distributed-cloud", GKE: "google-kubernetes-engine", Hyperdisk: "hyperdisk",
  Looker: "looker", Mandiant: "mandiant", SecOps: "security-operations", SecurityCommandCenter: "security-command-center", ThreatIntelligence: "threat-intelligence", VertexAI: "vertexai",
};

const files = new Map();
const add = (id, path) => {
  const svg = readFileSync(path, "utf8").replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->/g, "").trim();
  if (/<script|<foreignObject|\son\w+=|href="(?!#|data:)/i.test(svg)) throw new Error(`Unsafe SVG: ${path}`);
  files.set(`gcp-${id}`, withSize(svg));
};
for (const path of svgs(legacyDir)) add(basename(path, ".svg").toLowerCase().replace(/[^a-z0-9-]/g, "-"), path);
const legacy = files.size;
for (const path of svgs(coreDir)) {
  const id = NEW_ART[basename(path).replace(/-512-.*$/, "")];
  if (!id) throw new Error(`Unknown product, add it to NEW_ART: ${path}`);
  add(id, path);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
for (const [id, svg] of files) writeFileSync(join(target, `${id}.svg`), svg);
writeFileSync(join(root, "src/features/icon-library/packs/gcpPack.json"), `${JSON.stringify([...files.keys()].sort(), null, 1)}\n`);
console.log({ legacy, total: files.size });
