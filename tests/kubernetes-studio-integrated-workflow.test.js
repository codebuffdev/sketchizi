import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { parseAllDocuments } from "yaml";
import { replaceManifestDocument } from "../src/features/kubernetes-studio/kubernetesManifestModel.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = await readFile(resolve(root, "src/features/kubernetes-studio/ui/KubernetesStudio.jsx"), "utf8");

test("container completions expose manifest fields instead of only two example names", () => {
  const completionStart = source.indexOf('const fieldGroups = {');
  const completionEnd = source.indexOf('choices.forEach((entry) => add(entry, parent ?', completionStart);
  assert.ok(completionStart >= 0 && completionEnd > completionStart, "context-aware field groups should exist");
  const containerGroup = source.slice(completionStart, completionEnd);
  assert.match(containerGroup, /containers:\s*\["- name: app", "image:", "ports:", "env:", "resources:", "volumeMounts:", "command:", "args:"\]/);
  assert.doesNotMatch(source, /choices = \["- name: app", "- name: web"\]/);
});

test("env completion offers environment-variable fields instead of root manifest fields", () => {
  const completionStart = source.indexOf('const fieldGroups = {');
  const completionEnd = source.indexOf('choices.forEach((entry) => add(entry, parent ?', completionStart);
  const groups = source.slice(completionStart, completionEnd);
  assert.match(groups, /env:\s*\["- name:", "value:", "valueFrom:"\]/);
  assert.match(groups, /valueFrom:\s*\["configMapKeyRef:", "secretKeyRef:", "fieldRef:", "resourceFieldRef:"\]/);
  assert.doesNotMatch(groups, /env:\s*\["apiVersion:", "kind:", "metadata:", "spec:", "data:", "type:"\]/);
});

test("K8s Studio offers multi-select YAML import and validates the complete file set", () => {
  assert.match(source, /type="file" accept="\.yaml,\.yml,application\/yaml,text\/yaml" multiple hidden onChange=\{importFile\}/);
  assert.match(source, /Promise\.all\(files\.map\(async \(file\) =>/);
  assert.match(source, /duplicate resources:/);
  assert.match(source, /must include kind and metadata\.name/);
});

test("K8s Studio does not replace YAML text with a re-serialized form during export", () => {
  const exportStart = source.indexOf("  const exportYaml = () => {");
  const exportEnd = source.indexOf("\n\n  const importFile", exportStart);
  assert.ok(exportStart >= 0 && exportEnd > exportStart, "export function should be present");
  const exportFunction = source.slice(exportStart, exportEnd);
  assert.match(exportFunction, /new Blob\(\[yamlText\]/);
  assert.match(exportFunction, /Validation does not rewrite your YAML/);
  assert.doesNotMatch(exportFunction, /stringify\(/);
});

test("inspector edits validate resource identity and duplicate names before canvas update", () => {
  const applyStart = source.indexOf("  const applyInspectedResource = async () => {");
  const applyEnd = source.indexOf("\n  const exportYaml", applyStart);
  assert.ok(applyStart >= 0 && applyEnd > applyStart, "inspector apply function should be present");
  const applyFunction = source.slice(applyStart, applyEnd);
  assert.match(applyFunction, /Changing the resource kind is not supported/);
  assert.match(applyFunction, /already exists in namespace/);
  assert.ok(applyFunction.indexOf("onApplyResourceYaml?.") < applyFunction.indexOf("setYamlText(nextYaml)"), "update the canvas before committing the YAML draft");
  assert.match(applyFunction, /original YAML remains unchanged/);
});

test("findings never stop a diagram; YAML that cannot be read does", () => {
  const start = source.indexOf("  const createDiagram = async (target) => {");
  const end = source.indexOf("\n\n  return (", start);
  assert.ok(start >= 0 && end > start, "diagram creation function should be present");
  const createFunction = source.slice(start, end);
  assert.doesNotMatch(createFunction, /parsed\.issues/);
  assert.match(createFunction, /if \(parsed\.parseError\)/);
  assert.match(source, /disabled=\{!parsed\.resources\.length \|\| Boolean\(parsed\.parseError\)\} onCreate/);
});

test("multi-file import resets source tracking consistently when cleared", () => {
  assert.match(source, /setImportedFileNames\(\[\]\)/);
  assert.match(source, /setImportedFileNames\(importedFiles\.map\(\(file\) => file\.name\)\)/);
});


test("K8s diagram relationships cover namespace membership, storage, scheduling and StatefulSet services", async () => {
  const app = await readFile(resolve(root, "src/features/kubernetes-studio/kubernetesDiagramLinks.js"), "utf8");
  assert.match(app, /clusterScopedKinds/);
  assert.match(app, /add\(claim, storageClass, "provisioned by"/);
  assert.match(app, /add\(statefulSet, service, "governed by"/);
  assert.match(app, /add\(pod, node, "runs on"/);
  assert.match(app, /workload\.kind === "CronJob"\s*\?\s*workload\.manifest\?\.spec\?\.jobTemplate\?\.spec\?\.template\?\.spec/);
  assert.match(app, /targetKind === "ClusterRole"/);
});


test("inspector updates replace only the edited YAML document source range", () => {
  const applyStart = source.indexOf("  const applyInspectedResource = async () => {");
  const applyEnd = source.indexOf("\n  const exportYaml", applyStart);
  const applyFunction = source.slice(applyStart, applyEnd);
  assert.match(applyFunction, /replaceManifestDocument\(yamlText, inspectedResource\.documentIndex, editedManifest\)/);
  assert.doesNotMatch(applyFunction, /documents\.map\(\(document\) => document\.toString\(\)/);
  assert.match(applyFunction, /original YAML remains unchanged/);
});


test("source-range replacement preserves unrelated manifest text and comments byte-for-byte", () => {
  const original = [
    "# header comment",
    "apiVersion: v1",
    "kind: ConfigMap",
    "metadata:",
    "  name: first",
    "data:",
    '  greeting: "hello"',
    "---",
    "# preserve this comment exactly",
    "apiVersion: v1",
    "kind: Secret",
    "metadata:",
    "  name: second",
    "stringData:",
    '  token: "keep: colon"',
    "",
  ].join("\n");
  const edited = parseAllDocuments(original)[0].toJSON();
  edited.data.greeting = "updated";
  const next = replaceManifestDocument(original, 0, edited);
  assert.ok(next.startsWith("# header comment\napiVersion: v1\n"));
  assert.ok(next.endsWith(original.slice(original.indexOf("---"))), "the untouched document must remain byte-for-byte");
  assert.ok(next.includes("# preserve this comment exactly"));
  const reparsed = parseAllDocuments(next, { prettyErrors: true, uniqueKeys: true });
  assert.equal(reparsed.length, 2);
  assert.equal(reparsed[0].toJSON().data.greeting, "updated");
  assert.equal(reparsed[1].toJSON().metadata.name, "second");
  assert.equal(reparsed[1].toJSON().stringData.token, "keep: colon");
});

test("any document of a long manifest can be edited without touching the others", async () => {
  const original = await readFile(resolve(root, "tests/fixtures/kubernetes-big-manifest.yaml"), "utf8");
  const parts = original.split(/^---$/m);
  parseAllDocuments(original).forEach((document, index) => {
    const manifest = document.toJSON();
    manifest.metadata.annotations = { edited: "yes" };
    const next = replaceManifestDocument(original, index, manifest).split(/^---$/m);
    assert.equal(next.length, parts.length, `document ${index + 1} keeps its ---`);
    next.forEach((part, at) => { if (at !== index) assert.equal(part, parts[at]); });
    assert.deepEqual(parseAllDocuments(next[index])[0].toJSON(), manifest);
    assert.match(next[index], /^\n?# /, "and its comment");
  });
  assert.throws(() => replaceManifestDocument(original, 99, {}), /could not be located/);
});

test("YAML completion dismissal is scoped to the current line and Ctrl+Space reopens it", () => {
  assert.match(source, /const \[dismissedCompletionLine, setDismissedCompletionLine\] = useState\(null\)/);
  assert.match(source, /if \(force\) setDismissedCompletionLine\(null\)/);
  assert.match(source, /else if \(dismissedCompletionLine === lineStart\)/);
  assert.match(source, /setDismissedCompletionLine\(lineStart\);/);
  assert.match(source, /event\.code === "Space"/);
  assert.match(source, /"ArrowUp", "ArrowDown"/);
});
