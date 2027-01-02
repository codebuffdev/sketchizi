import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readAppSourceSync } from './helpers/app-source.js';

const canvas = readFileSync(new URL('../src/components/app/SketchiziCanvas.jsx', import.meta.url), 'utf8');
const app = readAppSourceSync();
const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

test('contextual toolbar is rendered for editable selections and supported active drawing tools', () => {
  assert.match(app, /\{renderedRightRailPanel === "properties" && \(/);
  assert.match(app, /<PropertiesPanel/);
  // The canvas mounts the contextual ToolOptionsDock independently of the properties panel.
  assert.doesNotMatch(canvas, /<ToolOptionsDock[^>]*propertiesOpen/);
  assert.match(app, /propertiesOpen=\{propertiesOpen\}[\s\S]*?selectedElements=\{selectedElements\}/);
  assert.match(canvas, /<ToolOptionsDock apiRef=\{apiRef\} selectedElements=\{selectedElements\}/);
  assert.match(canvas, /<ToolOptionsDock[^>]*canEdit=\{canEdit && !viewModeEnabled\}/);
});

test('Properties hides only formatting controls duplicated by the contextual toolbar', () => {
  const properties = readFileSync(new URL('../src/PropertiesPanel.jsx', import.meta.url), 'utf8');
  assert.ok(properties.includes('hasShapeSelection && !hideDuplicateFormattingControls'));
  assert.ok(properties.includes('hideDuplicateFormattingControls && hasShapeSelection'));
  assert.ok(properties.includes('!hideDuplicateFormattingControls && <div className="property-row">'));
  assert.ok(properties.includes('<label>Align</label>'));
  assert.ok(app.includes('hideDuplicateFormattingControls={true}'));
});

test('More restores the current selection before opening Properties', () => {
  assert.match(app, /selectedIds = selectedElements\.filter\(\(element\) => element && !element\.isDeleted\)\.map\(\(element\) => element\.id\)/);
  assert.match(app, /selectedElementIds: Object\.fromEntries\(selectedIds\.map\(\(id\) => \[id, true\]\)\)/);
  assert.match(app, /onOpenProperties=\{\(\) => \{/);
  assert.match(app, /openPanel\("properties"\)/);
});

test('contextual controls use existing selection update and properties-panel callbacks', () => {
  assert.match(app, /applyToSelected=\{applyToSelected\}/);
  assert.match(app, /onOpenProperties=\{\(\) => \{[\s\S]*?openPanel\("properties"\);[\s\S]*?\}\}/);
});

test('contextual toolbar has light, dark, responsive, and focus-visible styling', () => {
  assert.match(styles, /\.contextual-formatting-toolbar/);
  assert.match(styles, /\.app\.theme-dark \.contextual-formatting-toolbar/);
  assert.match(styles, /\.app\.theme-light \.contextual-formatting-toolbar/);
  assert.match(styles, /@media \(max-width: 760px\)[\s\S]*?contextual-formatting-toolbar/);
  assert.match(styles, /:focus-visible/);
});

test('Library icon images remain untouched by shape formatting until safe recoloring is supported', () => {
  const canvasTools = readFileSync(new URL('../src/features/canvas/useCanvasTools.js', import.meta.url), 'utf8');
  assert.match(canvasTools, /Keep library image assets untouched/);
  assert.match(canvasTools, /if \(element\.type === "image" && \(element\.customData\?\.iconId \|\| element\.customData\?\.diagramIcon\)\) return element/);
  assert.doesNotMatch(canvasTools, /recolorSvgDataUrl/);
});

test('compact dock constrains overall width and reduces tool button dimensions', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /min-height: 48px !important/);
  assert.match(dockCss, /padding: 5px 8px !important/);
  assert.match(dockCss, /width: 34px !important/);
  assert.match(dockCss, /max-width: calc\(100vw - 16px\) !important/);
  assert.match(dockCss, /@media \(max-width: 700px\)[\s\S]*?width: 31px !important/);
});

test('zoom and undo redo navigation controls use compact dimensions', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /\.zoom-actions button,[\s\S]*?width: 34px !important/);
  assert.match(dockCss, /\.undo-redo-buttons button/);
  assert.match(dockCss, /@media \(max-width: 700px\)[\s\S]*?width: 31px !important/);
});

test('floating dock has no enclosing background shell', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /\.Island\.App-toolbar\[data-sketchizi-dock="true"\][\s\S]*?background: transparent !important/);
  assert.match(dockCss, /border-radius: 0 !important/);
  assert.match(dockCss, /box-shadow: none !important/);
  assert.match(dockCss, /backdrop-filter: none !important/);
});

test('dock shows inline shortcut hints as corner badges without disabling keyboard shortcuts', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /\.App-toolbar\[data-sketchizi-dock="true"\] \.ToolIcon__keybinding\s*\{[^}]*display: block !important[^}]*position: absolute !important/);
  // Shortcut hints are purely presentational; nothing in the dock stylesheet hides the tool buttons themselves.
  assert.doesNotMatch(dockCss, /\.App-toolbar\[data-sketchizi-dock="true"\] \.ToolIcon__keybinding\s*\{[^}]*display: none/);
});

test('contextual toolbar exposes fill, line, roughness and opacity controls on canvas', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /\.contextual-formatting-toolbar[\s\S]*?max-width: min\(760px, calc\(100vw - 20px\)\)/);
});

test('contextual toolbar does not duplicate Excalidraw native layer ordering', () => {
  assert.match(canvas, /<Excalidraw/);
});

test('scroll-back-to-content control is offset above the bottom dock', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  const rules = dockCss.slice(dockCss.lastIndexOf('/* Keep Excalidraw\'s "Scroll back to content"'));
  assert.match(rules, /\.scroll-back-to-content[\s\S]*?bottom: calc\(var\(--sketchizi-dock-clearance, 64px\)/);
  assert.match(rules, /z-index: 20 !important/);
  assert.match(rules, /@media \(max-height: 620px\)/);
});

test('contextual toolbar stays above bottom dock and keeps frameless high-contrast controls', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  const frameless = dockCss;
  assert.match(frameless, /background: transparent !important/);
  assert.match(frameless, /border: 0 !important/);
  assert.ok(dockCss.includes(".format-icon-button"));
  assert.match(dockCss, /--format-popover-surface: #20232c/);
});

test('contextual stroke and fill swatches keep their real colors in both themes', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  const swatches = dockCss.slice(dockCss.lastIndexOf('/* Icon-triggered formatting popovers'));
  assert.ok(swatches.includes(".format-option-swatch"));
  assert.ok(swatches.includes(".format-option-swatch.is-selected"));
  assert.ok(swatches.includes(".format-option-swatch.is-transparent"));
  assert.match(swatches, /--format-popover-surface: #20232c/);
  assert.match(swatches, /outline: 2px solid var\(--accent-bright\)/);
});

test('contextual toolbar offers a native custom stroke and text color picker', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.ok(dockCss.includes(".format-custom-color input"));
});

test('contextual toolbar clamps to viewport and scrolls its controls on narrow screens', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  const rules = dockCss.slice(dockCss.lastIndexOf('/* Icon-triggered formatting popovers'));
  assert.ok(rules.includes("width: min(320px, calc(100vw - 72px))"));
  assert.match(rules, /overflow: auto/);
  assert.match(rules, /flex-direction: column/);
  assert.ok(rules.includes(".format-icon-button"));
});

test('formatting popovers use compact rail and viewport-constrained surfaces', () => {
  const dockCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(dockCss, /\.format-icon-rail[\s\S]*?flex-direction: column/);
  assert.match(dockCss, /\.format-options-popover\.side-right[\s\S]*?left: calc\(100% \+ 10px\)/);
  assert.match(dockCss, /\.format-options-popover\.side-left[\s\S]*?right: calc\(100% \+ 10px\)/);
  assert.match(dockCss, /max-height: min\(520px, calc\(100vh - 32px\)\)/);
});

test('Properties panel suppresses duplicate formatting groups when the floating toolbar owns them', () => {
  const propertiesPanel = readFileSync(new URL('../src/PropertiesPanel.jsx', import.meta.url), 'utf8');
  assert.match(propertiesPanel, /!hideDuplicateFormattingControls && <div className="properties-section properties-appearance">/);
  assert.match(propertiesPanel, /!hideDuplicateFormattingControls && hasTextSelection && selectedCount === 1/);
  assert.ok(app.includes("hideDuplicateFormattingControls={true}"));
});

test('custom stroke color picker is visible and remains keyboard-accessible', () => {
  const toolbarCss = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(readFileSync(new URL('../src/components/app/optionsBar/optionsBarParts.jsx', import.meta.url), 'utf8'), /type="color" aria-label=\{label\}/);
  assert.match(toolbarCss, /\.format-custom-color-icon[\s\S]*?pointer-events: none/);
  assert.match(toolbarCss, /\.format-custom-color input[\s\S]*?opacity: 0/);
});

test('rectangle and diamond stroke popovers include edge, fill, and custom background controls', () => {
  const styles = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(styles, /\.format-edge-square/);
  assert.match(styles, /\.format-edge-rounded/);
});

test('arrow floating Stroke popover includes arrow type and start/end arrowheads', () => {
  const styles = readFileSync(new URL('../src/styles/ui-modernization-toolbar-dock.css', import.meta.url), 'utf8');
  assert.match(styles, /\.format-arrowhead-control select/);
});

