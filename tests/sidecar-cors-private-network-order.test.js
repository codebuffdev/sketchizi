import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const java = readFileSync(new URL("../sketchizi-backend/src/main/java/app/sketchizi/sidecar/CorsConfig.java", import.meta.url), "utf8");

// Spring's CorsFilter answers a valid preflight and returns without calling the rest of the chain, so the
// Private Network Access header must be added by a filter that runs BEFORE it. Otherwise an https page can never
// save to http://localhost (every save is a preflighted PUT/POST) and the app shows "Could not reach ...".
test("the Private Network Access filter runs before the CorsFilter", () => {
  const corsOrder = java.match(/new CorsFilter\(source\)\);[\s\S]*?setOrder\(Ordered\.HIGHEST_PRECEDENCE(?: \+ (\d+))?\)/);
  const pnaOrder = java.match(/new FilterRegistrationBean<>\(filter\);[\s\S]*?setOrder\(Ordered\.HIGHEST_PRECEDENCE(?: \+ (\d+))?\)/);
  assert.ok(corsOrder && pnaOrder, "both filters must set an explicit order");
  assert.ok(Number(pnaOrder[1] || 0) < Number(corsOrder[1] || 0), "lower order value runs first");
  assert.match(java, /Access-Control-Allow-Private-Network/);
});
