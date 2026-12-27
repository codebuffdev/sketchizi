// A saved file as the contents of a tab, however it is opened: from a link when the page loads, or in place from Saved Files.
import { restoreElements } from "@excalidraw/excalidraw";
import { normalizeCloudDiagramResponse } from "./cloudDiagramPayload.js";
import { SYSTEM_DESIGN_TAB_MODE, resolveCloudTabMode, tabPatchForMode } from "./cloudTabMode.js";
import { withCurrentName } from "./tabLabel.js";
import { DEFAULT_SYSTEM_DESIGN_TAB_STATE } from "../system-design/systemDesignTabState.js";

/** `result`: the server's answer. Returns the file's `diagram`, `document` and `session`, and the fields (`tab`) of a tab that holds it. */
export function readCloudFile(result, { diagramId, projectId }) {
  const { diagram, document, name } = normalizeCloudDiagramResponse(result, diagramId);
  // A Storyboards board reopens as Storyboards (not a plain canvas): the mode is read from the
  // document's extensions, with a frameOrder heuristic for boards saved before the marker existed.
  const mode = tabPatchForMode(resolveCloudTabMode(document), document);
  const session = {
    active: true,
    diagramId: diagram.id || diagramId,
    projectId: diagram.projectId || projectId,
    revision: diagram.revision ?? result?.revision ?? result?.version ?? 0,
    name: diagram.name || "Cloud diagram",
  };
  const snapshot = {
    elements: restoreElements(document.elements, null, { repairBindings: true }),
    appState: document.appState || {}, files: document.files || {},
    metadata: document.metadata || {}, extensions: document.extensions || {},
    format: document.format || diagram.format || "excalidraw", file: null,
    // A System Design file opens with its studio, as it was made.
    ...(mode.type === SYSTEM_DESIGN_TAB_MODE ? { systemDesign: { ...DEFAULT_SYSTEM_DESIGN_TAB_STATE, active: true } } : {}),
    cloudSession: { ...session }, cloudDetached: false,
    cloudSaveState: { state: "saved", error: "" }, cloudDocumentName: name,
  };
  return { diagram, document, session, tab: withCurrentName({ ...mode, name, snapshot, dirty: false }) };
}
