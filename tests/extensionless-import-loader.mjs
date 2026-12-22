import { readFile } from "node:fs/promises";

// Test-only resolution shim for this Vite app's extensionless relative imports.
// It also substitutes the logger dependency in src/collaboration.js so the test
// exercises the actual collaboration class without importing Vite's JSON/env layer.
export async function resolve(specifier, context, nextResolve) {
  if (specifier === "./logging/logger" && context.parentURL?.endsWith("/src/collaboration.js")) {
    return { url: new URL("./fixtures/noop-logger.mjs", import.meta.url).href, shortCircuit: true };
  }

  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (specifier.startsWith(".") && !/\.[a-z0-9]+$/i.test(specifier)) {
      for (const extension of [".js", ".mjs"]) {
        try {
          return await nextResolve(`${specifier}${extension}`, context);
        } catch {}
      }
    }
    throw error;
  }
}

// Node 20 (what CI and the build run on) cannot import .ts files, which Vite compiles for the app. Strip the types with
// the project's own TypeScript so these modules are tested the same way on every Node version.
export async function load(url, context, nextLoad) {
  if (!url.startsWith("file:") || !/\.tsx?$/.test(new URL(url).pathname)) return nextLoad(url, context);
  const { default: ts } = await import("typescript");
  const { outputText } = ts.transpileModule(await readFile(new URL(url), "utf8"), {
    fileName: new URL(url).pathname,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: true },
  });
  return { format: "module", source: outputText, shortCircuit: true };
}
