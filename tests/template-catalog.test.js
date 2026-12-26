import test from "node:test";
import assert from "node:assert/strict";
import { listDesignTemplates, createProfileForTemplate, createTemplateElements } from "../src/features/design/templates/templateRegistry.js";
import { parseDrawing, serializeDrawing } from "../src/fileSystem.js";

const templates = listDesignTemplates();

test("each non-blank built-in template creates a profile and serializable starter scene", () => {
  for (const template of templates.filter((item) => item.creationMode !== "blank")) {
    const profile = createProfileForTemplate(template.id, { name: template.name, ruleMode: "guided" });
    const elements = createTemplateElements(template.id);
    assert.equal(profile.templateId, template.id);
    assert.ok(elements.length > 0, `${template.id} should create starter elements`);
    assert.equal(new Set(elements.map((element) => element.id)).size, elements.length, `${template.id} should create unique element IDs`);
    const serialized = serializeDrawing({ format: "sketchizi", elements, appState: {}, files: {}, extensions: { "com.sketchizi.design-profile": profile } });
    const parsed = parseDrawing(serialized);
    assert.equal(parsed.elements.length, elements.length, `${template.id} should round-trip its elements`);
    assert.equal(parsed.extensions?.["com.sketchizi.design-profile"]?.templateId, template.id, `${template.id} should round-trip profile metadata`);
  }
});
