import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const appSource = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const persistenceSource = readFileSync(new URL("../src/features/persistence/useSketchPersistence.js", import.meta.url), "utf8");
const profileSource = readFileSync(new URL("../src/features/design/model/designDocument.js", import.meta.url), "utf8");

test("a template never replaces a drawing: it goes on an empty canvas or a new tab", () => {
  assert.match(appSource, /<CreateDesignScreen[\s\S]*onCreate=\{openTemplate\}/);
  assert.match(appSource, /prepareStudioCanvas\(empty \? open\.id : "tab"/);
  assert.match(appSource, /extensions: withDesignProfile\(documentMetadataRef\.current\?\.extensions \|\| \{\}, profile\)/);
  assert.match(appSource, /addStudioDiagram\(api, api\.getSceneElementsIncludingDeleted\?\.\(\) \|\| \[\], drawn\.elements\)/);
  assert.doesNotMatch(appSource, /will replace the current canvas/);
});

test("canvas persistence callbacks keep stable identities and declare dependencies", () => {
  assert.match(persistenceSource, /const persistSketchNow = useCallback\(\(payload, revision = saveRevisionRef\.current\) => \{/);
  assert.match(persistenceSource, /\}, \[documentMetadataRef, commitCanvasTabs\]\);\s*\n\s*const queueSketchSave = useCallback/);
  assert.match(persistenceSource, /\}, \[apiRef, documentMetadataRef, persistSketchNow, sketchReady\]\);\s*\n\s*const resetLocalSketch = useCallback/);
  assert.match(persistenceSource, /\}, \[\]\);\s*\n\s*const retryLocalSave = useCallback/);
  assert.match(persistenceSource, /\}, \[apiRef, documentMetadataRef, persistSketchNow\]\);\s*\n\s*const downloadRecoveryBackup = useCallback/);
  assert.match(persistenceSource, /\}, \[apiRef, documentMetadataRef, getActiveTab\]\);/);
});

test("design profile normalization remains defensive for unknown metadata", () => {
  assert.match(profileSource, /DESIGN_SCHEMA_VERSION = 1/);
  assert.match(profileSource, /if \(!value \|\| typeof value !== "object" \|\| Array\.isArray\(value\)\) return null/);
  assert.match(profileSource, /includeCache: templateOptions\?\.includeCache === true/);
  assert.match(profileSource, /region: typeof templateOptions\?\.region === "string"/);
  assert.match(profileSource, /environment: typeof templateOptions\?\.environment === "string"/);
});
