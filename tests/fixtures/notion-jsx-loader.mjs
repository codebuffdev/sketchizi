// Test-only loader for the Notion UI render tests: compiles .jsx with esbuild (already installed with Vite), turns CSS
// imports into empty modules and stubs the browser-only Excalidraw package. Falls back to the repo's import shim.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { resolve as extensionlessResolve } from "../extensionless-import-loader.mjs";

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@excalidraw/excalidraw") return { url: new URL("./excalidraw-stub.mjs", import.meta.url).href, shortCircuit: true };
  if (specifier.endsWith(".css")) return { url: "data:text/javascript,export default {}", shortCircuit: true };
  return extensionlessResolve(specifier, context, nextResolve);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".jsx")) {
    const source = await readFile(fileURLToPath(url), "utf8");
    const { code } = await transform(source, { loader: "jsx", jsx: "automatic", format: "esm", sourcefile: fileURLToPath(url) });
    return { format: "module", source: code, shortCircuit: true };
  }
  return nextLoad(url, context);
}
