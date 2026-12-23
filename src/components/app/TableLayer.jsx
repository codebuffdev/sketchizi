import { useCallback, useEffect, useRef, useState } from "react";
import { sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import TableEditor from "./TableEditor.jsx";
import { useClickToPlace } from "./useClickToPlace.js";
import { isTypingTarget } from "../../features/canvas/codeBlock/codeBlockShortcut.js";
import { restoreCodeBlock as restoreElement, setCodeBlockOpacity as setElementOpacity } from "../../features/canvas/codeBlock/codeBlockScene.js";
import { focusVisibleCanvas } from "../../features/canvas/presetShapeInsertion.js";
import { TABLE_TOOL_ID, findTables, hitTestTable, newTableRows, readTable } from "../../features/canvas/table/tableModel.js";
import { measureTable } from "../../features/canvas/table/tableLayout.js";
import { insertTable, rethemeTables, updateTable } from "../../features/canvas/table/tableScene.js";
import "../../styles/table-tool.css";

/** Table tool: a click places a table and opens its editor; double-click or Enter edits an existing one. */
export default function TableLayer({ apiRef, canvasRootRef, canvasRevision = 0, canEdit = true, viewModeEnabled = false, canvasTheme = "light", sceneKey = null }) {
  const layerRef = useRef(null);
  const [session, setSession] = useState(null);
  const sessionRef = useRef(null);
  sessionRef.current = session;
  const interactive = canEdit && !viewModeEnabled;
  const themeRef = useRef(canvasTheme);
  themeRef.current = canvasTheme;

  useClickToPlace({
    toolId: TABLE_TOOL_ID, apiRef, canvasRootRef, canvasRevision, enabled: interactive,
    onPlace: ({ x, y }) => setSession({ id: null, x, y, scale: 1, data: { rows: newTableRows(), header: true, theme: themeRef.current } }),
  });

  const openEdit = useCallback((element, cell = null) => {
    const api = apiRef.current;
    const data = readTable(element);
    api.updateScene({ appState: { selectedElementIds: {} }, captureUpdate: "NEVER" });
    setElementOpacity(api, element.id, 0);
    setSession({ id: element.id, x: element.x, y: element.y, scale: element.width / measureTable(data).width, cell, original: { id: element.id, opacity: element.opacity ?? 100 }, data });
  }, [apiRef]);

  // The canvas takes the keyboard back, or Ctrl+Z and Delete would do nothing.
  const commit = useCallback((next) => {
    requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) focusVisibleCanvas(); });
    const current = sessionRef.current;
    const api = apiRef.current;
    setSession(null);
    if (!current || !api) return;
    const data = { ...next, theme: themeRef.current };
    if (!current.id) { insertTable(api, { x: current.x, y: current.y, ...data }); return; }
    restoreElement(api, current.original); // not undoable, so one Undo returns to the table as it was
    if (JSON.stringify([current.data.rows, current.data.header, current.data.theme]) !== JSON.stringify([data.rows, data.header, data.theme])) updateTable(api, current.id, data, current.scale);
    else api.updateScene({ appState: { selectedElementIds: { [current.id]: true } }, captureUpdate: "NEVER" });
  }, [apiRef]);

  // A tab switch while editing must not leave the table hidden.
  useEffect(() => () => {
    const current = sessionRef.current;
    if (current?.id && apiRef.current) { try { restoreElement(apiRef.current, current.original); } catch { /* scene already gone */ } }
  }, [apiRef]);

  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !interactive) return undefined;
    const stop = (event) => { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); };
    const onDoubleClick = (event) => {
      if (!(event.target instanceof HTMLCanvasElement)) return;
      const api = apiRef.current;
      const point = viewportCoordsToSceneCoords({ clientX: event.clientX, clientY: event.clientY }, api.getAppState());
      const element = hitTestTable(api.getSceneElements(), point);
      if (!element || element.locked) return;
      stop(event);
      const layout = measureTable(readTable(element));
      const scale = element.width / layout.width;
      const at = (sizes, offset) => { let end = 0; return Math.max(0, sizes.findIndex((size) => { end += size; return offset <= end; })); };
      openEdit(element, [at(layout.heights, (point.y - element.y) / scale), at(layout.columns, (point.x - element.x) / scale)]);
    };
    const onKeyDown = (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || sessionRef.current || isTypingTarget(event.target)) return;
      const api = apiRef.current;
      const selected = Object.entries(api?.getAppState?.()?.selectedElementIds || {}).filter(([, on]) => on).map(([id]) => id);
      const element = selected.length === 1 && findTables(api.getSceneElements()).find((candidate) => candidate.id === selected[0]);
      if (!element || element.locked || event.target.closest?.("button")) return;
      stop(event);
      openEdit(element);
    };
    root.addEventListener("dblclick", onDoubleClick, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      root.removeEventListener("dblclick", onDoubleClick, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [apiRef, canvasRootRef, interactive, openEdit]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { if (apiRef.current?.getSceneElements) rethemeTables(apiRef.current, canvasTheme); } catch { /* scene not ready yet */ }
    });
    return () => cancelAnimationFrame(frame);
  }, [apiRef, canvasTheme, sceneKey, canvasRevision > 0]);

  const appState = apiRef.current?.getAppState?.();
  const rect = layerRef.current?.getBoundingClientRect();
  let editor = null;
  if (session && appState && rect) {
    const at = sceneCoordsToViewportCoords({ sceneX: session.x, sceneY: session.y }, appState);
    editor = <TableEditor key={session.id ?? "new"} session={session} left={at.x - rect.left} top={at.y - rect.top} zoom={(Number(appState.zoom?.value) || 1) * session.scale} theme={canvasTheme} onCommit={commit} />;
  }
  return <div ref={layerRef} className="sk-table-layer">{editor}</div>;
}
