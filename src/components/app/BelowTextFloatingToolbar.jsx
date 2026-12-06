import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { applyStylePatch } from "../../features/canvas/gridFill.js";
import { commitStyleScene } from "../../features/canvas/styleOnlyUpdate.js";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { FLOATING_TOOLBAR_ATTR, restoreEditorFocus, shouldKeepEditorFocus } from "../../features/canvas/spatialText/focusGuard.js";
import { clearSpatialSession, getSpatialSession, subscribeSpatialSession } from "../../features/canvas/spatialText/spatialTextSession.js";
import { computeBelowToolbarPlacement, isRectOutsideViewport, sceneRectToClientRect } from "../../features/canvas/spatialText/toolbarPlacement.js";
import { elementSceneRect, getSpatialVariant } from "../../features/canvas/spatialText/spatialTextModel.js";
import { FREEFORM_SIZE, clampStepper, getToolbarControls } from "../../features/canvas/spatialText/toolbarModel.js";
import { bringSpatialElementToFront, deleteSpatialElement, duplicateSpatialElement, patchSpatialElement } from "../../features/canvas/spatialText/spatialTextScene.js";
import { formatWholeSource } from "../../features/canvas/markdownBox/markdownFormat.js";
import { applyToolbarAction } from "../../features/canvas/markdownBox/markdownEditing.js";
import { readMarkdownBox, resolveMarkdownStyle } from "../../features/canvas/markdownBox/markdownBoxModel.js";
import { readCodeBlock } from "../../features/canvas/codeBlock/codeBlockModel.js";
import { codeLanguageOf } from "../../features/canvas/codeBlock/codeToolbarModel.js";
import { copyTextToClipboard } from "../../features/canvas/codeBlock/copyToClipboard.js";
import "../../styles/spatial-text.css";

const useSession = () => useSyncExternalStore(subscribeSpatialSession, getSpatialSession, getSpatialSession);

const findViewport = (root) => root?.querySelector?.(".excalidraw") || null;

/** Cheap rAF poll of numbers only (no layout reads): re-render when zoom / pan / size / the subject's geometry change. */
function useViewportTick(apiRef, active) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    let frame = 0;
    let last = "";
    const loop = () => {
      const api = apiRef.current;
      const s = api?.getAppState?.();
      if (s) {
        const editing = s.editingTextElement;
        const ids = Object.keys(s.selectedElementIds || {}).filter((id) => s.selectedElementIds[id]);
        const el = (api.getSceneElements?.() || []).find((e) => e.id === (editing?.id || ids[0]));
        const key = [s.scrollX, s.scrollY, s.zoom?.value ?? s.zoom, s.width, s.height, s.offsetLeft, s.offsetTop, el?.x, el?.y, el?.width, el?.height, el?.version].join("|");
        if (key !== last) { last = key; setTick((t) => t + 1); }
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    const onResize = () => setTick((t) => t + 1);
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", onResize); };
  }, [apiRef, active]);
}

/** Resolve what the toolbar is attached to: a live editor session, the native text editor, or the single selection. */
function resolveSubject(api, session, selectedElements) {
  if (session) return { source: "session", variant: session.variant, session, element: null };
  const appState = api?.getAppState?.() || {};
  const editing = appState.editingTextElement;
  if (editing && !editing.containerId) {
    const live = (api.getSceneElements?.() || []).find((e) => e.id === editing.id) || editing;
    return { source: "native", variant: "text", element: live, session: null };
  }
  const live = (selectedElements || []).filter((e) => e && !e.isDeleted);
  if (live.length !== 1) return null;
  const variant = getSpatialVariant(live[0]);
  return variant ? { source: "element", variant, element: live[0], session: null } : null;
}

function Icon({ id }) {
  const common = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  switch (id) {
    case "duplicate": return <svg {...common}><rect x="5.5" y="5.5" width="8" height="8" rx="1.8" /><path d="M10.5 3.5v-.2A1.8 1.8 0 0 0 8.7 1.5H3.8a1.8 1.8 0 0 0-1.8 1.8v4.9a1.8 1.8 0 0 0 1.8 1.8h.2" /></svg>;
    case "delete": return <svg {...common}><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.6 9h6.8l.6-9M6.5 6.5v4M9.5 6.5v4" /></svg>;
    case "bring-to-front": return <svg {...common}><rect x="2" y="2" width="8" height="8" rx="1.5" /><path d="M6 14h6.5a1.5 1.5 0 0 0 1.5-1.5V6" /></svg>;
    case "copy": return <svg {...common}><rect x="5.5" y="5.5" width="8" height="8" rx="1.8" /><path d="M10.5 3.5A1.8 1.8 0 0 0 8.7 1.5H3.8A1.8 1.8 0 0 0 2 3.3v4.9" /></svg>;
    case "list": return <svg {...common}><path d="M6 4h7.5M6 8h7.5M6 12h7.5" /><circle cx="2.8" cy="4" r=".6" fill="currentColor" /><circle cx="2.8" cy="8" r=".6" fill="currentColor" /><circle cx="2.8" cy="12" r=".6" fill="currentColor" /></svg>;
    case "checklist": return <svg {...common}><path d="M7 4h6.5M7 8h6.5M7 12h6.5" /><path d="m1.8 4 1 1 1.6-1.9M1.8 8.2h2.6M1.8 12h2.6" /></svg>;
    case "left": return <svg {...common}><path d="M2 3.5h12M2 7h7.5M2 10.5h12M2 14h7.5" /></svg>;
    case "center": return <svg {...common}><path d="M2 3.5h12M4.2 7h7.6M2 10.5h12M4.2 14h7.6" /></svg>;
    case "right": return <svg {...common}><path d="M2 3.5h12M6.5 7H14M2 10.5h12M6.5 14H14" /></svg>;
    default: return null;
  }
}

function ToolbarButton({ control, onRun }) {
  const label = control.shortcut ? `${control.label} (${control.shortcut.replace("Mod", /Mac|iP/.test(navigator.platform || "") ? "⌘" : "Ctrl")})` : control.label;
  return (
    <button
      type="button"
      className={`stx-btn${control.pressed ? " is-pressed" : ""}${control.danger ? " is-danger" : ""}`}
      aria-label={control.label}
      aria-pressed={control.pressed === undefined ? undefined : Boolean(control.pressed)}
      data-tip={label}
      onClick={() => onRun(control.id)}
    >
      {control.text && control.id !== "copy" ? <span className={`stx-text stx-text--${control.id}`}>{control.text}</span> : <Icon id={control.id === "copy" && control.text === "✓" ? "copy" : control.id} />}
      {control.id === "copy" && control.text === "✓" ? <span className="stx-text">✓</span> : null}
    </button>
  );
}

function Menu({ control, onRun }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const esc = (event) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", close, true); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  return (
    <div className="stx-menu" ref={ref}>
      <button type="button" className={`stx-btn stx-btn--menu${open ? " is-pressed" : ""}`} aria-haspopup="listbox" aria-expanded={open} aria-label={control.label} data-tip={control.label} onClick={() => setOpen((v) => !v)}>
        <span className="stx-text">{control.text}</span>
        <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d="m1.5 3 2.5 2.5L6.5 3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <div className="stx-popover" role="listbox" aria-label={control.label} {...{ [FLOATING_TOOLBAR_ATTR]: "true" }}>
          {control.options.map((option) => (
            <button key={String(option.value)} type="button" role="option" aria-selected={option.value === control.value} className={`stx-option${option.value === control.value ? " is-selected" : ""}`}
              onClick={() => { setOpen(false); onRun(control.id, option.value); }}>
              {option.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Swatches({ control, onRun }) {
  return (
    <div className="stx-swatches" role="radiogroup" aria-label={control.label}>
      {control.options.map((option) => (
        <button key={String(option.value)} type="button" role="radio" aria-checked={option.value === control.value} aria-label={option.label} data-tip={option.label}
          className={`stx-swatch${option.value === control.value ? " is-selected" : ""}${option.color ? "" : " is-none"}`}
          style={option.color ? { "--stx-swatch": option.color } : undefined}
          onClick={() => onRun(control.id, option.value)} />
      ))}
    </div>
  );
}

function Segmented({ control, onRun }) {
  return (
    <div className="stx-segmented" role="radiogroup" aria-label={control.label}>
      {control.options.map((option) => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === control.value} aria-label={option.label} data-tip={option.label}
          className={`stx-btn${option.value === control.value ? " is-pressed" : ""}`} onClick={() => onRun(control.id, option.value)}>
          <Icon id={option.value} />
        </button>
      ))}
    </div>
  );
}

function Stepper({ control, onRun }) {
  return (
    <div className="stx-stepper" role="group" aria-label={control.label}>
      <button type="button" className="stx-btn" aria-label={`Decrease ${control.label.toLowerCase()}`} data-tip={`Decrease ${control.label.toLowerCase()}`} disabled={control.value <= control.min} onClick={() => onRun(`${control.id}-dec`)}>−</button>
      <span className="stx-stepper-value" aria-live="polite" aria-label={`${control.label} ${control.value}`}>{control.value}</span>
      <button type="button" className="stx-btn" aria-label={`Increase ${control.label.toLowerCase()}`} data-tip={`Increase ${control.label.toLowerCase()}`} disabled={control.value >= control.max} onClick={() => onRun(`${control.id}-inc`)}>+</button>
    </div>
  );
}

export default function BelowTextFloatingToolbar({ apiRef, canvasRootRef, canvasRevision = 0, selectedElements = [], canEdit = true, canvasTheme = "light", onOpenProperties = null }) {
  const session = useSession();
  const toolbarRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef(0);
  // `selectedElements` already re-renders on selection changes; canvasRevision covers scene edits.
  const subject = canEdit ? resolveSubject(apiRef.current, session, selectedElements) : null;
  useViewportTick(apiRef, Boolean(subject));
  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  /* ------------------------------------------------------------ current style state, per source */
  const api = apiRef.current;
  const state = useMemo(() => {
    if (!subject) return null;
    const { variant, session: s, element } = subject;
    if (variant === "text") return { fontFamily: element.fontFamily, fontSize: Math.round(element.fontSize), textAlign: element.textAlign, ink: element.strokeColor };
    if (variant === "code") {
      const data = s ? s.data : readCodeBlock(element);
      return { language: codeLanguageOf(data), fontSize: data.fontSize, showLineNumbers: data.showLineNumbers, copied };
    }
    const data = s ? s.data : readMarkdownBox(element);
    const style = resolveMarkdownStyle(data);
    const formats = s?.getFormats ? s.getFormats() : {};
    return { ...style, boxPreset: data.style?.preset || "card", theme: canvasTheme, formats };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject?.source, subject?.variant, subject?.session, subject?.element, canvasRevision, canvasTheme, copied, session]);

  const controls = useMemo(() => (subject && state ? getToolbarControls(subject.variant, state) : []), [subject?.variant, state]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------------------------------------ placement */
  const placement = (() => {
    if (!subject) return null;
    const viewportEl = findViewport(canvasRootRef?.current);
    if (!api || !viewportEl) return null;
    const appState = api.getAppState?.() || {};
    const vr = viewportEl.getBoundingClientRect();
    const viewport = { left: vr.left, top: vr.top, right: vr.right, bottom: vr.bottom };
    let rect;
    if (subject.session?.getClientRect) {
      const r = subject.session.getClientRect();
      if (!r) return null;
      rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    } else {
      const el = subject.element;
      rect = sceneRectToClientRect(elementSceneRect(el), appState, { left: vr.left, top: vr.top });
    }
    if (isRectOutsideViewport(rect, viewport)) return null;
    return computeBelowToolbarPlacement({ element: rect, toolbar: size, viewport });
  })();

  useLayoutEffect(() => {
    const node = toolbarRef.current;
    if (!node) return;
    const { offsetWidth: width, offsetHeight: height } = node;
    setSize((cur) => (Math.abs(cur.width - width) < 0.5 && Math.abs(cur.height - height) < 0.5 ? cur : { width, height }));
  });

  /* ------------------------------------------------------------ commands */
  const refocus = useCallback(() => {
    const s = getSpatialSession();
    if (s?.focus) { s.focus(); return; }
    const editor = document.querySelector(".excalidraw-textEditorContainer textarea, textarea.excalidraw-wysiwyg");
    if (editor) restoreEditorFocus(editor);
  }, []);

  const applyNativeText = useCallback((patch) => {
    const current = apiRef.current;
    const element = subject?.element;
    if (!current || !element) return;
    const ids = new Set([element.id]);
    const elements = current.getSceneElements?.() || [];
    const now = Date.now();
    const updated = elements.map((el) => (ids.has(el.id)
      ? { ...applyStylePatch(el, patch), version: (Number(el.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: now }
      : el));
    commitStyleScene(current, { elements: updated, patchKeys: Object.keys(patch), captureUpdate: CaptureUpdateAction.IMMEDIATELY, neverCapture: CaptureUpdateAction.NEVER });
  }, [apiRef, subject?.element]);

  const run = useCallback(async (id, value) => {
    const current = apiRef.current;
    if (!current || !subject) return;
    const { variant, session: s, element } = subject;
    const afterSession = () => { if (s) refocus(); };

    // ---- element actions (identical for every variant)
    if (id === "duplicate" || id === "delete" || id === "bring-to-front") {
      // An open editor is committed first (the element then exists on the canvas); commit resolves to its id.
      const committedId = s ? await s.commit?.() : null;
      const targetId = element?.id || s?.id || committedId;
      const live = targetId ? (current.getSceneElements?.() || []).find((e) => e.id === targetId && !e.isDeleted) : null;
      if (!live) { if (s) clearSpatialSession(s); return; }
      if (id === "duplicate") duplicateSpatialElement(current, live);
      else if (id === "delete") deleteSpatialElement(current, live);
      else bringSpatialElementToFront(current, live);
      return;
    }
    if (id === "more") { onOpenProperties?.(); return; }

    // ---- freeform (native Excalidraw text)
    if (variant === "text") {
      if (id === "font-family") applyNativeText({ fontFamily: value });
      else if (id === "font-size-dec" || id === "font-size-inc") applyNativeText({ fontSize: clampStepper(Math.round(element.fontSize) + (id.endsWith("inc") ? 1 : -1) * FREEFORM_SIZE.step, FREEFORM_SIZE.min, FREEFORM_SIZE.max) });
      else if (id === "align") applyNativeText({ textAlign: value });
      else if (id === "ink") applyNativeText({ strokeColor: value });
      if (subject.source === "native") refocus();
      return;
    }

    // ---- code
    if (variant === "code") {
      let patch = null;
      if (id === "language") patch = { language: value };
      else if (id === "font-size-dec") patch = { fontSizeDelta: -1 };
      else if (id === "font-size-inc") patch = { fontSizeDelta: 1 };
      else if (id === "line-numbers") patch = { showLineNumbers: !(s ? s.data.showLineNumbers : readCodeBlock(element).showLineNumbers) };
      else if (id === "copy") {
        const code = s ? s.getText() : readCodeBlock(element).code;
        if (await copyTextToClipboard(code)) { setCopied(true); window.clearTimeout(copiedTimer.current); copiedTimer.current = window.setTimeout(() => setCopied(false), 1400); }
        afterSession();
        return;
      }
      if (!patch) return;
      if (s) { s.patch(patch); afterSession(); } else await patchSpatialElement(current, element, patch);
      return;
    }

    // ---- markdown + sticky
    const stylePatch = {
      "font-family": () => ({ fontFamily: value }),
      "font-size-dec": () => ({ fontSize: resolveMarkdownStyle(s ? s.data : readMarkdownBox(element)).fontSize - 1 }),
      "font-size-inc": () => ({ fontSize: resolveMarkdownStyle(s ? s.data : readMarkdownBox(element)).fontSize + 1 }),
      align: () => ({ textAlign: value }),
      surface: () => ({ style: { ...(element ? readMarkdownBox(element).style : {}), preset: value } }),
      "sticky-color": () => ({ stickyColor: value }),
    }[id];
    if (stylePatch) {
      const patch = stylePatch();
      if (patch.fontSize !== undefined) patch.fontSize = clampStepper(patch.fontSize, 10, 40);
      if (s) { s.patch(patch); afterSession(); } else await patchSpatialElement(current, element, patch);
      return;
    }
    // text formatting: caret/selection in an open editor, otherwise the whole note
    if (s) { s.format(id, value); return; }
    const data = readMarkdownBox(element);
    let next = data.source;
    if (id === "insert") {
      const end = data.source.length;
      const result = applyToolbarAction(value, { value: data.source, selectionStart: end, selectionEnd: end });
      if (result?.kind === "inline") next = result.value;
      else if (result?.text) next = `${data.source.trimEnd()}\n\n${result.text}`;
    } else {
      next = formatWholeSource(id, data.source);
    }
    if (next === data.source) return;
    await patchSpatialElement(current, element, { source: next });
  }, [apiRef, subject, refocus, applyNativeText, onOpenProperties]);

  if (!subject || !placement || !controls.length) return null;

  const body = (
    <div
      ref={toolbarRef}
      className={`stx-toolbar stx-toolbar--${subject.variant}`}
      role="toolbar"
      aria-label={`${subject.variant === "text" ? "Text" : subject.variant === "code" ? "Code block" : subject.variant === "sticky" ? "Sticky note" : "Markdown card"} formatting`}
      data-placement={placement.placement}
      data-testid="spatial-text-toolbar"
      {...{ [FLOATING_TOOLBAR_ATTR]: "true" }}
      style={{ left: placement.left, top: placement.top }}
      // Keep the editor's focus on buttons; real inputs keep native behaviour. Dropdown options are buttons too.
      onMouseDown={(event) => { if (shouldKeepEditorFocus(event.target)) event.preventDefault(); }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      {controls.map((control, index) => {
        if (control.kind === "separator") return <span key={`sep-${index}`} className="stx-sep" aria-hidden="true" />;
        if (control.kind === "menu") return <Menu key={control.id} control={control} onRun={run} />;
        if (control.kind === "swatches") return <Swatches key={control.id} control={control} onRun={run} />;
        if (control.kind === "segmented") return <Segmented key={control.id} control={control} onRun={run} />;
        if (control.kind === "stepper") return <Stepper key={control.id} control={control} onRun={run} />;
        return <ToolbarButton key={control.id} control={control} onRun={run} />;
      })}
    </div>
  );
  return createPortal(body, document.body);
}
