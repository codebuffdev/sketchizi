import { DEFAULT_FONT_FAMILY_ID } from "../canvas/fontFamilyDefaults.js";
import { putCachedFiles } from "../workspace/binaryFileCache.js";
import { buildIconMetadata } from "./styling/iconSourceRegistry.js";
import { getVisibleCanvasRect, nextFreeSpot } from "./clickPlacement.js";
import { packedIconSvg } from "./iconArt.js";
import { iconFile } from "./iconFile.js";
import { iconNamesShown } from "./iconNameChoice.js";
import { ICON_SIZE, ICON_SLOT_WIDTH, iconWithName } from "./iconWithName.js";
import { CaptureUpdateAction, restoreElements, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import { convertToExcalidrawElements } from "../canvas/convertElements.js";
import { logger } from "../../logging/logger";
import { awsResourceParts, isIntelligentAwsResourceIcon } from "../aws-resources/awsResourceService";
import { kubernetesResourceParts, isIntelligentKubernetesResourceIcon } from "../kubernetes-resources/kubernetesResourceService";
import { networkingResourceElements, isIntelligentNetworkingResourceIcon } from "../networking/networkingResourceService.js";
// Excalidraw places a text by its anchor: the middle for centered text, the left edge otherwise.
const textX = (x, width, align) => (align === "center" ? x + width / 2 : x);

export function createEditableLibraryElements(icon, x, y) {
    const source = icon?.source;
    const id = icon?.id || "";
    const groupId = `${source}-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const groups = [groupId];
    const elements = [];
    const add = (spec) => elements.push({ ...spec, groupIds: groups, customData: { ...(spec.customData || {}), diagramIcon: true, editableTemplate: true, iconId: icon.id, iconName: icon.name, iconCategory: icon.category, iconSource: source, ...buildIconMetadata(icon, "native", source) } });
    const text = (tx, ty, tw, value, opts = {}) => add({ type: "text", x: textX(tx, tw, opts.textAlign || "center"), y: ty, text: value, fontSize: opts.fontSize || 16, fontFamily: opts.fontFamily ?? DEFAULT_FONT_FAMILY_ID, textAlign: opts.textAlign || "center", verticalAlign: "top", strokeColor: opts.strokeColor || "#1e1e1e", backgroundColor: opts.backgroundColor || "transparent" });

    const box = (bx, by, bw, bh, opts = {}) => add({ type: "rectangle", x: bx, y: by, width: bw, height: bh, strokeColor: opts.strokeColor || "#1e1e1e", backgroundColor: opts.backgroundColor || "#ffffff", fillStyle: opts.fillStyle || "solid", strokeWidth: opts.strokeWidth || 2, roughness: 0, roundness: opts.roundness ?? { type: 3 } });
    const line = (x1, y1, x2, y2, opts = {}) => {
      const lx = Math.min(x1, x2), ly = Math.min(y1, y2);
      add({ type: "line", x: lx, y: ly, width: Math.abs(x2 - x1), height: Math.abs(y2 - y1), points: [[x1 - lx, y1 - ly], [x2 - lx, y2 - ly]], strokeColor: opts.strokeColor || "#1e1e1e", strokeWidth: opts.strokeWidth || 2, roughness: 0, strokeStyle: opts.strokeStyle || "solid", startArrowhead: opts.startArrowhead, endArrowhead: opts.endArrowhead });
    };
    const arrow = (x1, y1, x2, y2, opts = {}) => line(x1, y1, x2, y2, { ...opts, endArrowhead: opts.endArrowhead || "triangle" });
    const diamond = (dx, dy, dw, dh, opts = {}) => {
      const cx = dx + dw / 2, cy = dy + dh / 2;
      add({ type: "diamond", x: dx, y: dy, width: dw, height: dh, strokeColor: opts.strokeColor || "#5b55c7", backgroundColor: opts.backgroundColor || "#f6f4ff", fillStyle: "solid", strokeWidth: opts.strokeWidth || 2, roughness: 0 });
      return { cx, cy };
    };
    const ellipse = (ex, ey, ew, eh, opts = {}) => add({ type: "ellipse", x: ex, y: ey, width: ew, height: eh, strokeColor: opts.strokeColor || "#1e1e1e", backgroundColor: opts.backgroundColor || "#ffffff", fillStyle: "solid", strokeWidth: opts.strokeWidth || 2, roughness: 0 });

    if (source === "uml") {
      const W = 220, H = 150;
      switch (id) {
        case "uml-class":
        case "uml-abstract-class": {
          const abstract = id === "uml-abstract-class";
          box(x, y, W, H);
          line(x, y + 42, x + W, y + 42);
          line(x, y + 94, x + W, y + 94);
          text(x + 10, y + 6, W - 20, abstract ? "Abstract" : "Class", { fontSize: 21, textAlign: "center" });
          text(x + 14, y + 48, W - 28, abstract ? "# field: Type" : "+ field: Type", { fontSize: 14, textAlign: "left" });
          text(x + 14, y + 100, W - 28, abstract ? "# method()" : "+ method()", { fontSize: 14, textAlign: "left" });
          break;
        }
        case "uml-interface": {
          box(x, y, W, H);
          line(x, y + 48, x + W, y + 48);
          text(x + 8, y + 5, W - 16, "<<interface>>", { fontSize: 17, strokeColor: "#5b55c7" });
          text(x + 8, y + 53, W - 16, "Repository", { fontSize: 21 });
          text(x + 14, y + 104, W - 28, "+ save()", { fontSize: 14, textAlign: "left" });
          break;
        }
        case "uml-enum": {
          box(x, y, W, H);
          line(x, y + 46, x + W, y + 46);
          text(x + 8, y + 5, W - 16, "<<enum>>", { fontSize: 17, strokeColor: "#5b55c7" });
          text(x + 8, y + 51, W - 16, "Status", { fontSize: 20 });
          text(x + 14, y + 92, W - 28, "ACTIVE", { fontSize: 13, textAlign: "left" });
          text(x + 14, y + 120, W - 28, "INACTIVE", { fontSize: 13, textAlign: "left" });
          break;
        }
        case "uml-package": {
          box(x, y + 28, W, H - 28, { roundness: { type: 3 } });
          box(x + 10, y, 78, 38, { roundness: { type: 3 } });
          text(x + 15, y + 52, W - 30, "Package", { fontSize: 20 });
          break;
        }
        case "uml-actor": {
          ellipse(x + 88, y + 4, 44, 44);
          line(x + 110, y + 48, x + 110, y + 98);
          line(x + 75, y + 65, x + 145, y + 65);
          line(x + 110, y + 98, x + 88, y + 132);
          line(x + 110, y + 98, x + 132, y + 132);
          text(x + 50, y + 132, 120, "Actor", { fontSize: 16 });
          break;
        }
        case "uml-use-case": {
          ellipse(x, y + 20, W, 92);
          text(x + 16, y + 46, W - 32, "Use Case", { fontSize: 18 });
          break;
        }
        case "uml-component": {
          box(x, y, W, H);
          box(x + 12, y + 20, 28, 24, { strokeWidth: 1.5 });
          box(x + 12, y + 50, 28, 24, { strokeWidth: 1.5 });
          box(x + 12, y + 80, 28, 24, { strokeWidth: 1.5 });
          text(x + 48, y + 34, W - 60, "Component", { fontSize: 18, textAlign: "left" });
          break;
        }
        case "uml-node": {
          const top = y + 25;
          box(x + 10, top, W - 10, H - 35);
          line(x + W - 10, top, x + W, top + 18);
          line(x + W, top + 18, x + W, y + H - 10);
          text(x + 30, y + 55, W - 60, "Node", { fontSize: 20 });
          break;
        }
        case "uml-note": {
          box(x + 10, y + 8, W - 20, H - 16);
          text(x + 24, y + 40, W - 48, "Note", { fontSize: 20 });
          text(x + 24, y + 78, W - 48, "Add your note", { fontSize: 14, textAlign: "left" });
          break;
        }
        case "uml-association": {
          box(x, y + 52, 54, 46); box(x + W - 54, y + 52, 54, 46); line(x + 54, y + 75, x + W - 54, y + 75); break;
        }
        case "uml-generalization": {
          box(x, y + 84, 54, 46); box(x + W - 54, y, 54, 46); arrow(x + 54, y + 84, x + W - 54, y + 46); break;
        }
        case "uml-realization": {
          box(x, y + 84, 54, 46); box(x + W - 54, y, 54, 46); line(x + 54, y + 84, x + W - 54, y + 46, { strokeStyle: "dashed", endArrowhead: "triangle" }); break;
        }
        case "uml-aggregation": {
          box(x, y + 52, 54, 46); box(x + W - 54, y + 52, 54, 46); line(x + 54, y + 75, x + W - 90, y + 75); diamond(x + W - 90, y + 59, 32, 32, { backgroundColor: "#ffffff" }); break;
        }
        case "uml-composition": {
          box(x, y + 52, 54, 46); box(x + W - 54, y + 52, 54, 46); line(x + 54, y + 75, x + W - 90, y + 75); diamond(x + W - 90, y + 59, 32, 32, { backgroundColor: "#1e1e1e", strokeColor: "#1e1e1e" }); break;
        }
        default: box(x, y, W, H); text(x + 10, y + 55, W - 20, icon.name, { fontSize: 18 });
      }
    } else if (source === "mindmap") {
      const W = 230, H = 92;
      const accentStroke = "#5b55c7";
      switch (id) {
        case "mind-central-topic":
          box(x, y, W, H, { strokeColor: accentStroke, backgroundColor: "#f6f4ff", strokeWidth: 3 });
          text(x + 12, y + 22, W - 24, "Central Topic", { fontSize: 22 });
          break;
        case "mind-main-topic":
          box(x, y, W, H, { strokeColor: accentStroke, backgroundColor: "#ffffff", strokeWidth: 2 });
          text(x + 12, y + 22, W - 24, "Main Topic", { fontSize: 20 });
          break;
        case "mind-subtopic":
          box(x, y, 190, 76, { strokeColor: accentStroke, backgroundColor: "#ffffff" });
          text(x + 10, y + 18, 170, "Subtopic", { fontSize: 17 });
          break;
        case "mind-floating-topic":
          box(x, y, 210, 76, { strokeColor: "#1e1e1e", backgroundColor: "#ffffff", strokeStyle: "dashed" });
          text(x + 10, y + 18, 190, "Floating Topic", { fontSize: 17 });
          break;
        case "mind-summary":
          diamond(x, y + 8, 210, 76, { strokeColor: accentStroke, backgroundColor: "#f6f4ff", strokeWidth: 3 });
          text(x + 16, y + 28, 178, "Summary", { fontSize: 17 });
          break;
        case "mind-boundary":
          box(x, y, 230, 110, { strokeColor: accentStroke, backgroundColor: "transparent", strokeWidth: 2 });
          text(x + 15, y + 35, 200, "Boundary", { fontSize: 18, strokeColor: accentStroke });
          break;
        case "mind-relationship":
          box(x, y + 28, 54, 54, { strokeColor: accentStroke, backgroundColor: "#ffffff" }); box(x + 176, y + 28, 54, 54, { strokeColor: accentStroke, backgroundColor: "#ffffff" });
          line(x + 54, y + 55, x + 176, y + 55, { strokeColor: accentStroke, endArrowhead: "triangle" });
          break;
        case "mind-branch":
          ellipse(x, y + 38, 18, 18, { strokeColor: accentStroke, backgroundColor: accentStroke });
          arrow(x + 18, y + 47, x + 118, y + 18, { strokeColor: "#1e1e1e" }); arrow(x + 18, y + 47, x + 118, y + 76, { strokeColor: "#1e1e1e" });
          ellipse(x + 118, y + 6, 18, 18, { strokeColor: accentStroke, backgroundColor: "#ffffff" }); ellipse(x + 118, y + 66, 18, 18, { strokeColor: accentStroke, backgroundColor: "#ffffff" });
          break;
        case "mind-callout":
          box(x, y + 8, 230, 80, { strokeColor: accentStroke, backgroundColor: "#ffffff" });
          text(x + 14, y + 29, 202, "Callout", { fontSize: 18 });
          break;
        default: box(x, y, W, H); text(x + 12, y + 22, W - 24, icon.name, { fontSize: 18 });
      }
    }

    return convertToExcalidrawElements(elements);
  };

// The tabs and buttons that lie over the top of the canvas.
const TOP_BAR = 56;
const LINEAR = new Set(["arrow", "line", "freedraw"]);
const boxOf = (element) => ({ x: element.x, y: element.y, width: element.width, height: element.height });

/** The box around elements, at least as wide as an icon's place in a row. */
export function boundsOf(elements, minWidth = 0) {
  const x1 = Math.min(...elements.map((e) => e.x));
  const y1 = Math.min(...elements.map((e) => e.y));
  const x2 = Math.max(...elements.map((e) => e.x + e.width));
  const y2 = Math.max(...elements.map((e) => e.y + e.height));
  const extra = Math.max(0, minWidth - (x2 - x1));
  return { x: x1 - extra / 2, y: y1, width: x2 - x1 + extra, height: y2 - y1 };
}

/** What is visible of the canvas, in scene coordinates. */
function visibleScene(api) {
  const canvas = document.querySelector(".excalidraw")?.getBoundingClientRect();
  if (!canvas) return null;
  const visible = getVisibleCanvasRect({ left: canvas.left, right: canvas.right, top: canvas.top + TOP_BAR, bottom: canvas.bottom }, document.querySelector(".icon-lib")?.getBoundingClientRect() || null);
  const appState = api.getAppState();
  const from = viewportCoordsToSceneCoords({ clientX: visible.left, clientY: visible.top }, appState);
  const to = viewportCoordsToSceneCoords({ clientX: visible.right, clientY: visible.bottom }, appState);
  return { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y };
}

const obstaclesIn = (api) => api.getSceneElements()
  .filter((element) => !element.isDeleted && !LINEAR.has(element.type) && element.type !== "frame" && !element.containerId)
  .map(boxOf);

/** The middle of the next free spot in view, for parts that place themselves (System Design). */
export function freeSpotFor(api, size) {
  const view = visibleScene(api);
  if (!view) return null;
  const spot = nextFreeSpot({ size, view, obstacles: obstaclesIn(api) });
  return { x: spot.x + size.width / 2, y: spot.y + size.height / 2 };
}

const isCard = (icon) => icon.source === "uml" || icon.source === "mindmap" || isIntelligentNetworkingResourceIcon(icon);

/** Picture-and-name data: AWS and Kubernetes icons with editable properties, or any other icon. */
function partsFor(icon) {
  const resource = (isIntelligentAwsResourceIcon(icon) && awsResourceParts(icon)) || (isIntelligentKubernetesResourceIcon(icon) && kubernetesResourceParts(icon));
  if (resource) return resource;
  return {
    groupId: `icon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
    imageData: {
      diagramIcon: true, iconId: icon.id, iconName: icon.name, iconCategory: icon.category,
      // Canonical, additive metadata for the Universal Icon Styling Engine.
      ...buildIconMetadata(icon, "svg"),
    },
  };
}

export function createIconInserter({ apiRef, gridEnabled, gridSize, markRecentlyUsed, previousRef = { current: null } }) {
  /** Puts elements made at (0, 0) on the canvas as one undo step: around a point, or in the next free spot. */
  const place = (api, icon, made, point, options) => {
    const elements = restoreElements(made, null, { deleteInvisibleElements: true });
    if (!elements.length) return;
    const named = made.length > 1; // a picture alone needs no room for a long name
    const minWidth = isCard(icon) || !named ? 0 : ICON_SLOT_WIDTH;
    const box = boundsOf(elements, minWidth);
    const snap = (value) => (gridEnabled ? Math.round(value / gridSize) * gridSize : value);
    const appState = api.getAppState();
    const scroll = {};
    let dx; let dy; let rowX = null;
    if (point) {
      // An icon is held by its picture, a card by its middle.
      const hold = isCard(icon) ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : { x: ICON_SIZE / 2, y: ICON_SIZE / 2 };
      dx = snap(point.x - hold.x);
      dy = snap(point.y - hold.y);
    } else {
      const view = visibleScene(api);
      if (!view) return;
      const last = previousRef.current;
      const lastElements = last ? api.getSceneElements().filter((element) => last.ids.includes(element.id)) : [];
      const previous = lastElements.length ? { box: boundsOf(lastElements, last.minWidth), rowX: last.rowX } : null;
      const spot = nextFreeSpot({ size: { width: box.width, height: box.height }, view, obstacles: obstaclesIn(api), previous });
      dx = previous ? spot.x - box.x : snap(spot.x - box.x);
      dy = previous ? spot.y - box.y : snap(spot.y - box.y);
      rowX = previous ? spot.rowX : box.x + dx;
      // The rows have run out of the picture: bring the new one into view.
      const below = box.y + dy + box.height - (view.y + view.height);
      if (below > 0) scroll.scrollY = appState.scrollY - below - view.height / 3;
    }
    const placed = elements.map((element) => ({ ...element, x: element.x + dx, y: element.y + dy }));
    const ids = placed.map((element) => element.id);
    if (!point) previousRef.current = { ids, minWidth, rowX };
    const groupIds = new Set(placed.map((element) => element.groupIds?.at(-1)).filter(Boolean));
    api.updateScene({
      elements: [...api.getSceneElementsIncludingDeleted(), ...placed],
      appState: {
        ...scroll,
        selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])),
        selectedGroupIds: Object.fromEntries([...groupIds].map((id) => [id, true])),
      },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    markRecentlyUsed?.(icon);
    options.onInserted?.(icon);
  };

  /** Adds an icon around a point of the window, or (no point) in the next free spot. */
  return function addIconToCanvas(icon, clientX, clientY, options = {}) {
    const api = apiRef.current;
    if (!api) { logger.warn("Excalidraw API not ready; icon was not inserted.", { category: "canvas", operation: "icon-insert" }); return; }
    const point = Number.isFinite(clientX) && Number.isFinite(clientY) ? viewportCoordsToSceneCoords({ clientX, clientY }, api.getAppState()) : null;

    if (icon.source === "uml" || icon.source === "mindmap") {
      place(api, icon, createEditableLibraryElements(icon, 0, 0), point, options);
      return;
    }
    if (isIntelligentNetworkingResourceIcon(icon)) {
      place(api, icon, networkingResourceElements(icon), point, options);
      return;
    }

    // Same-origin (the Eraser files come through our proxy), so the drawing gets a self-contained SVG.
    packedIconSvg(icon.src)
      .then(async (packed) => {
        if (packed) return packed;
        const response = await fetch(icon.src, { cache: "force-cache" });
        if (!response.ok) throw new Error(`Icon request failed (${response.status})`);
        return response.text();
      })
      .then((svg) => {
        if (!/<svg[\s>]/i.test(svg)) throw new Error("Icon request did not return an SVG");
        const file = iconFile(icon, svg);
        api.addFiles([file]);
        putCachedFiles({ [file.id]: file }).catch(() => {});
        place(api, icon, iconWithName({ name: iconNamesShown() ? icon.name : null, fileId: file.id, ...partsFor(icon) }), point, options);
      })
      .catch((error) => {
        logger.error("Could not load library icon", error, { category: "canvas", operation: "icon-insert", iconSource: icon.source || "unknown", iconId: icon.id });
        options.onFailed?.(icon);
      });
  };
}

export function createStarterMindMap(apiRef) {
    const api = apiRef.current;
    if (!api) return;

    const appState = api.getAppState();
    const zoom = appState.zoom?.value || 1;
    const scrollX = appState.scrollX || 0;
    const scrollY = appState.scrollY || 0;
    const canvas = document.querySelector(".excalidraw");
    const rect = canvas?.getBoundingClientRect();
    const centerX = rect ? (rect.width / 2) / zoom - scrollX : -320;
    const centerY = rect ? (rect.height / 2) / zoom - scrollY : -120;

    const topicW = 180;
    const topicH = 64;
    const childW = 150;
    const childH = 54;
    const centralX = centerX - topicW / 2;
    const centralY = centerY - topicH / 2;
    const childXs = [centralX - 230, centralX + topicW + 50];
    const childYs = [centralY - 95, centralY + 5, centralY + 105];

    const nodes = [
      { x: centralX, y: centralY, width: topicW, height: topicH, text: "Central Topic", accent: true },
      { x: childXs[0], y: childYs[0], width: childW, height: childH, text: "Main Topic 1" },
      { x: childXs[0], y: childYs[1], width: childW, height: childH, text: "Main Topic 2" },
      { x: childXs[0], y: childYs[2], width: childW, height: childH, text: "Main Topic 3" },
      { x: childXs[1], y: childYs[0], width: childW, height: childH, text: "Main Topic 4" },
      { x: childXs[1], y: childYs[1], width: childW, height: childH, text: "Main Topic 5" },
      { x: childXs[1], y: childYs[2], width: childW, height: childH, text: "Main Topic 6" },
    ];

    const elements = [];
    const ids = [];

    nodes.forEach((node) => {
      const group = `mind-map-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const box = convertToExcalidrawElements([{
        type: "rectangle",
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height,
        strokeColor: node.accent ? "#5b55c7" : "#1e1e1e",
        backgroundColor: node.accent ? "#f6f4ff" : "#ffffff",
        fillStyle: "solid",
        strokeWidth: 2,
        roughness: 0,
        roundness: { type: 3 },
        groupIds: [group],
        customData: { mindMap: true, kind: node.accent ? "central" : "topic" },
      }, {
        type: "text",
        x: node.x + node.width / 2,
        y: node.y + node.height / 2,
        text: node.text,
        fontSize: node.accent ? 20 : 16,
        fontFamily: DEFAULT_FONT_FAMILY_ID,
        textAlign: "center",
        verticalAlign: "middle",
        strokeColor: "#1e1e1e",
        groupIds: [group],
        customData: { mindMap: true },
      }]);
      elements.push(...box);
      ids.push(...box.map((item) => item.id));
    });

    const centralRight = centralX + topicW;
    const centralMidY = centralY + topicH / 2;
    childYs.forEach((y) => {
      const childMidY = y + childH / 2;
      const leftStartX = childXs[0] + childW;
      const leftStartY = childMidY;
      const leftEndX = centralX;
      const leftEndY = centralMidY;
      const leftX = Math.min(leftStartX, leftEndX);
      const leftY = Math.min(leftStartY, leftEndY);
      const leftDX = leftEndX - leftStartX;
      const leftDY = leftEndY - leftStartY;
      elements.push(...convertToExcalidrawElements([{
        type: "arrow",
        x: leftX,
        y: leftY,
        width: Math.abs(leftDX),
        height: Math.abs(leftDY),
        points: [[leftStartX - leftX, leftStartY - leftY], [leftEndX - leftX, leftEndY - leftY]],
        strokeColor: "#5b55c7",
        strokeWidth: 2,
        roughness: 0,
        endArrowhead: "triangle",
        customData: { mindMap: true, kind: "branch" },
      }]));

      const rightStartX = centralRight;
      const rightStartY = centralMidY;
      const rightEndX = childXs[1];
      const rightEndY = childMidY;
      const rightX = Math.min(rightStartX, rightEndX);
      const rightY = Math.min(rightStartY, rightEndY);
      const rightDX = rightEndX - rightStartX;
      const rightDY = rightEndY - rightStartY;
      elements.push(...convertToExcalidrawElements([{
        type: "arrow",
        x: rightX,
        y: rightY,
        width: Math.abs(rightDX),
        height: Math.abs(rightDY),
        points: [[rightStartX - rightX, rightStartY - rightY], [rightEndX - rightX, rightEndY - rightY]],
        strokeColor: "#5b55c7",
        strokeWidth: 2,
        roughness: 0,
        endArrowhead: "triangle",
        customData: { mindMap: true, kind: "branch" },
      }]));
    });

    api.updateScene({
      elements: [...api.getSceneElements(), ...elements],
      appState: { ...api.getAppState(), selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])) },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
  };
