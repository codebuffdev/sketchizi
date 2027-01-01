// Smart Connect: ONE geometry pipeline shared by `line` and `arrow` connectors.
//
//   resolveSmartBinding()       pointer / endpoint  -> binding target + anchor on the border
//   anchorFromBinding()         stored binding      -> anchor on the (moved / resized) border
//   recomputeBoundConnector()   connector + scene   -> new endpoint positions
//   reconcileConnectors()       whole scene         -> patches (move, resize, undo/redo, duplicate)
//
// Pure data in / data out (no DOM, no Excalidraw imports) so it runs under `node --test`.
// All tolerances are expressed in SCREEN pixels and divided by zoom, so snapping feels
// identical at 50 %, 100 % and 200 %. Anchors are always projected onto the exact outer
// border (gap 0): arrowheads and line ends touch the shape, they never float.
import { NOTE_DATA_KEY, outlineOf } from "./note/noteModel.js";
import { TABLE_DATA_KEY } from "./table/tableModel.js";
import { MARKDOWN_BOX_DATA_KEY } from "./markdownBox/markdownBoxModel.js";
import { rigidShapeKind } from "./presetShapes.js";
import { absolutePointsToPatch, getAbsolutePoints } from "./arrowRouting.js";

export const SNAP_RADIUS_PX = 22;   // stickiness of the shape currently being targeted
export const BORDER_REACH_PX = 14;  // outside (or just inside) the border still binds
export const PORT_MAGNET_PX = 16;   // pull onto the 4 cardinal edge midpoints
export const BINDING_DATA_KEY = "connectorBinding"; // customData mirror (lines lose top-level bindings on restore; arrows use it for outline shapes)
export const SIDES = ["top", "right", "bottom", "left"];
export const CONNECTOR_TYPES = new Set(["arrow", "line"]);

const FRAME_TYPES = new Set(["frame", "magicframe"]);
const CODE_BLOCK_KEY = "codeBlock";
const EPS = 1e-9;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Ids of connectors currently being drawn / dragged by an editor; reconcile leaves them alone. */
export const connectorActivity = { dragId: null };

/* ---------- icons ---------- */

const ICON_PAD = 6;        // an icon has no border of its own: arrows stop just short of the picture
const NAME_REACH = 24;     // px under the picture in which its name is looked for
const NAME_EDGE = 10;      // px at the foot of the name that count as the lower border

/** An icon from the library, or a small picture brought in as one. Not the pictures inside a Kubernetes card. */
export const isIcon = (element) => {
  const data = element?.type === "image" ? element.customData : null;
  if (!data || data.kubernetesManifestResource || data.kubernetesPracticeResource) return false;
  return Boolean(data.diagramIcon || data.iconId || (data.iconMetadata && isIconSized(element)));
};
const ICON_MOST = 160;     // px: a picture brought in from a file is an icon up to this size, when it is also about as wide as high
const isIconSized = ({ width, height }) => {
  const [short, long] = [Math.abs(width), Math.abs(height)].sort((a, b) => a - b);
  return long <= ICON_MOST && long <= short * 2;
};

/**
 * A photo or a screenshot. What one points at is somewhere in it, so an arrow is attached to that very spot and not to
 * the border. Pictures that are a part of something else (a diagram card, a table, a text box) carry its data.
 */
const PICTURE_DATA = new Set(["iconMetadata", "iconStyle"]);
export const isPicture = (element) => element?.type === "image" && !isIcon(element) && Object.keys(element.customData || {}).every((key) => PICTURE_DATA.has(key));
/** The name under an icon belongs to it: arrows go to the icon, not to the words. */
export const isIconName = (element) => element?.type === "text" && element.customData?.iconLabel === true;

const nameRoom = new Map(); // icon id -> height its name takes below the picture

/**
 * Notes how far down each icon reaches with its name, so that an arrow from below stops under the words instead of
 * running through them. Returns the ids of the icons for which that changed.
 */
export function measureIconNames(elements) {
  const names = new Map();
  for (const el of elements || []) if (isIconName(el) && !el.isDeleted) for (const id of el.groupIds || []) names.set(id, [...(names.get(id) || []), el]);
  const changed = [];
  for (const el of elements || []) {
    if (!isIcon(el)) continue;
    const foot = el.y + el.height;
    const name = el.angle ? null : (el.groupIds || []).flatMap((id) => names.get(id) || []).find((text) => !text.angle
      && text.y >= foot - 2 && text.y <= foot + NAME_REACH && text.x < el.x + el.width && text.x + text.width > el.x);
    const room = name ? Math.round(name.y + name.height - foot) : 0;
    if (room === (nameRoom.get(el.id) || 0)) continue;
    if (room) nameRoom.set(el.id, room); else nameRoom.delete(el.id);
    changed.push(el.id);
  }
  return changed;
}

/* ---------- triangles and hexagons ---------- */

const OUTLINE_KINDS = new Set(["triangle", "hexagon"]);
/**
 * A finished triangle or hexagon. To Excalidraw it is a closed line, which nothing can be bound to: an arrow keeps its
 * binding to one in customData only (BINDING_DATA_KEY), the way lines keep all of theirs.
 */
export const isOutlineShape = (element) => element?.type === "line" && Array.isArray(element.points) && OUTLINE_KINDS.has(rigidShapeKind(element));

/** The box of a line lies around its points; its x and y are those of the first one. */
function boxOfPoints({ x, y, points }) {
  const xs = points.map((point) => point[0]); const ys = points.map((point) => point[1]);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { x: x + left, y: y + top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/** Corners of a triangle or hexagon around its middle, unrotated; null for any other shape. */
export function outlineCorners(element) {
  if (!isOutlineShape(element)) return null;
  const box = boxOfPoints(element);
  return element.points.slice(0, -1).map(([x, y]) => ({ x: element.x + x - box.x - box.width / 2, y: element.y + y - box.y - box.height / 2 }));
}

/**
 * The words on a triangle or hexagon: free text, as a line cannot hold any. An arrow dropped on them means the shape.
 * Only where nothing but text lies in the shape; otherwise it is an area with things in it. Text id -> shape id.
 */
export function outlineLabels(elements) {
  const labels = new Map();
  for (const shape of elements || []) {
    if (!isOutlineShape(shape) || shape.isDeleted) continue;
    const inside = (elements || []).filter((el) => liesIn(el, shape));
    if (inside.every((el) => el.type === "text")) inside.forEach((el) => labels.set(el.id, shape.id));
  }
  return labels;
}
export const outlineLabelIds = (elements) => new Set(outlineLabels(elements).keys());

/* ---------- normalised shape frame ---------- */

/** minX/minY/maxX/maxY with width,height > 0 regardless of draw direction; null when degenerate. */
export function normalizeBounds(element) {
  if (!element) return null;
  const box = isOutlineShape(element) ? boxOfPoints(element) : outlineOf(element);
  const x = Number(box.x) || 0;
  const y = Number(box.y) || 0;
  const w = Number(box.width) || 0;
  const h = Number(box.height) || 0;
  const pad = isIcon(element) ? ICON_PAD : 0;
  const minX = Math.min(x, x + w) - pad;
  const maxX = Math.max(x, x + w) + pad;
  const minY = Math.min(y, y + h) - pad;
  const maxY = Math.max(y, y + h) + pad;
  const width = maxX - minX;
  const height = maxY - minY;
  if (!(width >= 1) || !(height >= 1)) return null;
  return { minX, minY, maxX, maxY, width, height, cx: minX + width / 2, cy: minY + height / 2 };
}

export function isFrameType(element) {
  return FRAME_TYPES.has(element?.type);
}

export function isConnectableShape(element) {
  if (!element || element.isDeleted) return false;
  const t = element.type;
  // Free text is a first-class target (its real width / height / angle are the geometry). Text that lives
  // inside a container (`containerId`) is part of that container and binds through it, like Excalidraw does.
  const ok = t === "rectangle" || t === "stickynote" || t === "diamond" || t === "ellipse" || FRAME_TYPES.has(t)
    || (t === "text" && !element.containerId) || isOutlineShape(element)
    || (t === "image" && Boolean(element.customData?.[CODE_BLOCK_KEY] || element.customData?.[NOTE_DATA_KEY] || element.customData?.[TABLE_DATA_KEY] || element.customData?.[MARKDOWN_BOX_DATA_KEY]
      || isIcon(element) || isPicture(element)));
  return ok && Boolean(normalizeBounds(element));
}

/** Excalidraw corner radius: proportional 25 %, adaptive 25 % capped at 32. */
function cornerRadius(element, bounds) {
  if (FRAME_TYPES.has(element.type)) return Math.min(8, bounds.width / 2, bounds.height / 2);
  if (element.type === "stickynote" && element.roundness) return Math.min(16, Math.min(bounds.width, bounds.height) * 0.04);
  if (element.type !== "rectangle" || !element.roundness) return 0;
  const m = Math.min(bounds.width, bounds.height);
  const type = element.roundness.type;
  if (type === 1) return m * 0.25;
  if (type === 3) return m <= 128 ? m * 0.25 : 32;
  return 0;
}

export function getShapeCornerRadius(element) {
  const b = normalizeBounds(element);
  return b ? cornerRadius(element, b) : 0;
}

function frameOf(element) {
  const b = normalizeBounds(element);
  const corners = outlineCorners(element);
  return {
    ...b,
    corners,
    a: b.width / 2,
    b: b.height / 2,
    angle: Number(element.angle) || 0,
    kind: corners ? "corners" : element.type === "ellipse" ? "ellipse" : element.type === "diamond" ? "diamond" : "rect",
    r: cornerRadius(element, b),
    icon: isIcon(element),
    picture: isPicture(element),
    room: nameRoom.get(element.id) || 0,
  };
}

const toLocal = (f, p) => {
  const dx = p.x - f.cx; const dy = p.y - f.cy;
  const c = Math.cos(-f.angle); const s = Math.sin(-f.angle);
  const p2 = { x: dx * c - dy * s, y: dx * s + dy * c };
  // The name of an icon: its last few pixels are the lower border, the rest of it is inside.
  if (f.room && p2.y > f.b) p2.y = p2.y > f.b + f.room - NAME_EDGE ? p2.y - f.room : Math.abs(p2.x) <= f.a ? f.b / 2 : p2.y;
  return p2;
};
const toWorld = (f, local) => {
  // The lower border of an icon lies under its name.
  const p = f.room && local.y >= f.b - 1e-6 && Math.abs(local.x) < f.a - 1e-6 ? { x: local.x, y: local.y + f.room } : local;
  const c = Math.cos(f.angle); const s = Math.sin(f.angle);
  return { x: f.cx + p.x * c - p.y * s, y: f.cy + p.x * s + p.y * c };
};

/* ---------- perimeter projection (local, centre-origin space) ---------- */

function projectRoundedRect(u, v, a, b, r) {
  const sx = u < 0 ? -1 : 1; const sy = v < 0 ? -1 : 1;
  const qx = Math.abs(u); const qy = Math.abs(v);
  const ix = a - r; const iy = b - r;
  let px; let py;
  if (qx > ix && qy > iy) {
    let dx = qx - ix; let dy = qy - iy;
    const len = Math.hypot(dx, dy);
    if (len < EPS) { dx = 1; dy = 1; } else { dx /= len; dy /= len; }
    const n = Math.hypot(dx, dy) || 1;
    px = ix + (r * dx) / n; py = iy + (r * dy) / n;
    if (r === 0) { px = a; py = b; }
  } else if (qx <= ix && qy > iy) { px = qx; py = b; }
  else if (qy <= iy && qx > ix) { px = a; py = qy; }
  else if (a - qx < b - qy) { px = a; py = qy; } else { px = qx; py = b; }
  const inside = (qx <= ix || qy <= iy) ? (qx <= a && qy <= b) : Math.hypot(qx - ix, qy - iy) <= r;
  const dist = Math.hypot(qx - px, qy - py);
  return { x: sx * px, y: sy * py, signed: inside ? -dist : dist };
}

function projectEllipse(u, v, a, b) {
  const sx = u < 0 ? -1 : 1; const sy = v < 0 ? -1 : 1;
  const px = Math.abs(u); const py = Math.abs(v);
  let tx = Math.SQRT1_2; let ty = Math.SQRT1_2;
  for (let i = 0; i < 10; i += 1) {
    const x = a * tx; const y = b * ty;
    const ex = ((a * a - b * b) * tx ** 3) / a;
    const ey = ((b * b - a * a) * ty ** 3) / b;
    const rx = x - ex; const ry = y - ey;
    const qx = px - ex; const qy = py - ey;
    const r = Math.hypot(rx, ry); const q = Math.hypot(qx, qy);
    if (q < EPS) break;
    tx = clamp((qx * r / q + ex) / a, 0, 1);
    ty = clamp((qy * r / q + ey) / b, 0, 1);
    const t = Math.hypot(tx, ty);
    if (t < EPS) break;
    tx /= t; ty /= t;
  }
  const x = sx * a * tx; const y = sy * b * ty;
  const inside = (u / a) ** 2 + (v / b) ** 2 <= 1;
  const dist = Math.hypot(u - x, v - y);
  return { x, y, signed: inside ? -dist : dist };
}

function projectCorners(u, v, verts) {
  let best = null; let inside = false;
  for (let i = 0; i < verts.length; i += 1) {
    const p = verts[i]; const q = verts[(i + 1) % verts.length];
    if ((p.y > v) !== (q.y > v) && u < p.x + ((v - p.y) / (q.y - p.y)) * (q.x - p.x)) inside = !inside;
    const ex = q.x - p.x; const ey = q.y - p.y;
    const t = clamp(((u - p.x) * ex + (v - p.y) * ey) / (ex * ex + ey * ey), 0, 1);
    const x = p.x + ex * t; const y = p.y + ey * t;
    const d = Math.hypot(u - x, v - y);
    if (!best || d < best.d) best = { x, y, d };
  }
  return { x: best.x, y: best.y, signed: inside ? -best.d : best.d };
}

const diamondCorners = (a, b) => [{ x: 0, y: -b }, { x: a, y: 0 }, { x: 0, y: b }, { x: -a, y: 0 }];

/** How far the outline reaches towards `side`, `shift` away from the middle. */
function reachOfCorners(verts, side, shift) {
  const [along, out] = side === "left" || side === "right" ? ["y", "x"] : ["x", "y"];
  const sign = side === "left" || side === "top" ? -1 : 1;
  let reach = 0;
  verts.forEach((p, i) => {
    const q = verts[(i + 1) % verts.length];
    if (shift < Math.min(p[along], q[along]) - 1e-6 || shift > Math.max(p[along], q[along]) + 1e-6) return;
    const span = q[along] - p[along];
    const at = Math.abs(span) < 1e-6 ? [p[out], q[out]] : [p[out] + ((shift - p[along]) / span) * (q[out] - p[out])];
    reach = Math.max(reach, ...at.map((value) => value * sign));
  });
  return reach;
}

function projectToPerimeter(f, local) {
  if (f.kind === "ellipse") return projectEllipse(local.x, local.y, f.a, f.b);
  if (f.kind === "diamond") return projectCorners(local.x, local.y, diamondCorners(f.a, f.b));
  if (f.corners) return projectCorners(local.x, local.y, f.corners);
  return projectRoundedRect(local.x, local.y, f.a, f.b, f.r);
}

/** An offset inside a picture, off its border: the arrow ends right there. */
const isSpot = (f, offset) => Boolean(f.picture) && offset.x > 0 && offset.x < 1 && offset.y > 0 && offset.y < 1;
/** Where an end at `local` stands: on the border, or in a picture exactly there. */
const placeOn = (f, local) => {
  const onBorder = projectToPerimeter(f, local);
  return f.picture && onBorder.signed < 0 ? { x: local.x, y: local.y, signed: onBorder.signed } : onBorder;
};

/** Nearest point on the shape's outer border for a WORLD point. Returns { x, y, signed } (signed < 0 inside). */
export function projectOntoBorder(element, point) {
  const f = frameOf(element);
  const proj = placeOn(f, toLocal(f, point));
  return { ...toWorld(f, proj), signed: proj.signed };
}

/** The middles of the four sides (local). On a slanted side: the place straight beside the middle of the shape. */
const portsOf = (f) => [["top", 0, -1], ["right", 1, 0], ["bottom", 0, 1], ["left", -1, 0]].map(([side, x, y]) => (
  f.corners ? [side, x * reachOfCorners(f.corners, side, 0), y * reachOfCorners(f.corners, side, 0)] : [side, x * f.a, y * f.b]));

/** World positions of the 4 cardinal edge midpoints, [{ side, shapeId, x, y }]. */
export function getConnectionPorts(element) {
  if (!isConnectableShape(element)) return [];
  const f = frameOf(element);
  return portsOf(f)
    .map(([side, x, y]) => ({ side, shapeId: element.id, ...toWorld(f, { x, y }) }));
}

/* ---------- smart binding resolution ---------- */

const fillsArea = (el) => isFrameType(el) ? false : el.type === "text" || isIcon(el) || (Boolean(el.backgroundColor) && el.backgroundColor !== "transparent");

/**
 * Resolve where an endpoint at world `point` should bind.
 * - within 14/zoom of a border (either side) -> binds; inside a FILLED shape binds too
 *   (an unfilled container only binds at its border, like Excalidraw hit-testing, so arrows
 *   can still be drawn across the empty inside of a boundary box; frames are border-only).
 * - within 16/zoom of a cardinal midpoint -> snaps exactly onto that port, else projects onto
 *   the nearest perimeter point. `stickyId` keeps the current target within 22/zoom.
 * - `bypass` (Alt / Cmd held) disables all magnetism.
 */
export function resolveSmartBinding(point, elements, { zoom = 1, bypass = false, excludeIds = [], stickyId = null } = {}) {
  if (bypass || !point) return null;
  const z = Math.max(Number(zoom) || 1, 0.01);
  const reach = BORDER_REACH_PX / z;
  const stickyReach = SNAP_RADIUS_PX / z;
  const magnet = PORT_MAGNET_PX / z;
  const excluded = new Set(excludeIds);
  let edge = null; let contain = null; let sticky = null; let picture = null;
  for (const el of elements || []) {
    if (!el || excluded.has(el.id) || !isConnectableShape(el)) continue;
    const f = frameOf(el);
    const proj = projectToPerimeter(f, toLocal(f, point));
    const absD = Math.abs(proj.signed);
    const area = f.width * f.height;
    const cand = { el, f, proj, absD, area };
    if (f.picture && proj.signed < 0) {
      if (!picture || area <= picture.area) picture = cand;
      continue;
    }
    if (absD <= reach) {
      if (!edge || absD < edge.absD - 1e-9 || (Math.abs(absD - edge.absD) <= 1e-9 && area < edge.area)) edge = cand;
    } else if (proj.signed < 0 && fillsArea(el)) {
      if (!contain || area < contain.area) contain = cand;
    }
    if (el.id === stickyId && absD <= stickyReach) sticky = cand;
  }
  let pick = edge ?? sticky ?? contain;
  // A picture lying on a filled box is what one points at, unless it is a part of that box.
  if (picture && (!pick || (pick === contain && picture.area < contain.area && !sharesGroup(picture.el, contain.el)))) return spotIn(picture.el, picture.f, toLocal(picture.f, point), picture.proj);
  if (!pick) return null;

  return snapAt(pick.el, pick.f, pick.proj, pick.proj.signed, magnet);
}

const sharesGroup = (a, b) => (a.groupIds || []).some((id) => (b.groupIds || []).includes(id));

/** Snap record for a spot inside a picture: exactly there, at no side. */
function spotIn(el, f, local, { signed }) {
  const at = toWorld(f, local);
  return { shapeId: el.id, shape: el, side: null, spot: true, portSnapped: false, normalizedOffset: offsetOf(f, local), point: at, x: at.x, y: at.y, distance: signed };
}

/** Snap record for a point on the border of `el` (local coordinates), pulled onto a port when one is close. */
function snapAt(el, f, onBorder, signed, magnet) {
  let local = { x: onBorder.x, y: onBorder.y };
  const ports = portsOf(f);
  let nearest = null;
  for (const [side, x, y] of ports) {
    const d = Math.hypot(local.x - x, local.y - y);
    if (!nearest || d < nearest.d) nearest = { side, x, y, d };
  }
  // On a short side (a line of text is ~25px high) the corners must stay outside the pull of the middle.
  const halfSide = nearest.side === "left" || nearest.side === "right" ? f.b : f.a;
  // An icon is small and has no border to aim at: always the middle of a side.
  const portSnapped = f.icon || nearest.d <= Math.min(magnet, halfSide * 0.65);
  if (portSnapped) local = { x: nearest.x, y: nearest.y };
  const normalizedOffset = { x: clamp((local.x + f.a) / (2 * f.a), 0, 1), y: clamp((local.y + f.b) / (2 * f.b), 0, 1) };
  const world = toWorld(f, local);
  return {
    shapeId: el.id, shape: el, side: nearest.side, portSnapped, normalizedOffset,
    point: world, x: world.x, y: world.y, distance: signed,
  };
}

/* ---------- what a whole connector means to attach to ---------- */

export const AIM_PX = 32;          // an arrow that stops this short of a shape it points at was meant to reach it
const EXIT_DEPTH_PX = 4;          // an end deeper inside than this leaves the shape along the drawn direction
const MAX_NATIVE_EXIT_PX = 140;   // an end inside an unfilled shape is only moved to the border over this distance (from shape to shape: any)
const MIN_APPROACH = 0.2;         // cosine: an outside end must point away from the border it attaches to (~12 degrees)
const OPPOSITE = { left: "right", right: "left", top: "bottom", bottom: "top" };

/** Where the segment from `inside` to `outside` (local points) crosses the border. */
function borderCrossing(f, inside, outside) {
  let lo = 0; let hi = 1;
  const at = (t) => ({ x: inside.x + (outside.x - inside.x) * t, y: inside.y + (outside.y - inside.y) * t });
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (projectToPerimeter(f, at(mid)).signed <= 0) lo = mid; else hi = mid;
  }
  return projectToPerimeter(f, at(lo));
}

/** Drops or corrects a snap according to the direction the connector arrives from (`neighbor` = the next point on it). */
function refineByDirection(snap, raw, neighbor, z) {
  if (!snap || !neighbor || snap.spot) return snap;
  const f = frameOf(snap.shape);
  const p = toLocal(f, raw); const n = toLocal(f, neighbor);
  const at = projectToPerimeter(f, p);
  const neighborOutside = projectToPerimeter(f, n).signed > 0;
  if (at.signed < -EXIT_DEPTH_PX / z && neighborOutside) {
    // Started or dropped on the object: attach where the line itself crosses the border, so it is not bent.
    // Just inside the edge of an unfilled box and heading across it, the nearby edge is the one that was meant.
    const crossing = borderCrossing(f, p, n);
    if (!fillsArea(snap.shape) && Math.hypot(crossing.x - p.x, crossing.y - p.y) > 40 / z) return snap;
    return snapAt(snap.shape, f, crossing, at.signed, (PORT_MAGNET_PX / 2) / z);
  }
  if (at.signed > 0.5 / z) {
    // Beside the object: a line running along it (underline, divider) or across it is not a connection.
    const nx = p.x - at.x; const ny = p.y - at.y; const dx = n.x - p.x; const dy = n.y - p.y;
    const cos = (nx * dx + ny * dy) / ((Math.hypot(nx, ny) * Math.hypot(dx, dy)) || 1);
    if (cos < MIN_APPROACH) return null;
  }
  return snap;
}

function liesIn(el, shape) {
  if (!el || el.isDeleted || el.id === shape.id || el.containerId || (CONNECTOR_TYPES.has(el.type) && !isOutlineShape(el))) return false;
  const box = normalizeBounds(shape); const b = normalizeBounds(el);
  return Boolean(box && b) && b.minX >= box.minX && b.maxX <= box.maxX && b.minY >= box.minY && b.maxY <= box.maxY;
}

/** An empty box with nothing drawn in it is a thing to point at; one with things in it is an area to draw across. */
const holdsSomething = (shape, scene) => {
  const words = isOutlineShape(shape); // its label lies on it as free text
  return (scene || []).some((el) => !(words && el?.type === "text") && liesIn(el, shape));
};

/**
 * Where an end attaches that is not near a border: begun or dropped anywhere inside a shape and leaving it, or (arrows)
 * stopping a little short of the shape it points at. The drawn direction decides the side; one that was put into the shape
 * goes to the middle of that side unless it heads for a corner.
 */
function resolveByIntent(raw, neighbor, elements, { zoom = 1, excludeIds = [], scene = null, type = "arrow" } = {}) {
  const z = Math.max(Number(zoom) || 1, 0.01);
  const length = Math.hypot(raw.x - neighbor.x, raw.y - neighbor.y);
  if (length < 1) return null;
  let inside = null; let ahead = null;
  for (const el of elements || []) {
    if (!el || excludeIds.includes(el.id) || !isConnectableShape(el) || isFrameType(el)) continue;
    const f = frameOf(el);
    const p = toLocal(f, raw); const n = toLocal(f, neighbor);
    const depth = projectToPerimeter(f, p).signed;
    if (depth <= 0) {
      if (f.picture) continue;
      const area = f.width * f.height;
      if (projectToPerimeter(f, n).signed > 0 && (!inside || area < inside.area) && !holdsSomething(el, scene)) inside = { el, f, area, depth, at: borderCrossing(f, p, n) };
    } else if (type === "arrow" && depth <= AIM_PX / z) {
      const step = { x: (p.x - n.x) / length, y: (p.y - n.y) / length };
      for (let far = 2 / z; far <= AIM_PX / z; far += 2 / z) {
        const q = { x: p.x + step.x * far, y: p.y + step.y * far };
        if (projectToPerimeter(f, q).signed > 0) continue;
        if (!ahead || far < ahead.far) ahead = { el, f, far, depth, at: borderCrossing(f, q, p) };
        break;
      }
    }
  }
  const pick = inside || ahead;
  if (!pick) return null;
  const out = toWorld(pick.f, pick.at);
  return { ...snapAt(pick.el, pick.f, pick.at, pick.depth, inside ? Infinity : PORT_MAGNET_PX / z), pulled: Math.hypot(out.x - raw.x, out.y - raw.y) };
}

/** True when a line runs from one side of a shape to the opposite side with both ends on the border (a divider). */
const isDivider = (a, b, z) => a.shape.type !== "text" && OPPOSITE[a.side] === b.side
  && Math.abs(a.distance) <= EXIT_DEPTH_PX / z && Math.abs(b.distance) <= EXIT_DEPTH_PX / z;

/** In a picture: a box drawn on it that the end was put into, or stops short of, comes before the picture itself. */
const spotOrShape = (spot, raw, neighbor, elements, options) => resolveByIntent(raw, neighbor, elements.filter((el) => !isPicture(el)), options) || spot;

/** Binding for ONE end that is being dragged; `other` is the shape id the opposite end is attached to. */
export function resolveConnectorEnd(raw, neighbor, elements, { otherShapeId = null, ...options } = {}) {
  const z = Math.max(Number(options.zoom) || 1, 0.01);
  const direct = resolveSmartBinding(raw, elements, options);
  const snap = direct?.spot ? spotOrShape(direct, raw, neighbor, elements, options)
    : direct || options.bypass ? refineByDirection(direct, raw, neighbor, z) : resolveByIntent(raw, neighbor, elements, options);
  if (snap?.shape && isPicture(snap.shape) && options.type === "line" && !otherShapeId) return null;
  if (snap?.pulled > MAX_NATIVE_EXIT_PX / z && !otherShapeId) return null;
  if (snap && otherShapeId && snap.shapeId === otherShapeId && Math.abs(snap.distance) > EXIT_DEPTH_PX / z) return null;
  return snap;
}

/**
 * Bindings for both ends of a drawn line / arrow (absolute points), or null where an end stays exactly as drawn.
 * Both ends on the same object are not a connection: an underline, a strike-through, a bracket or a sketch inside a box
 * keeps its shape. `nativeIds` are the shapes Excalidraw itself bound the ends of an arrow to.
 */
export function resolveConnectorEnds(points, elements, { nativeIds = {}, ...options } = {}) {
  const none = { start: null, end: null };
  const last = points.length - 1;
  if (last < 1 || options.bypass) return none;
  const z = Math.max(Number(options.zoom) || 1, 0.01);
  const closed = last > 1 && Math.hypot(points[0].x - points[last].x, points[0].y - points[last].y) <= 8 / z;
  if (closed) return none;
  const resolve = (raw, neighbor, nativeId) => {
    const direct = resolveSmartBinding(raw, elements, options);
    if (direct?.spot) return { direct: null, snap: null, spot: spotOrShape(direct, raw, neighbor, elements, options) };
    if (direct) return { direct, snap: refineByDirection(direct, raw, neighbor, z) };
    const shape = nativeId && (elements || []).find((el) => el.id === nativeId);
    if (!shape || !isConnectableShape(shape) || isFrameType(shape)) return { direct: null, snap: null };
    const f = frameOf(shape);
    const p = toLocal(f, raw); const n = toLocal(f, neighbor);
    const depth = projectToPerimeter(f, p).signed;
    if (depth >= 0 || projectToPerimeter(f, n).signed <= 0) return { direct: null, snap: null };
    const crossing = borderCrossing(f, p, n);
    if (Math.hypot(crossing.x - p.x, crossing.y - p.y) > MAX_NATIVE_EXIT_PX / z) return { direct: null, snap: null };
    return { direct: null, snap: snapAt(shape, f, crossing, depth, (PORT_MAGNET_PX / 2) / z) };
  };
  const start = resolve(points[0], points[1], nativeIds.start);
  const end = resolve(points[last], points[last - 1], nativeIds.end);
  if (start.direct && end.direct && start.direct.shapeId === end.direct.shapeId) {
    return isDivider(start.direct, end.direct, z) ? { start: start.direct, end: end.direct } : none;
  }
  const intent = {
    start: start.direct || start.snap ? null : start.spot || resolveByIntent(points[0], points[1], elements, options),
    end: end.direct || end.snap ? null : end.spot || resolveByIntent(points[last], points[last - 1], elements, options),
  };
  // A plain line that only starts inside a box may be part of a sketch; from one shape to another it is a connection.
  if (options.type !== "line" || ((start.snap || intent.start) && (end.snap || intent.end))) {
    const near = (snap, other) => (snap && (other || snap.spot || snap.pulled <= MAX_NATIVE_EXIT_PX / z) ? snap : null);
    const [first, second] = [start.snap || intent.start, end.snap || intent.end];
    start.snap = start.snap || near(intent.start, second);
    end.snap = end.snap || near(intent.end, first);
  }
  if (start.snap && start.snap.shapeId === end.snap?.shapeId) return none;
  // A plain line over or beside a picture is drawn there, not attached; from a shape to a picture it is a connection.
  if (options.type === "line") for (const [one, other] of [[start, end], [end, start]]) if (one.snap && isPicture(one.snap.shape) && !other.snap) one.snap = null;
  return { start: start.snap, end: end.snap };
}

/** Anchor (world) of a stored binding on the shape's CURRENT geometry - always on the border. */
export function anchorFromBinding(shape, binding) {
  const f = frameOf(shape);
  const o = binding.normalizedOffset;
  const local = { x: -f.a + clamp(o.x, 0, 1) * 2 * f.a, y: -f.b + clamp(o.y, 0, 1) * 2 * f.b };
  return toWorld(f, placeOn(f, local));
}

/* ---------- the way between two shapes ---------- */

export const HOME_KEY = "connectorHome"; // customData: the place a person chose, while the end stands somewhere else
const MIN_FACING = 0.15;                 // cosine: an end faces away when the line would run along or through its own shape
const LEVEL_SHARE = 0.25;                // two sides that are nearly level get a level line, at most this far from their middles
const NORMALS = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const SAME_PLACE = 0.004;

const isUpright = (side) => side === "left" || side === "right";
const samePlace = (a, b) => Math.abs(a.x - b.x) < SAME_PLACE && Math.abs(a.y - b.y) < SAME_PLACE;

/** The point on one side of a shape, `shift` away from its middle (local). */
function onSide(f, side, shift = 0) {
  const upright = isUpright(side);
  const half = upright ? f.b : f.a;
  const share = Math.min(1, Math.abs(shift) / half);
  const reach = f.corners ? reachOfCorners(f.corners, side, clamp(shift, -half, half)) : (upright ? f.a : f.b) * (f.kind === "ellipse" ? Math.sqrt(1 - share * share) : f.kind === "diamond" ? 1 - share : 1);
  const normal = NORMALS[side];
  return upright ? { x: normal.x * reach, y: shift } : { x: shift, y: normal.y * reach };
}

const offsetOf = (f, local) => ({ x: clamp((local.x + f.a) / (2 * f.a), 0, 1), y: clamp((local.y + f.b) / (2 * f.b), 0, 1) });

function placeOf(f, side, local) {
  const n = NORMALS[side]; const c = Math.cos(f.angle); const s = Math.sin(f.angle);
  return { f, side, local, world: toWorld(f, local), normal: { x: n.x * c - n.y * s, y: n.x * s + n.y * c } };
}

/** The place a person chose, then the middles of the other sides. */
function placesFor({ shape, offset }) {
  const f = frameOf(shape);
  if (isSpot(f, offset)) return [{ world: toWorld(f, { x: (offset.x * 2 - 1) * f.a, y: (offset.y * 2 - 1) * f.b }) }]; // a spot in a picture has no sides
  const local = projectToPerimeter(f, { x: (offset.x * 2 - 1) * f.a, y: (offset.y * 2 - 1) * f.b });
  const [ax, ay] = [Math.abs(local.x) / f.a, Math.abs(local.y) / f.b];
  const side = ax >= ay ? (local.x < 0 ? "left" : "right") : (local.y < 0 ? "top" : "bottom");
  const middle = samePlace(offsetOf(f, local), offsetOf(f, onSide(f, side)));
  return [{ ...placeOf(f, side, local), home: true, middle }, ...SIDES.filter((other) => other !== side || !middle).map((other) => ({ ...placeOf(f, other, onSide(f, other)), middle: true }))];
}

const faces = (place, other) => {
  if (!place.normal) return true;
  const dx = other.world.x - place.world.x; const dy = other.world.y - place.world.y;
  const length = Math.hypot(dx, dy);
  return length > 1 && (dx * place.normal.x + dy * place.normal.y) / length > MIN_FACING;
};

/**
 * Where the two ends of a straight connector stand. Each end is { shape, offset } (the place the person chose) or a
 * free { x, y }. The chosen places are kept as long as the line can leave them outwards; otherwise the ends go to the
 * sides that face each other. Two middles that are nearly level are joined by a level (or upright) line.
 * Only a function of the shapes, so moving something back brings the line back. Returns { start, end }, each { side, offset } or null.
 */
export function routeConnector(start, end, { keepSides = false } = {}) {
  const from = start.shape ? placesFor(start) : [{ world: start }];
  const to = end.shape ? placesFor(end) : [{ world: end }];
  let [a, b] = [from[0], to[0]];
  if (!keepSides && !(faces(a, b) && faces(b, a))) {
    let best = null;
    for (const p of from) for (const q of to) {
      if (!faces(p, q) || !faces(q, p)) continue;
      let cost = Math.hypot(p.world.x - q.world.x, p.world.y - q.world.y);
      if (p.side && q.side && OPPOSITE[p.side] !== q.side) cost *= 1.2;
      for (const [place, chosen] of [[p, from[0]], [q, to[0]]]) if (place.side && !place.home) cost *= chosen.middle ? 1.05 : 1.5;
      if (!best || cost < best.cost) best = { cost, p, q };
    }
    if (best) { a = best.p; b = best.q; }
  }
  if (a.side && b.side && a.middle && b.middle && OPPOSITE[a.side] === b.side && !a.f.angle && !b.f.angle) {
    const upright = isUpright(a.side);
    const [sizeA, sizeB] = upright ? [a.f.height, b.f.height] : [a.f.width, b.f.width];
    const apart = upright ? b.f.cy - a.f.cy : b.f.cx - a.f.cx;
    if (Math.abs(apart) <= LEVEL_SHARE * (sizeA + sizeB)) {
      a = { ...a, local: onSide(a.f, a.side, (apart * sizeA) / (sizeA + sizeB)) };
      b = { ...b, local: onSide(b.f, b.side, (-apart * sizeB) / (sizeA + sizeB)) };
    }
  }
  const out = (place) => (place.side ? { side: place.side, offset: offsetOf(place.f, place.local) } : null);
  return { start: out(a), end: out(b) };
}

/** The two snaps of a connector just drawn or re-attached, moved onto one level when they are nearly so. */
export function settleSnaps(points, snaps, shapes) {
  if (points.length !== 2 || !snaps.start || !snaps.end) return snaps;
  const byId = new Map(shapes.map((shape) => [shape.id, shape]));
  const ends = [snaps.start, snaps.end].map((snap) => ({ shape: byId.get(snap.shapeId), offset: snap.home || snap.normalizedOffset }));
  if (!ends[0].shape || !ends[1].shape) return snaps;
  const routed = routeConnector(ends[0], ends[1], { keepSides: true });
  const move = (snap, to, { shape, offset }) => {
    if (!to || samePlace(to.offset, snap.normalizedOffset)) return snap;
    const at = anchorFromBinding(shape, { normalizedOffset: to.offset });
    return { ...snap, side: to.side, normalizedOffset: to.offset, home: offset, point: at, x: at.x, y: at.y };
  };
  return { start: move(snaps.start, routed.start, ends[0]), end: move(snaps.end, routed.end, ends[1]) };
}

/** The place the person chose for an end: noted beside the binding when the end stands elsewhere now. */
export function homeOffset(connector, which, binding) {
  const note = connector.customData?.[HOME_KEY]?.[which];
  // Only while the end still stands where it was put for that note: anything else re-attached it since.
  return note?.at && note.home && samePlace(note.at, binding.normalizedOffset) ? note.home : binding.normalizedOffset;
}

/* ---------- binding records ---------- */

export function makeBinding(snap) {
  const o = snap.normalizedOffset;
  return {
    elementId: snap.shapeId, focus: 0, gap: 0, // gap 0: border contact, nothing floats
    fixedPoint: [o.x, o.y], side: snap.side, normalizedOffset: { x: o.x, y: o.y },
  };
}

/**
 * Bindings of a connector as { start, end }, each null | { elementId, side, normalizedOffset }
 * | { elementId, native: true } (bound by Excalidraw without our metadata - adopted on reconcile).
 * Arrows: top-level fields are authoritative (Excalidraw clears them when the user unbinds); the mirror is only ever
 * written for an end on a triangle or hexagon, which has no top-level binding.
 * Lines: top-level, falling back to the customData mirror (restore strips top-level on load).
 */
export function readConnectorBindings(connector) {
  const out = { start: null, end: null };
  if (!connector || !CONNECTOR_TYPES.has(connector.type)) return out;
  const mirror = connector.customData?.[BINDING_DATA_KEY];
  for (const which of ["start", "end"]) {
    const top = connector[`${which}Binding`];
    const record = top || mirror?.[which];
    if (!record?.elementId) continue;
    out[which] = record.normalizedOffset
      ? { elementId: record.elementId, side: record.side, normalizedOffset: record.normalizedOffset }
      : { elementId: record.elementId, native: true };
  }
  return out;
}

/**
 * Patch that (re)binds or unbinds (`snap` null) one end - same code path for line and arrow.
 * Returns { patch, shapeUpdates } where shapeUpdates maps shapeId -> boundElements (arrows only:
 * Excalidraw tracks bound arrows on the shape; lines are not bindable natively).
 */
export function getBindingChanges(connector, which, snap, scene = []) {
  const key = `${which}Binding`;
  const next = snap ? makeBinding(snap) : null;
  const byId = new Map(scene.map((el) => [el.id, el]));
  const own = Boolean(snap) && isOutlineShape(snap.shape || byId.get(snap.shapeId)); // Excalidraw must not see this one
  const patch = { [key]: own && connector.type === "arrow" ? null : next };
  if (connector.type === "line" || own || connector.customData?.[BINDING_DATA_KEY]?.[which]) {
    const mirror = { ...(connector.customData?.[BINDING_DATA_KEY] || {}) };
    if (next && (own || connector.type === "line")) mirror[which] = next; else delete mirror[which];
    patch.customData = { ...(connector.customData || {}), [BINDING_DATA_KEY]: mirror };
    if (connector.type === "arrow" && !Object.keys(mirror).length) delete patch.customData[BINDING_DATA_KEY];
  }
  const notes = connector.customData?.[HOME_KEY];
  const moved = snap?.home && !samePlace(snap.home, snap.normalizedOffset);
  if (moved || notes?.[which]) {
    const rest = { ...notes };
    if (moved) rest[which] = { at: next.normalizedOffset, home: snap.home }; else delete rest[which];
    patch.customData = { ...(patch.customData || connector.customData), [HOME_KEY]: rest };
    if (!Object.keys(rest).length) delete patch.customData[HOME_KEY];
  }
  const shapeUpdates = new Map();
  if (connector.type === "arrow") {
    const previous = connector[key]?.elementId || null;
    const nextId = own ? null : snap?.shapeId || null;
    if (previous !== nextId) {
      if (previous && byId.get(previous)) shapeUpdates.set(previous, (byId.get(previous).boundElements || []).filter((b) => b.id !== connector.id));
      if (nextId && byId.get(nextId)) {
        const existing = shapeUpdates.get(nextId) || byId.get(nextId).boundElements || [];
        shapeUpdates.set(nextId, existing.some((b) => b.id === connector.id) ? existing : [...existing, { id: connector.id, type: "arrow" }]);
      }
    }
  }
  return { patch, shapeUpdates };
}

/* ---------- recompute (shared by line + arrow) ---------- */

const movable = (c) => CONNECTOR_TYPES.has(c?.type) && !c.isDeleted && !c.elbowed && !(Math.abs(Number(c.angle) || 0) > 1e-6);

/**
 * Re-glue every bound endpoint of ONE connector onto its shape's current border.
 * Returns { points (absolute), changed } or null when the connector has no usable bindings.
 */
export function recomputeBoundConnector(connector, byId) {
  if (!movable(connector)) return null;
  const bindings = readConnectorBindings(connector);
  const points = getAbsolutePoints(connector).map((p) => ({ ...p }));
  if (points.length < 2) return null;
  let touched = false; let changed = false;
  for (const [which, index] of [["start", 0], ["end", points.length - 1]]) {
    const binding = bindings[which];
    const shape = binding && byId.get(binding.elementId);
    if (!binding || binding.native || !isConnectableShape(shape)) continue;
    const anchor = anchorFromBinding(shape, binding);
    touched = true;
    if (Math.hypot(anchor.x - points[index].x, anchor.y - points[index].y) > 0.01) changed = true;
    points[index] = anchor;
  }
  return touched ? { points, changed } : null;
}

/* ---------- scene reconcile: move / resize / undo / redo / duplicate ---------- */

export const createConnectorMemory = () => ({ ids: null, sig: new Map(), ends: new Map(), ver: null, byId: null, byShape: null, connIdx: null, prevTargets: null, pendingEnds: null, pass: 0 });

/**
 * What "changed since the last reconcile" means: the version (Excalidraw bumps it on every edit) plus the geometry,
 * deletion, endpoints and binding targets, so a scene edited without a version bump is still noticed.
 */
function changeFingerprint(el) {
  const pts = Array.isArray(el.points) && el.points.length ? el.points[el.points.length - 1] : null;
  return `${el.version}|${el.x}|${el.y}|${el.width}|${el.height}|${el.angle || 0}|${el.isDeleted ? 1 : 0}|${pts ? `${pts[0]},${pts[1]},${el.points.length}` : ""}|${el.startBinding?.elementId || ""}|${el.endBinding?.elementId || ""}|${el.customData?.[BINDING_DATA_KEY] ? 1 : 0}`;
}

const shapeSig = (el) => `${el.x}|${el.y}|${el.width}|${el.height}|${el.angle || 0}|${el.roundness?.type ?? ""}|${nameRoom.get(el.id) || 0}${isOutlineShape(el) ? `|${el.points.slice(0, 3).join()}` : ""}`;
const DEVIATION = 0.5;

/** How a shape moved since the last pass: null = not at all, { dx, dy } = as a whole, "changed" = any other way. */
function shapeMove(memory, shape) {
  const before = memory.sig.get(shape.id);
  if (before === undefined || before === shapeSig(shape)) return null;
  const [x, y, ...rest] = before.split("|");
  const now = shapeSig(shape).split("|").slice(2);
  return rest.join("|") === now.join("|") ? { dx: shape.x - Number(x), dy: shape.y - Number(y) } : "changed";
}

/** The new way of a straight connector after a shape at one of its ends moved, or null when it keeps its places. */
function rerouted(connector, bindings, points, before, memory, byId) {
  if (points.length !== 2) return null;
  const ends = ["start", "end"].map((which, index) => {
    const binding = bindings[which];
    if (!binding) {
      const was = before?.[which];
      return { free: true, ...points[index], move: was ? { dx: points[index].x - was.x, dy: points[index].y - was.y } : null };
    }
    const shape = byId.get(binding.elementId);
    if (binding.native || !shape || shape.isDeleted || !isConnectableShape(shape)) return null;
    return { shape, offset: homeOffset(connector, which, binding), move: shapeMove(memory, shape) };
  });
  if (!ends[0] || !ends[1] || !ends.some((end) => end.shape && end.move)) return null;
  // The whole picture moved along: nothing changed between the ends.
  const [a, b] = ends.map((end) => (end.move === "changed" ? null : end.move || { dx: 0, dy: 0 }));
  if (a && b && Math.hypot(a.dx - b.dx, a.dy - b.dy) < 0.01) return null;
  return { way: routeConnector(ends[0], ends[1]), ends };
}

/** Bump an element after patching so Excalidraw / collaboration treat it as changed. */
export function bumpElement(element, patch) {
  return {
    ...element, ...patch,
    version: (Number(element.version) || 0) + 1,
    versionNonce: Math.floor(Math.random() * 2147483647),
    updated: Date.now(),
  };
}

const MOVED_EPS = 0.01;

/**
 * Brings every shape's `boundElements` arrow entries in line with the arrows' final bindings: an arrow
 * bound (at either end) to a connectable shape is listed on it, and an entry whose live arrow no longer binds
 * the shape is dropped. Derived from final state in one pass, so any number of connectors changing the same
 * shape cannot overwrite each other, and a second pass is a no-op. Lines are never listed (not natively bindable);
 * arrows being drawn / dragged and non-arrow entries (bound text) are left alone.
 */
function syncBoundElements(all, live, patches, activeIds, candidates = null) {
  const wanted = new Map();
  const arrowById = new Map();
  for (const el of all) if (el?.type === "arrow") arrowById.set(el.id, el);
  const shapes = new Map(live.filter((el) => isConnectableShape(el) && !isOutlineShape(el)).map((el) => [el.id, el]));
  for (const arrow of live) {
    if (arrow.type !== "arrow") continue;
    const effective = patches.has(arrow.id) ? { ...arrow, ...patches.get(arrow.id) } : arrow;
    for (const key of ["startBinding", "endBinding"]) {
      const id = effective[key]?.elementId;
      if (!id || !shapes.has(id)) continue;
      if (!wanted.has(id)) wanted.set(id, new Set());
      wanted.get(id).add(arrow.id);
    }
  }
  const out = new Map();
  for (const shape of shapes.values()) {
    if (candidates && !candidates.has(shape.id)) continue;
    const current = Array.isArray(shape.boundElements) ? shape.boundElements : [];
    const want = wanted.get(shape.id) || new Set();
    const next = [];
    const seen = new Set();
    let changed = false;
    for (const entry of current) {
      const arrow = entry?.type === "arrow" ? arrowById.get(entry.id) : null;
      const stale = arrow && !arrow.isDeleted && !activeIds.has(arrow.id) && !want.has(arrow.id);
      if (stale || (arrow && seen.has(arrow.id))) { changed = true; continue; }
      if (arrow) seen.add(arrow.id);
      next.push(entry);
    }
    for (const id of want) {
      if (seen.has(id) || activeIds.has(id)) continue;
      next.push({ id, type: "arrow" });
      changed = true;
    }
    if (changed) out.set(shape.id, { boundElements: next });
  }
  return out;
}

/**
 * syncBoundElements for a few shapes, using the shape -> connector index instead of scanning every arrow: the arrows
 * wanted on a shape are the live arrows the index lists for it (final bindings of this pass).
 */
function syncBoundElementsFor(candidates, byId, byShape, activeIds) {
  const out = new Map();
  for (const shapeId of candidates) {
    const shape = byId.get(shapeId);
    if (!shape || shape.isDeleted || !isConnectableShape(shape) || isOutlineShape(shape)) continue;
    const want = new Set();
    for (const id of byShape.get(shapeId) || []) {
      const el = byId.get(id);
      if (el && el.type === "arrow" && !el.isDeleted) want.add(id);
    }
    const current = Array.isArray(shape.boundElements) ? shape.boundElements : [];
    const next = [];
    const seen = new Set();
    let changed = false;
    for (const entry of current) {
      const arrow = entry?.type === "arrow" ? byId.get(entry.id) : null;
      const arrowLive = arrow && arrow.type === "arrow" ? arrow : null;
      const stale = arrowLive && !arrowLive.isDeleted && !activeIds.has(arrowLive.id) && !want.has(arrowLive.id);
      if (stale || (arrowLive && seen.has(arrowLive.id))) { changed = true; continue; }
      if (arrowLive) seen.add(arrowLive.id);
      next.push(entry);
    }
    for (const id of want) {
      if (seen.has(id) || activeIds.has(id)) continue;
      next.push({ id, type: "arrow" });
      changed = true;
    }
    if (changed) out.set(shapeId, { boundElements: next });
  }
  return out;
}

/**
 * Keeps every bound connector glued to its shape. Called from the scene-change hook, so a
 * shape drag, resize, text edit, align, arrow-key nudge, undo or redo is followed in the same tick.
 *
 * The BINDING is the source of truth; endpoint geometry follows it. Anything that moves an endpoint while
 * its shape stands still (Excalidraw's own bound-arrow update re-points both ends of a 2-point arrow, at the
 * shape centre for `gap: 0`) is undone by re-gluing, never mistaken for a user edit:
 *  - shape geometry changed since the last pass       -> endpoint follows the border
 *  - endpoint deviates, shape did not change           -> endpoint is re-glued ... unless the user is
 *    editing it: the connector is SELECTED (`selectedIds`) and that endpoint moved since the last pass.
 *    Only then is that one end unbound (a user cannot edit an endpoint of an unselected connector).
 *  - NEW connector bound to an old shape, whose end lies on a freshly cloned shape
 *    (Duplicate / copy-paste)                          -> binding re-mapped to the clone
 *  - bound natively by Excalidraw (no offset / gap)    -> adopted: stored with side +
 *    normalizedOffset and moved flush onto the border (gap 0)
 * Finally `boundElements` of the shapes is made consistent with the final bindings (see syncBoundElements).
 *
 * Mutates `memory`. Returns { patches: Map<id, patch>, shapePatches: Map<id, patch> }.
 */
export function reconcileConnectors(elements, { memory, activeIds = [], selectedIds = [] } = {}) {
  const patches = new Map();
  const mem = memory || createConnectorMemory();
  if (!mem.ends) mem.ends = new Map(); // memory objects created before `ends` existed
  const all = elements || [];
  const isFirst = mem.ids === null;
  // One pass over the scene builds the id map, the live list, the new ids and the change set (several separate
  // passes before; on a large board this bookkeeping was most of a drag frame's reconcile time).
  // Same object at the same version as last pass = unchanged (no work); anything else is compared by fingerprint,
  // which is only built for elements that are new or changed.
  // The version map and the id map are kept between passes and updated in place: rebuilding two maps of the whole
  // scene on every drag frame cost more than the reconcile itself on a large board.
  const incremental = !isFirst && mem.ver instanceof Map && mem.byId instanceof Map;
  const nextVer = incremental ? mem.ver : new Map();
  const byIdAll = incremental ? mem.byId : new Map();
  const changedIds = new Set();
  const pass = (mem.pass = (mem.pass || 0) + 1);
  for (const el of all) {
    if (!el) continue;
    const rec = incremental ? nextVer.get(el.id) : undefined;
    if (rec && rec.ref === el && rec.v === el.version) { rec.pass = pass; continue; }
    const fp = changeFingerprint(el);
    nextVer.set(el.id, { ref: el, v: el.version, fp, pass });
    byIdAll.set(el.id, el);
    if (incremental && (!rec || rec.fp !== fp)) changedIds.add(el.id);
  }
  // Anything not seen in this pass left the scene.
  for (const [id, rec] of nextVer) {
    if (rec.pass === pass) continue;
    nextVer.delete(id);
    byIdAll.delete(id);
    if (incremental) changedIds.add(id);
  }
  mem.byId = byIdAll;
  for (const id of measureIconNames(all)) if (incremental) changedIds.add(id); // a longer name pushes the arrow below it down
  // Incremental pass: Excalidraw bumps `version` on every change (also when it mutates during a drag), so an element
  // whose version matches the last pass is unchanged. A connector is only re-examined when it, or a shape it is bound
  // to, changed; every other connector keeps last pass's (correct) result. On a large board a drag used to recompute
  // every connector on every frame. The first pass (no memory yet) examines everything.
  const changed = (id) => !incremental || changedIds.has(id);
  const active = new Set(activeIds.filter(Boolean));
  const selected = new Set(selectedIds.filter(Boolean));

  // Shape -> connectors bound to it, kept between passes and updated only for connectors that changed. With it a pass
  // visits just the changed connectors and those bound to changed shapes instead of every connector on the board.
  const connectorTargets = (el) => {
    if (!el || el.isDeleted || !CONNECTOR_TYPES.has(el.type)) return null;
    const b = readConnectorBindings(el);
    const ids = [b.start?.elementId, b.end?.elementId].filter(Boolean);
    return ids.length ? ids : null;
  };
  const reindex = (id, el) => {
    for (const shapeId of mem.connIdx.get(id) || []) {
      const set = mem.byShape.get(shapeId);
      if (set) { set.delete(id); if (!set.size) mem.byShape.delete(shapeId); }
    }
    const ids = connectorTargets(el);
    if (!ids) { mem.connIdx.delete(id); return; }
    mem.connIdx.set(id, ids);
    for (const shapeId of ids) {
      if (!mem.byShape.has(shapeId)) mem.byShape.set(shapeId, new Set());
      mem.byShape.get(shapeId).add(id);
    }
  };
  const indexed = incremental && mem.byShape instanceof Map && mem.connIdx instanceof Map;
  if (!indexed) {
    mem.byShape = new Map();
    mem.connIdx = new Map();
    for (const el of all) if (el && CONNECTOR_TYPES.has(el.type)) reindex(el.id, el);
  } else {
    for (const id of changedIds) reindex(id, byIdAll.get(id));
  }

  // New ids and the live list are only needed in full (first) passes or when something was added.
  let live = null;
  const getLive = () => (live || (live = all.filter((el) => el && !el.isDeleted)));
  const newIds = new Set();
  if (!isFirst) {
    for (const id of (incremental ? changedIds : nextVer.keys())) {
      const el = byIdAll.get(id);
      if (el && !el.isDeleted && !mem.ids.has(id)) newIds.add(id);
    }
  }
  const newShapes = newIds.size ? getLive().filter((el) => newIds.has(el.id) && isConnectableShape(el)) : [];

  // Connectors to examine this pass.
  let work;
  if (incremental) {
    const ids = new Set(mem.pendingEnds || []);
    for (const id of changedIds) {
      const el = byIdAll.get(id);
      if (el && CONNECTOR_TYPES.has(el.type)) ids.add(id);
      for (const c of mem.byShape.get(id) || []) ids.add(c);
    }
    work = [];
    for (const id of ids) { const el = byIdAll.get(id); if (el && !el.isDeleted) work.push(el); }
  } else {
    work = getLive();
  }
  // Ends recorded by the last pass stay valid for everything not examined now.
  const nextEnds = incremental ? mem.ends : new Map();
  if (incremental) for (const id of changedIds) { const el = byIdAll.get(id); if (!el || el.isDeleted) nextEnds.delete(id); }
  const pendingEnds = new Set();

  for (const connector of work) {
    const before = mem.ends.get(connector.id);
    if (incremental) nextEnds.delete(connector.id);
    if (!movable(connector)) continue;
    if (active.has(connector.id)) { mem.ends.delete(connector.id); pendingEnds.add(connector.id); continue; }
    const bindings = readConnectorBindings(connector);
    if (!bindings.start && !bindings.end) continue;
    let current = connector;
    const points = getAbsolutePoints(connector).map((p) => ({ ...p }));
    if (points.length < 2) { pendingEnds.add(connector.id); continue; }
    let pointsChanged = false; let dirty = false;
    const isNewConnector = newIds.has(connector.id);
    const route = isFirst || isNewConnector ? null : rerouted(connector, bindings, points, before, mem, byIdAll);
    if (route) {
      for (const [index, which] of ["start", "end"].entries()) {
        const to = route.way[which];
        if (!to || samePlace(to.offset, bindings[which].normalizedOffset)) continue;
        const { elementId } = bindings[which];
        const changes = getBindingChanges(current, which, { shapeId: elementId, side: to.side, normalizedOffset: to.offset, home: route.ends[index].offset }, all);
        current = { ...current, ...changes.patch }; dirty = true;
        bindings[which] = { elementId, side: to.side, normalizedOffset: to.offset };
      }
    }

    for (const [which, index] of [["start", 0], ["end", points.length - 1]]) {
      let binding = bindings[which];
      if (!binding) continue;
      let shape = byIdAll.get(binding.elementId);
      if (!shape) { // target gone for good: what is kept in the mirror is ours to clean up, the rest is handled natively
        if (connector.type === "line" || !connector[`${which}Binding`]) {
          const changes = getBindingChanges(current, which, null, all);
          current = { ...current, ...changes.patch }; dirty = true;
        }
        continue;
      }
      if (shape.isDeleted || !isConnectableShape(shape)) continue; // deleted (may be restored by undo) / not ours

      // Duplicate: a cloned connector still points at the original; find the clone it was drawn on.
      if (isNewConnector && !binding.native && !newIds.has(shape.id)) {
        const sb = normalizeBounds(shape);
        let best = null;
        for (const clone of newShapes) {
          const cb = normalizeBounds(clone);
          if (clone.type !== shape.type || Math.abs(cb.width - sb.width) > 0.01 || Math.abs(cb.height - sb.height) > 0.01) continue;
          if (Math.abs((Number(clone.angle) || 0) - (Number(shape.angle) || 0)) > 1e-6) continue;
          const a = anchorFromBinding(clone, binding);
          const d = Math.hypot(a.x - points[index].x, a.y - points[index].y);
          if (d <= 0.75 && (!best || d < best.d)) best = { clone, d };
        }
        if (best) {
          const snap = { shapeId: best.clone.id, side: binding.side, normalizedOffset: binding.normalizedOffset };
          const changes = getBindingChanges(current, which, snap, all);
          current = { ...current, ...changes.patch }; dirty = true;
          binding = { elementId: best.clone.id, side: binding.side, normalizedOffset: binding.normalizedOffset };
          shape = best.clone;
        }
      }

      // Adopt a native Excalidraw binding: same record, flush border contact.
      if (binding.native) {
        const projected = projectOntoBorder(shape, points[index]);
        const f = frameOf(shape);
        const local = toLocal(f, projected);
        const normalizedOffset = { x: clamp((local.x + f.a) / (2 * f.a), 0, 1), y: clamp((local.y + f.b) / (2 * f.b), 0, 1) };
        let side = "top"; let bestD = Infinity;
        for (const [s, x, y] of portsOf(f)) {
          const d = Math.hypot(local.x - x, local.y - y);
          if (d < bestD) { bestD = d; side = s; }
        }
        const snap = { shapeId: shape.id, side: isSpot(f, normalizedOffset) ? null : side, normalizedOffset };
        const changes = getBindingChanges(current, which, snap, all);
        current = { ...current, ...changes.patch }; dirty = true;
        points[index] = { x: projected.x, y: projected.y }; pointsChanged = true;
        continue;
      }

      const anchor = anchorFromBinding(shape, binding);
      const deviation = Math.hypot(anchor.x - points[index].x, anchor.y - points[index].y);
      if (deviation <= DEVIATION) continue;
      const shapeChanged = mem.sig.get(shape.id) !== shapeSig(shape);
      const previousEnd = before?.[which];
      const endMoved = !previousEnd || Math.hypot(previousEnd.x - points[index].x, previousEnd.y - points[index].y) > MOVED_EPS;
      const userEdit = !route && !shapeChanged && endMoved && selected.has(connector.id);
      if (userEdit) {
        const changes = getBindingChanges(current, which, null, all); // endpoint dragged away by the user
        current = { ...current, ...changes.patch }; dirty = true;
      } else {
        points[index] = anchor; pointsChanged = true; // shape moved / resized / edited, or something else moved the end: re-glue
      }
    }

    if (pointsChanged || dirty) {
      const patch = {};
      for (const key of ["startBinding", "endBinding", "customData"]) if (current[key] !== connector[key]) patch[key] = current[key];
      if (pointsChanged) Object.assign(patch, absolutePointsToPatch(points));
      patches.set(connector.id, patch);
    }
    nextEnds.set(connector.id, { start: points[0], end: points[points.length - 1] });
  }

  // Patched connectors' final bindings go into the index (a rebind or unbind moves them between shapes).
  const shapesBefore = new Map();
  for (const [id, patch] of patches) {
    shapesBefore.set(id, mem.connIdx.get(id) || []);
    if ("startBinding" in patch || "endBinding" in patch || "customData" in patch) reindex(id, { ...byIdAll.get(id), ...patch });
  }

  // boundElements only need checking on shapes that changed, or that an arrow bound to, left, or moved on.
  let shapePatches;
  if (incremental) {
    const candidates = new Set();
    for (const id of changedIds) {
      const el = byIdAll.get(id);
      if (el && isConnectableShape(el)) candidates.add(id);
      if (!el || el.type === "arrow") {
        for (const t of mem.connIdx.get(id) || []) candidates.add(t);
        for (const t of mem.prevTargets?.get(id) || []) candidates.add(t);
      }
    }
    for (const [id, before] of shapesBefore) {
      for (const t of before) candidates.add(t);
      for (const t of mem.connIdx.get(id) || []) candidates.add(t);
    }
    shapePatches = candidates.size ? syncBoundElementsFor(candidates, byIdAll, mem.byShape, active) : new Map();
  } else {
    shapePatches = syncBoundElements(all, getLive(), patches, active);
  }

  if (!incremental) mem.ids = new Set(getLive().map((el) => el.id));
  else {
    for (const id of changedIds) {
      const el = byIdAll.get(id);
      if (el && !el.isDeleted) mem.ids.add(id); else mem.ids.delete(id);
    }
  }
  if (incremental) {
    for (const id of changedIds) {
      const el = byIdAll.get(id);
      if (el && !el.isDeleted && isConnectableShape(el)) mem.sig.set(id, shapeSig(el));
      else mem.sig.delete(id);
    }
  } else {
    mem.sig = new Map(getLive().filter((el) => isConnectableShape(el)).map((el) => [el.id, shapeSig(el)]));
  }
  // Arrow -> shapes it was bound to at the end of this pass: if the arrow is later removed outright, the shapes it
  // listed still get their boundElements tidied.
  mem.prevTargets = new Map([...mem.connIdx].filter(([id]) => byIdAll.get(id)?.type === "arrow"));
  mem.pendingEnds = pendingEnds;
  // The patched elements will come back changed; they are examined once more next pass (a no-op re-check).
  for (const id of [...patches.keys(), ...shapePatches.keys()]) {
    const rec = nextVer.get(id);
    if (rec) { rec.v = NaN; rec.fp = null; } // re-examined next pass, whether or not the patch was applied
  }
  mem.ver = nextVer;
  mem.ends = nextEnds;
  return { patches, shapePatches };
}

/**
 * Fingerprint of everything reconcileConnectors reads. Excalidraw bumps `version` on every element change (and
 * mutates elements in place during drags, so array identity is not enough); the sum of versions plus the count
 * changes whenever any element changes. Pan, zoom, hover and other appState-only changes keep it identical, and
 * reconciling identical input again is a no-op, so the caller can skip the whole-scene pass.
 */
export function connectorReconcileKey(elements, activeIds = [], selectedIds = []) {
  let versions = 0;
  let count = 0;
  for (const element of elements || []) {
    if (!element) continue;
    count += 1;
    versions += Number(element.version) || 0;
  }
  return `${count}:${versions}|${activeIds.filter(Boolean).join(",")}|${selectedIds.join(",")}`;
}

/** Applies reconcile output to a scene array (new array; untouched elements keep identity). */
export function applyReconcile(elements, { patches, shapePatches }) {
  return elements.map((el) => {
    if (patches.has(el.id)) return bumpElement(el, patches.get(el.id));
    if (shapePatches.has(el.id)) return bumpElement(el, shapePatches.get(el.id));
    return el;
  });
}

/** Clones' ids remapped inside connector bindings (templates / paste): startBinding, endBinding and the customData mirror. */
export function remapConnectorBindingIds(element, idMap) {
  const mapId = (id) => idMap.get(id) || id;
  for (const key of ["startBinding", "endBinding"]) {
    if (element[key]?.elementId) element[key] = { ...element[key], elementId: mapId(element[key].elementId) };
  }
  const mirror = element.customData?.[BINDING_DATA_KEY];
  if (mirror) {
    const next = { ...mirror };
    for (const which of ["start", "end"]) if (next[which]?.elementId) next[which] = { ...next[which], elementId: mapId(next[which].elementId) };
    element.customData = { ...element.customData, [BINDING_DATA_KEY]: next };
  }
  return element;
}
