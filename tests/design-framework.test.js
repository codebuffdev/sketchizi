import test from "node:test";
import assert from "node:assert/strict";
import { createDesignProfile, readDesignProfile, withDesignProfile } from "../src/features/design/model/designDocument.js";
import { parseDrawing, serializeDrawing } from "../src/fileSystem.js";

test("design profiles normalize values and live in a namespaced extension", () => {
  const profile = createDesignProfile({ name: "  URL shortener  ", domain: "software-architecture", creationMode: "template", templateId: "system-design.general", templateVersion: 1, ruleMode: "strict" });
  assert.equal(profile.name, "URL shortener");
  assert.equal(profile.ruleMode, "strict");
  const extensions = withDesignProfile({ "com.example.keep": { ok: true } }, profile);
  assert.deepEqual(extensions["com.example.keep"], { ok: true });
  assert.deepEqual(readDesignProfile(extensions), profile);
  assert.equal(readDesignProfile({}), null);
});

test("design profile survives .sketchizi round-trip without changing Excalidraw elements", () => {
  const profile = createDesignProfile({ name: "Architecture", domain: "software-architecture", creationMode: "template", templateId: "system-design.general", templateVersion: 1, ruleMode: "guided" });
  const extensions = withDesignProfile({ "com.example.other": { preserve: 7 } }, profile);
  const serialized = serializeDrawing({ format: "sketchizi", appState: {}, files: {}, extensions });
  const parsed = parseDrawing(serialized);
  assert.deepEqual(readDesignProfile(parsed.extensions), profile);
  assert.deepEqual(parsed.extensions["com.example.other"], { preserve: 7 });
});
