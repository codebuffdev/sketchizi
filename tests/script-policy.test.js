import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("the script policy knows every inline script of the page, and nothing else inline", () => {
  const policy = /Content-Security-Policy-Report-Only: (.*)/.exec(read("../public/_headers"))[1];
  const inline = [...read("../index.html").matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`);
  assert.ok(inline.length);
  assert.deepEqual(policy.match(/'sha256-[^']+'/g), inline, "index.html changed: put these hashes into public/_headers");
  assert.doesNotMatch(policy, /unsafe-inline|'unsafe-eval'/);
});
