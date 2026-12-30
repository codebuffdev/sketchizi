import { isMacPlatform } from "./platformShortcut.js";

const MAC = { Ctrl: "Cmd", Alt: "Option" };

/** "Ctrl+Shift+T" as its keys, with the names of a Mac on a Mac. "Control" is the key with that name on a Mac too. A plus sign that is itself a key stays one. */
export function keysOf(combo, mac = isMacPlatform()) {
  return combo.replace(/\+\+$/, "+Plus").split("+").map((key) => (key === "Plus" ? "+" : key === "Control" ? (mac ? key : "Ctrl") : (mac && MAC[key]) || key));
}

export const keysText = (combo, mac) => keysOf(combo, mac).join("+");
/** Cmd+Y is not redo on a Mac. */
export const redoCombo = (mac = isMacPlatform()) => (mac ? "Ctrl+Shift+Z" : "Ctrl+Y");
