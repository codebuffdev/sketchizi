import test from "node:test";
import assert from "node:assert/strict";
import { isAtDiagramLimit, resolveDiagramLimit, describeDiagramLimitError } from "../src/features/workspace/diagramLimit.js";

test("free accounts stop at the cap and a missing limit defaults to 3", () => {
  assert.equal(isAtDiagramLimit({ diagramCount: 3, diagramLimit: 3 }), true);
  assert.equal(isAtDiagramLimit({ diagramCount: 2, diagramLimit: 3 }), false);
  assert.equal(isAtDiagramLimit({ diagramCount: 3 }), true);
});

test("admin, null, negative and infinite limits are never blocked client-side", () => {
  for (const limits of [{ admin: true, diagramCount: 99, diagramLimit: 3 }, { diagramCount: 99, diagramLimit: null }, { diagramCount: 99, diagramLimit: -1 }, { diagramCount: 99, diagramLimit: Infinity }]) {
    assert.equal(isAtDiagramLimit(limits), false);
  }
  assert.equal(resolveDiagramLimit({ diagramLimit: 50 }), 50);
});

test("diagram_limit_reached message mentions the upgrade when roles are provided", () => {
  assert.match(describeDiagramLimitError({ error: "Limit.", requiredRole: "pro", currentRole: "free" }), /Upgrade from FREE to PRO/);
  assert.equal(describeDiagramLimitError({ error: "Limit." }), "Limit.");
  assert.match(describeDiagramLimitError({}), /limit has been reached/);
});

test("server wording that already mentions the upgrade is not repeated", () => {
  const text = "Cloud Workspace allows up to 3 diagrams on the Free plan. Delete a diagram, or upgrade to Pro.";
  assert.equal(describeDiagramLimitError({ error: text, requiredRole: "pro", currentRole: "free" }), text);
});
