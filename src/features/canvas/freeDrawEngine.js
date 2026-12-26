import { applyDarkModeFilter } from "@excalidraw/common";
import { getFreedrawOutlinePoints, newFreeDrawElement, syncMovedIndices } from "@excalidraw/element";
import { getFreeDrawElementWidth } from "./freeDrawStrokeWidth.js";
import { createSteadySmoother, steadySamples } from "./mousePen.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Shared smoothing profile. The live preview (pointermove) and the committed
// element (pointerup) both read these values, so releasing the mouse never
// changes the shape of the stroke.
//  - streamline: Excalidraw/perfect-freehand centerline lag. Higher = smoother.
//  - smoothing: input-point relaxation applied before the outline is built.
//    Excalidraw hardcodes perfect-freehand's own `smoothing` (0.5) and only
//    exposes `streamline` on elements, so this extra pass is what lifts the
//    effective smoothing into the 0.7-0.85 range for rough mouse input.
// Stylus/touch keep a lighter profile because their input is already clean.
export const FREE_DRAW_SMOOTHING_PROFILE = Object.freeze({
  mouse: Object.freeze({ streamline: 0.72, smoothing: 0.78 }),
  precise: Object.freeze({ streamline: 0.45, smoothing: 0.4 }),
});

export const getFreeDrawSmoothingProfile = (pointerType) =>
  pointerType === "mouse" || !pointerType
    ? FREE_DRAW_SMOOTHING_PROFILE.mouse
    : FREE_DRAW_SMOOTHING_PROFILE.precise;

const getAdjustedFreeDrawStreamline = (pointerType) => getFreeDrawSmoothingProfile(pointerType).streamline;

// Relax every interior point toward the midpoint of its neighbours. Endpoints
// stay fixed so the stroke still starts and ends exactly under the cursor
// (no input lag at the tip). The operation is affine-invariant, so running it
// on screen-space preview points and scene-space committed points yields the
// same shape.
export function smoothFreeDrawPoints(points, smoothing = 0.78, passes = 2) {
  if (!Array.isArray(points) || points.length < 3) return points;
  const strength = clamp(smoothing, 0, 1) * 0.5;
  let current = points;
  for (let pass = 0; pass < passes; pass += 1) {
    const next = current.map((point) => ({ ...point }));
    for (let i = 1; i < current.length - 1; i += 1) {
      const prev = current[i - 1];
      const point = current[i];
      const following = current[i + 1];
      next[i].x = point.x + ((prev.x + following.x) / 2 - point.x) * strength * 2;
      next[i].y = point.y + ((prev.y + following.y) / 2 - point.y) * strength * 2;
    }
    current = next;
  }
  return current;
}

// Excalidraw stores strokeColor untouched (e.g. #1e1e1e) and draws elements
// through a dark-mode colour filter. The preview overlay is a separate canvas,
// so it must apply that same mapping or default dark strokes are invisible
// while dragging.
export function resolveFreeDrawPreviewColor(color, theme) {
  const base = color || "#1e1e1e";
  if (theme !== "dark" || base === "transparent") return base;
  try {
    return applyDarkModeFilter(base);
  } catch {
    return base;
  }
}

export function getPointerEventSamples(event) {
  let coalesced = [];
  try {
    coalesced = event.getCoalescedEvents?.() || [];
  } catch {
    coalesced = [];
  }

  const events = coalesced.length ? [...coalesced] : [event];
  const last = events[events.length - 1];
  if (
    last !== event &&
    (!last ||
      last.clientX !== event.clientX ||
      last.clientY !== event.clientY ||
      last.pressure !== event.pressure ||
      last.timeStamp !== event.timeStamp)
  ) {
    events.push(event);
  }

  return events
    .filter((sample) => Number.isFinite(sample.clientX) && Number.isFinite(sample.clientY))
    .map((sample) => ({
      clientX: sample.clientX,
      clientY: sample.clientY,
      pressure: Number.isFinite(sample.pressure) ? sample.pressure : 0.5,
      timeStamp: Number.isFinite(sample.timeStamp) ? sample.timeStamp : 0,
      pointerType: sample.pointerType || event.pointerType || "mouse",
    }));
}

export function scenePointFromPointerSample(sample, appState) {
  const zoom = Math.max(0.0001, appState?.zoom?.value || 1);
  return {
    x: (sample.clientX - (appState?.offsetLeft || 0)) / zoom - (appState?.scrollX || 0),
    y: (sample.clientY - (appState?.offsetTop || 0)) / zoom - (appState?.scrollY || 0),
    pressure: sample.pressure,
  };
}

/**
 * Incremental version of smoothFreeDrawPoints for a growing stroke. Appending a point can only change the last
 * `passes` + 1 smoothed points (each pass reads one neighbour on each side, endpoints stay fixed), so earlier
 * points are never recomputed. `points` is always identical, value for value, to
 * smoothFreeDrawPoints(allRawPoints, smoothing, passes): same arithmetic, same order.
 */
export function createIncrementalSmoother(smoothing = 0.78, passes = 2) {
  const strength = clamp(smoothing, 0, 1) * 0.5;
  // layers[0] = raw points; layers[k] = result of pass k. Each entry is a fresh { x, y, pressure } object.
  const layers = Array.from({ length: passes + 1 }, () => []);
  return {
    get points() { return layers[passes]; },
    get length() { return layers[0].length; },
    push(point) {
      const raw = layers[0];
      raw.push({ ...point });
      const n = raw.length - 1;
      for (let k = 1; k <= passes; k += 1) {
        const current = layers[k - 1];
        const next = layers[k];
        // The new last point is an endpoint (copied); the previous endpoints become interior and are recomputed.
        next[n] = { ...current[n] };
        if (n === 0) continue;
        for (let i = Math.max(1, n - k); i <= n - 1; i += 1) {
          const prev = current[i - 1];
          const point = current[i];
          const following = current[i + 1];
          const out = { ...point };
          out.x = point.x + ((prev.x + following.x) / 2 - point.x) * strength * 2;
          out.y = point.y + ((prev.y + following.y) / 2 - point.y) * strength * 2;
          next[i] = out;
        }
      }
    },
  };
}

function previewPointFromSample(sample, wrapperRect) {
  return { x: sample.clientX - wrapperRect.left, y: sample.clientY - wrapperRect.top, pressure: sample.pressure };
}

/**
 * Adds one pointer sample to the live preview of a stroke. Cheap: no outline, no painting. Returns true when the
 * stroke changed (duplicates are skipped). Call renderFreeDrawPreview once per animation frame to paint it.
 */
export function appendFreeDrawPreviewSample(session, sample, wrapperRect) {
  const point = previewPointFromSample(sample, wrapperRect);
  const previous = session.previewPoints[session.previewPoints.length - 1];
  if (
    previous &&
    previous.x === point.x &&
    previous.y === point.y &&
    previous.pressure === point.pressure
  ) {
    return false;
  }
  session.previewPoints.push(point);
  if (!session.previewSmoother) {
    const { smoothing } = getFreeDrawSmoothingProfile(session.pointerType);
    if (session.steady) session.previewSmoother = createSteadySmoother(session.steadiness);
    else session.previewSmoother = createIncrementalSmoother(smoothing);
    for (const existing of session.previewPoints) session.previewSmoother.push(existing);
  } else {
    session.previewSmoother.push(point);
  }
  return true;
}

/**
 * Paints the whole live stroke once. The outline still comes from Excalidraw's own freedraw generator (it is what
 * makes the preview match the committed element), but it now runs once per frame instead of once per pointer
 * sample, and only the area the previous frame painted is cleared instead of the whole viewport.
 */
export function renderFreeDrawPreview(context, session, appState) {
  // Use Excalidraw's own freedraw outline generator for the live preview.
  // A canvas lineWidth approximation cannot match perfect-freehand's
  // pressure, streamline, easing, and end-cap geometry.
  const variability = appState?.currentItemStrokeVariability || "variable";
  const streamline = getAdjustedFreeDrawStreamline(session.steady ? "pen" : session.pointerType);
  const strokeWidth = getFreeDrawElementWidth(appState);
  const smoothedPoints = session.previewSmoother?.points || [];
  const points = new Array(smoothedPoints.length);
  const pressures = session.simulatePressure ? [] : new Array(smoothedPoints.length);
  for (let i = 0; i < smoothedPoints.length; i += 1) {
    const point = smoothedPoints[i];
    points[i] = [point.x, point.y];
    if (!session.simulatePressure) pressures[i] = point.pressure;
  }
  const previewElement = {
    type: "freedraw",
    strokeWidth: strokeWidth * Math.max(0.0001, appState?.zoom?.value || 1),
    simulatePressure: session.simulatePressure,
    points,
    pressures,
    strokeOptions: { variability, streamline },
  };
  const outline = smoothedPoints.length ? getFreedrawOutlinePoints(previewElement) : [];
  clearFreeDrawPreview(context, session);
  if (!outline?.length) return;

  let minX = outline[0][0];
  let minY = outline[0][1];
  let maxX = minX;
  let maxY = minY;
  context.save();
  context.globalAlpha = clamp((appState?.currentItemOpacity ?? 100) / 100, 0, 1);
  context.fillStyle = resolveFreeDrawPreviewColor(appState?.currentItemStrokeColor, appState?.theme);
  context.beginPath();
  context.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length; i += 1) {
    const x = outline[i][0];
    const y = outline[i][1];
    if (x < minX) minX = x; else if (x > maxX) maxX = x;
    if (y < minY) minY = y; else if (y > maxY) maxY = y;
    context.lineTo(x, y);
  }
  context.closePath();
  context.fill();
  context.restore();
  session.previewBounds = { minX, minY, maxX, maxY };
}

/** Clears what the last render painted (with an antialiasing margin), or the whole canvas when that is unknown. */
export function clearFreeDrawPreview(context, session) {
  const bounds = session?.previewBounds;
  if (!bounds) {
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  } else {
    const pad = 4;
    context.clearRect(bounds.minX - pad, bounds.minY - pad, bounds.maxX - bounds.minX + pad * 2, bounds.maxY - bounds.minY + pad * 2);
  }
  if (session) session.previewBounds = null;
}

const oneDecimal = (value) => Math.round(value * 10) / 10;

/** The stroke so far, for the others in a shared room. The finished stroke takes over its id with a higher version. */
export function createLiveStroke(session, sceneElements = []) {
  const element = createFreeDrawElementFromSamples(session.samples, session.appState, session);
  if (!element) return null;
  if (!session.live) {
    // Its place on top, given once: everyone would otherwise make up a different one, and with it a different version.
    syncMovedIndices([...sceneElements, element], new Map([[element.id, element]]));
    session.live = { id: element.id, index: element.index, version: 0 };
  }
  session.live.version += 1;
  return { ...element, ...session.live, points: element.points.map(([x, y]) => [oneDecimal(x), oneDecimal(y)]) };
}

export function finishLiveStroke(element, session) {
  return element && session.live ? { ...element, ...session.live, version: session.live.version + 1 } : element;
}

/** Append + paint in one call (kept for callers that render per sample). */
export function drawFreeDrawPreviewSample(context, session, sample, appState, wrapperRect) {
  if (!appendFreeDrawPreviewSample(session, sample, wrapperRect)) return;
  renderFreeDrawPreview(context, session, appState);
}

export function createFreeDrawElementFromSamples(rawSamples, appState, { steady = false, steadiness } = {}) {
  if (!rawSamples?.length || !appState) return null;
  const samples = steady ? steadySamples(rawSamples, steadiness) : rawSamples;

  const scenePoints = [];
  for (const sample of samples) {
    const point = scenePointFromPointerSample(sample, appState);
    const previous = scenePoints[scenePoints.length - 1];
    if (
      previous &&
      previous.x === point.x &&
      previous.y === point.y &&
      previous.pressure === point.pressure
    ) {
      continue;
    }
    scenePoints.push(point);
  }

  if (!scenePoints.length) return null;
  if (scenePoints.length === 1) {
    scenePoints.push({
      x: scenePoints[0].x + 0.0001,
      y: scenePoints[0].y + 0.0001,
      pressure: scenePoints[0].pressure,
    });
  } else if (scenePoints.every((point) =>
    point.x === scenePoints[0].x && point.y === scenePoints[0].y
  )) {
    // Match Excalidraw's tiny non-zero endpoint for a stationary tap.
    const last = scenePoints[scenePoints.length - 1];
    last.x += 0.0001;
    last.y += 0.0001;
  }

  const firstSample = rawSamples[0];
  const simulatePressure = firstSample.pressure === 0.5;
  // A steadied stroke (Mouse Pen) is as clean as a stylus one, so its outline follows it as closely.
  const pointerType = steady ? "pen" : firstSample.pointerType || "mouse";
  // Same smoothing as the live preview, so pointerup does not visibly snap.
  const smoothScenePoints = steady ? scenePoints : smoothFreeDrawPoints(scenePoints, getFreeDrawSmoothingProfile(pointerType).smoothing);

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of smoothScenePoints) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  return newFreeDrawElement({
    type: "freedraw",
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
    strokeColor: appState.currentItemStrokeColor,
    backgroundColor: appState.currentItemBackgroundColor,
    fillStyle: appState.currentItemFillStyle,
    strokeWidth: getFreeDrawElementWidth(appState),
    strokeStyle: appState.currentItemStrokeStyle,
    roughness: appState.currentItemRoughness,
    opacity: appState.currentItemOpacity,
    roundness: null,
    simulatePressure,
    strokeOptions: {
      variability: appState.currentItemStrokeVariability || "variable",
      streamline: getAdjustedFreeDrawStreamline(pointerType),
    },
    locked: false,
    frameId: appState.frameToHighlight?.id || null,
    points: smoothScenePoints.map((point) => [point.x - minX, point.y - minY]),
    pressures: simulatePressure ? [] : smoothScenePoints.map((point) => point.pressure),
  });
}
