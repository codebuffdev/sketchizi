/**
 * Comments live in the drawing itself, as elements nobody sees: every message is its own tiny, transparent, locked
 * element with the text in customData. So they are saved, backed up and synced live by what already handles elements,
 * and two people answering at once each add an element instead of overwriting one another.
 */
export const COMMENT_KEY = "sketchiziComment";
export const MAX_COMMENT_LENGTH = 2000;

export const commentOf = (element) => (element?.customData?.[COMMENT_KEY]?.threadId ? element.customData[COMMENT_KEY] : null);
export const isCommentElement = (element) => Boolean(commentOf(element));
/** Pictures, measurements and AI requests are about the drawing, not the talk about it. */
export const withoutComments = (elements) => ((elements || []).some(isCommentElement) ? elements.filter((element) => !isCommentElement(element)) : elements);

const newId = () => globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export function commentElement({ x, y, threadId = newId(), ...data }) {
  return {
    id: newId(), type: "freedraw", x, y, width: 1, height: 1, points: [[0, 0], [1, 1]], pressures: [], simulatePressure: true,
    opacity: 0, locked: true, strokeColor: "#1e1e1e", backgroundColor: "transparent", version: 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now(), isDeleted: false,
    customData: { [COMMENT_KEY]: { v: 1, threadId, at: Date.now(), ...data, text: String(data.text || "").trim().slice(0, MAX_COMMENT_LENGTH) } },
  };
}

/** What a comment at this point is about: the topmost thing under it. The pin then travels with it. */
export function anchorAt(elements, { x, y }) {
  const target = (elements || []).findLast((el) => !el.isDeleted && !isCommentElement(el) && !el.containerId
    && x >= el.x && x <= el.x + el.width && y >= el.y && y <= el.y + el.height && el.width > 0 && el.height > 0);
  return target ? { id: target.id, rx: (x - target.x) / target.width, ry: (y - target.y) / target.height } : null;
}

/** Threads in the order they were started, each with its pin position and its messages oldest first. */
export function commentThreads(elements) {
  const messages = (elements || []).filter((element) => !element.isDeleted && isCommentElement(element));
  if (!messages.length) return [];
  const byId = new Map(elements.map((element) => [element.id, element]));
  const replies = new Map();
  for (const element of messages) {
    const { threadId, root } = commentOf(element);
    if (!root) replies.set(threadId, [...(replies.get(threadId) || []), element]);
  }
  const at = (element) => Number(commentOf(element).at) || 0;
  return messages.filter((element) => commentOf(element).root).sort((a, b) => at(a) - at(b)).map((element) => {
    const { threadId, anchor, resolved } = commentOf(element);
    const target = anchor && byId.get(anchor.id);
    const placed = target && !target.isDeleted ? { x: target.x + anchor.rx * target.width, y: target.y + anchor.ry * target.height } : { x: element.x, y: element.y };
    return {
      id: threadId, elementId: element.id, ...placed, resolved: Boolean(resolved),
      messages: [element, ...(replies.get(threadId) || []).sort((a, b) => at(a) - at(b))].map((item) => ({ elementId: item.id, ...commentOf(item) })),
    };
  });
}

export function timeAgo(at, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60000);
  if (!(minutes >= 1)) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", ...(now - at > 300 * 864e5 ? { year: "numeric" } : {}) });
}
