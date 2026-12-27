/**
 * The person's own Gemini key: kept in this browser, for one account, for as long as that account is signed in.
 * It is taken away by Remove key, by signing out, and when the server says that nobody, or someone else, is signed in.
 */
const KEY = "sketchizi.aiAsk.byokKey.v1";

const box = (name) => { try { return globalThis[name] || null; } catch { return null; } };
const parse = (raw) => {
  try {
    const value = JSON.parse(raw);
    return value?.schemaVersion === 1 && value.accountId && typeof value.key === "string" && value.key ? value : null;
  } catch { return null; }
};

export function forgetAiKey() {
  for (const name of ["localStorage", "sessionStorage"]) { try { box(name)?.removeItem(KEY); } catch { /* storage is blocked: nothing was kept */ } }
}

/** False when the browser does not let the page keep anything. */
export function saveAiKey(accountId, key, inUse = true) {
  try {
    const store = box("localStorage");
    store.setItem(KEY, JSON.stringify({ schemaVersion: 1, accountId, key, inUse }));
    return store.getItem(KEY) !== null;
  } catch { return false; }
}

/** `{ key, inUse }` for this account, or null. `inUse` tells whether the person last asked with their own key. */
export function readAiKey(accountId) {
  try {
    const raw = box("localStorage")?.getItem(KEY);
    // Keys were kept per browser tab before.
    const value = parse(raw || box("sessionStorage")?.getItem(KEY));
    if (value?.accountId !== accountId) { if (value || raw) forgetAiKey(); return null; }
    if (!raw && saveAiKey(accountId, value.key)) box("sessionStorage")?.removeItem(KEY);
    return { key: value.key, inUse: value.inUse !== false };
  } catch { return null; }
}

export function markAiKeyInUse(accountId, inUse) {
  const saved = readAiKey(accountId);
  if (saved && saved.inUse !== inUse) saveAiKey(accountId, saved.key, inUse);
}

/** Called with who the server says is signed in (null for nobody). */
export function keepAiKeyOnlyFor(accountId) {
  if (accountId) readAiKey(accountId); else forgetAiKey();
}

/** Tells when the key was saved or removed in another tab of this browser. */
export function onAiKeyChange(listener) {
  const heard = (event) => { if (event.key === KEY || event.key === null) listener(); };
  window.addEventListener("storage", heard);
  return () => window.removeEventListener("storage", heard);
}
