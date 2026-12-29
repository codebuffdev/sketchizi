import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const auth = readFileSync(new URL('../src/features/auth/AuthenticationControl.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/ui-modernization.css', import.meta.url), 'utf8');

test('sign-in dialog is portalled to the viewport-level body while its trigger remains in place', () => {
  assert.match(auth, /import \{ createPortal \} from "react-dom"/);
  assert.match(auth, /document\.body/);
  assert.doesNotMatch(auth, /document\.querySelector\("\.app"\)/);
  assert.match(auth, /dialogOpen && dialogHost && createPortal\(/);
  assert.match(auth, /<div className="auth-dialog-backdrop" role="presentation"/);
  assert.match(auth, /<section className="auth-dialog" role="dialog" aria-modal="true"/);
  assert.match(auth, /dialogHost\s*\)\}/);
  assert.match(auth, /className="auth-header-button[^\"]*" type="button"/);
});

test('body-portalled auth backdrop centers the dialog with viewport positioning and mobile-safe overflow', () => {
  assert.match(css, /\.auth-dialog-backdrop\s*\{[^}]*position: fixed !important;[^}]*inset: 0 !important;[^}]*align-items: center;[^}]*justify-content: center;/s);
  assert.match(css, /\.auth-dialog-backdrop \.auth-dialog\s*\{[^}]*width: min\(390px, 100%\);[^}]*max-height: calc\(100dvh[^}]*overflow-y: auto;/s);
  assert.doesNotMatch(css, /\.app \.auth-dialog-backdrop\s*\{/);
});

test('sign-in keeps Escape and backdrop-click dismissal', () => {
  assert.match(auth, /closeOnEscape\(\(\) => setDialogOpen\(false\)\)/);
  // The shared handler listens on the window in the capture phase, before the editor can take the key.
  const shared = readFileSync(new URL("../src/features/hud/popoverEscape.js", import.meta.url), "utf8");
  assert.match(shared, /window\.addEventListener\("keydown", \(event\) => \{[\s\S]*?close\(event\) === false\) return;[\s\S]*?\}, true\);/);
  assert.match(auth, /aria-label="Close sign-in dialog" autoFocus/);
  assert.match(auth, /event\.target === event\.currentTarget\) setDialogOpen\(false\)/);
  assert.match(auth, /onClick=\{\(\) => setDialogOpen\(false\)\}/);
});
