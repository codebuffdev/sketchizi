import { register } from "node:module";
register("./extensionless-import-loader.mjs", import.meta.url);

// Excalidraw reads navigator while it loads. Node has it built in from version 21; CI runs Node 20.
if (typeof globalThis.navigator === "undefined") {
  Object.defineProperty(globalThis, "navigator", { configurable: true, writable: true, value: { userAgent: `Node.js/${process.versions.node.split(".")[0]}`, language: "en-US", platform: process.platform } });
}
