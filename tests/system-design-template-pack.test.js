import test from "node:test";
import assert from "node:assert/strict";
import { createTemplateElements } from "../src/features/design/templates/templateRegistry.js";

const ids = [
  "system-design.scalable-webapp",
  "system-design.url-shortener",
  "system-design.media-processing",
  "system-design.microservices",
];

test("each new system design template creates bound Excalidraw shapes, labels, and relationships", () => {
  for (const id of ids) {
    const elements = createTemplateElements(id);
    assert.ok(elements.length >= 12, `${id} creates a meaningful diagram`);
    const shapes = elements.filter((element) => element.type === "rectangle");
    const labels = elements.filter((element) => element.type === "text");
    const arrows = elements.filter((element) => element.type === "arrow");
    assert.ok(shapes.length >= 5, `${id} includes multiple components`);
    assert.equal(labels.length, shapes.length, `${id} labels every component`);
    assert.ok(arrows.length >= 4, `${id} has connected relationships`);
    for (const arrow of arrows) {
      assert.ok(arrow.startBinding?.elementId);
      assert.ok(arrow.endBinding?.elementId);
    }
  }
});

