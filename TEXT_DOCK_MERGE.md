# Contextual text dock: merge notes (applied onto the production baseline)

New files: src/features/canvas/richText/*, src/components/app/textDock/*, RichTextOverlay.jsx, SlashMenu.jsx,
TextWidthHandle.jsx, src/styles/text-context-dock.css, tests/rich-text-*.test.js (6 files).

Modified (only these existing files):
- ToolOptionsDock.jsx   renders <TextContextDock> for text, registers host fonts   (identical to old baseline, applied cleanly)
- SketchiziCanvas.jsx   attachRichTextEditor + RichTextOverlay/TextWidthHandle/SlashMenu mounts (3-way merged with your perf work)
- markdownListShortcuts.js  [] checkbox, checklist continuation, Title 28 / Heading 20 / Body 15 (3-way merged with your nested-list Enter fix)
- tests/markdown-list-shortcuts.test.js  heading sizes + checkbox test (3-way merged)
- textMeasure.js, fontFamilyDefaults.js, styles.css, main.jsx   font ids 20-22 + CSS import

Known follow-ups: old text controls in ToolOptionsDock.jsx are now unreachable (kept because existing source-regex tests read them);
PNG/SVG export does not include overlay formatting (same as grid fills).
