import { createPortal } from "react-dom";
import { CaptureUpdateAction, getCommonBounds, newElementWith, sceneCoordsToViewportCoords } from "@excalidraw/excalidraw";
import { getActiveSelectedElementIds } from "../../features/canvas/selectedElementIds.js";
import { getLinkHost } from "../../features/links/linkBridge.js";
import "./CanvasLinkPills.css";

const MAX_PILLS = 60;

/**
 * Link pills over the canvas. A shape that links somewhere shows a pill with the first target (and "+N"). The selected shape
 * also shows a small card listing every link, each with a remove button. Links live in `customData.links` on the element.
 */
export default function CanvasLinkPills({ api, canvasRootRef, elements, canEdit }) {
  const host = getLinkHost();
  const state = api?.getAppState();
  const linked = host && state ? elements.filter((el) => !el.isDeleted && Array.isArray(el.customData?.links) && el.customData.links.length) : [];
  const container = linked.length ? canvasRootRef.current?.querySelector(":scope > .excalidraw") : null;
  if (!container || !state) return null;

  const bounds = container.getBoundingClientRect();
  const origin = { x: bounds.left + container.clientLeft, y: bounds.top + container.clientTop };
  const selected = new Set(getActiveSelectedElementIds(state.selectedElementIds));

  const removeLink = (element, address) => {
    const all = api.getSceneElementsIncludingDeleted();
    const current = all.find((e) => e.id === element.id);
    if (!current || !canEdit) return;
    const links = (current.customData?.links ?? []).filter((l) => l !== address);
    const customData = { ...current.customData };
    if (links.length) customData.links = links; else delete customData.links;
    const updated = newElementWith(current, { customData });
    api.updateScene({ elements: all.map((e) => (e.id === current.id ? updated : e)), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  };

  const items = [];
  for (const element of linked) {
    if (items.length >= MAX_PILLS) break;
    const [minX, minY, maxX, maxY] = getCommonBounds([element]);
    const start = sceneCoordsToViewportCoords({ sceneX: minX, sceneY: minY }, state);
    const end = sceneCoordsToViewportCoords({ sceneX: maxX, sceneY: maxY }, state);
    if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) continue;
    const right = origin.x + container.clientWidth;
    const bottom = origin.y + container.clientHeight;
    if (start.x >= right || end.x <= origin.x || start.y >= bottom || end.y <= origin.y) continue;
    items.push({ element, left: start.x - origin.x, top: Math.max(2, start.y - origin.y - 28), cardTop: end.y - origin.y + 8, isSelected: selected.has(element.id) && selected.size === 1 });
  }
  if (!items.length) return null;

  return createPortal(
    <div className="sk-link-pills">
      {items.map(({ element, left, top, cardTop, isSelected }) => {
        const links = element.customData.links;
        const first = host.describe(links[0]);
        return (
          <div key={element.id}>
            <button type="button" className={`sk-link-pill${first.status.startsWith("missing") ? " is-missing" : ""}`} style={{ left, top }}
              onPointerDown={(e) => e.stopPropagation()} onClick={() => host.open(links[0])} title={first.label}>
              {first.label}{links.length > 1 ? ` +${links.length - 1}` : ""}
            </button>
            {isSelected && (
              <div className="sk-link-card" style={{ left, top: cardTop }} onPointerDown={(e) => e.stopPropagation()}>
                <strong>{element.text || "Shape"}</strong>
                <span>Linked to {links.length} {links.length === 1 ? "place" : "places"}</span>
                {links.map((address) => {
                  const info = host.describe(address);
                  return (
                    <div key={address} className="sk-link-card-row">
                      <button type="button" className={info.status.startsWith("missing") ? "is-missing" : ""} onClick={() => host.open(address)}>{info.label}</button>
                      {canEdit && <button type="button" aria-label="Remove link" onClick={() => removeLink(element, address)}>×</button>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>,
    container,
  );
}
