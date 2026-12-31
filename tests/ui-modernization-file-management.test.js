import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readAppSourceSync } from "./helpers/app-source.js";

const app = readAppSourceSync();
const header = readFileSync(new URL("../src/components/app/DesktopAppHeader.jsx", import.meta.url), "utf8");
const fileManager = readFileSync(new URL("../src/features/files/useFileManager.js", import.meta.url), "utf8");
const scene = readFileSync(new URL("../src/features/canvas/useExcalidrawScene.js", import.meta.url), "utf8");
const styles = readFileSync(new URL("../src/styles/document-save-status.css", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("header shows current document identity and a distinct unsaved-to-file state", () => {
  assert.match(app, /currentDocumentName=\{cloudSessionRef\.current\.active && !cloudDetached \? cloudDocumentName : \(currentFile\?\.name \|\| "Untitled drawing"\)\}/);
  assert.match(app, /isCloudDocument=\{Boolean\(cloudSessionRef\.current\.active && !cloudDetached\)\}/);
  assert.match(app, /currentDocumentDirty=\{documentDirty\}/);
  assert.match(app, /currentDocumentFileBacked=\{Boolean\(currentFile\?\.handle\)\}/);
  assert.match(header, /desktop-app-document-identity/);
  assert.match(header, /Changes not saved to file/);
  assert.match(header, /Saved to disk/);
  assert.match(header, /BROWSER_DRAFT_LABEL/);
});

test("file edits are tracked against the last opened or successfully saved scene", () => {
  assert.match(fileManager, /function getLiveSceneSignature\(elements, ownContent = ""\)/);
  assert.match(fileManager, /Math\.imul\(first \^ code, 16777619\)/);
  assert.match(fileManager, /currentFileSceneSignatureRef\.current = file/);
  assert.match(fileManager, /signature !== currentFileSceneSignatureRef\.current/);
  assert.match(fileManager, /updateDocumentDirty\(false\)/);
  assert.match(fileManager, /localStorage\.setItem\("sketchizi-current-file-scene-signature"/);
  assert.match(fileManager, /localStorage\.getItem\("sketchizi-current-file-scene-signature"/);
  assert.match(fileManager, /sketchizi-current-file-meta/);
  assert.match(scene, /onDocumentSceneChange\(effectiveElements\)/);
  assert.match(app, /onDocumentSceneChange: markCurrentDocumentChanged/);
});

test("new/open transitions warn before replacing an unsaved or browser-local working canvas", () => {
  assert.match(fileManager, /const confirmCanvasReplacement = \(actionLabel\)/);
  assert.match(fileManager, /replacementPromptResolverRef\.current = resolve/);
  assert.match(fileManager, /setReplacementPrompt\(\{ reason, recovery, actionLabel \}\)/);
  assert.match(fileManager, /const reason = isDirty/);
  assert.match(fileManager, /Continuing may replace the current browser-local autosave/);
  assert.match(fileManager, /confirmCanvasReplacement\("create a new drawing"\)/);
  assert.ok((fileManager.match(/confirmCanvasReplacement\(`open/g) || []).length >= 2 && (fileManager.match(/await placeFile\(/g) || []).length === 3,
    "expected guards in disk, folder, and recent-file open paths");
  // Opening from disk asks once, before either way of loading the file.
  const fromDisk = fileManager.slice(fileManager.indexOf("const openDrawingFromDisk ="), fileManager.indexOf("const openDrawingFromCurrentFolder ="));
  assert.equal((fromDisk.match(/loadDrawingIntoCanvas\(/g) || []).length, 2);
  assert.ok(fromDisk.indexOf("if (!(await placeFile(name, text, newTab))) return false;") > 0);
  assert.ok(fromDisk.indexOf("await placeFile(") < fromDisk.indexOf("loadDrawingIntoCanvas("));
});

test("document identity remains compact and responds to light/dark and mobile layouts", () => {
  assert.match(styles, /\.desktop-app-document-identity-name[\s\S]*text-overflow: ellipsis/);
  assert.match(styles, /\.app\.theme-dark \.desktop-app-document-identity/);
  assert.match(styles, /@media \(max-width: 1280px\) and \(min-width: 1025px\)/);
  assert.match(styles, /@media \(max-width: 700px\)/);
});

test("file-management regression test is part of the UI modernization suite", () => {
  assert.match(packageJson.scripts["test:ui-modernization"], /tests\/ui-modernization-file-management\.test\.js/);
});


test("canvas document names can be edited without forcing a file save", () => {
  assert.match(header, /onRenameDocument/);
  assert.match(header, /desktop-app-document-identity-name-input/);
  assert.match(readFileSync(new URL("../src/components/app/SavePanel.jsx", import.meta.url), "utf8"), /aria-label="Rename canvas"/);
  assert.match(app, /onRenameDocument=\{renameActiveDocument\}/);
  assert.match(fileManager, /const renameCurrentDocument = async \(requestedName\)/);
  assert.match(fileManager, /file\.handle\.move\(targetName\)/);
  assert.match(fileManager, /setCurrentFile\(renamedFile, baseline\)/);
});

test("cloud canvas rename persists through the existing workspace metadata endpoint", () => {
  const workspaceClient = readFileSync(new URL("../src/features/workspace/workspaceClient.js", import.meta.url), "utf8");
  assert.match(app, /workspaceClient\.updateDiagram\(cloudSessionRef\.current\.diagramId, \{ name: normalizedName \}\)/);
  assert.match(app, /setCloudDocumentName\(savedName\)/);
  assert.match(workspaceClient, /updateDiagram: \(diagramId, metadata\) => rawUpdateDiagram\(/);
  assert.match(workspaceClient, /const rawUpdateDiagram = [^\n]+method: "PATCH"/);
});


test("saved file exposes distinct Save and Save As actions", () => {
  assert.match(app, /onSaveAs=\{\(\) => fileActionsRef\.current\.saveDrawingAs\?\.\(\)\}/);
  assert.match(header, /currentDocumentFileBacked \? "Save" : "Save to file…"/);
  assert.match(header, /name: "Save As"/);
  assert.match(header, /onSaveAs\?\.\(\)/);
  assert.match(header, /currentDocumentFileBacked &&/);
});


test("canvas rename input keeps typed text readable against its background", () => {
  const styles = readFileSync(new URL("../src/styles/document-save-status.css", import.meta.url), "utf8");
  assert.match(styles, /\.desktop-app-document-identity-name-input\s*\{[\s\S]*?color:\s*#202633;/);
  assert.match(styles, /caret-color:\s*#202633;/);
  assert.match(styles, /\.desktop-app-document-identity-name-input::placeholder\s*\{[\s\S]*?color:\s*#667085;/);
  assert.match(styles, /\.desktop-app-document-identity-name-input::selection/);
});
