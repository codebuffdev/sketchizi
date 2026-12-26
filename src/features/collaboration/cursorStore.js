/**
 * Where everyone's pointer is, in canvas coordinates. It lives outside React: pointers move twenty times a second for
 * every person, and only the layer that draws them needs to know.
 */
export function createCursorStore() {
  const cursors = new Map();
  return {
    get: (participantId) => cursors.get(participantId) || null,
    set(participantId, cursor) {
      if (cursor) cursors.set(participantId, cursor);
      else cursors.delete(participantId);
    },
    /** The full list of people, as the server sends it now and then. */
    replace(participants) {
      cursors.clear();
      for (const person of participants || []) if (person?.cursor && person.status === "connected") cursors.set(person.participantId, person.cursor);
    },
  };
}

export const toCanvasPoint = (clientX, clientY, appState) => {
  const zoom = Number(appState?.zoom?.value) || 1;
  return {
    x: Math.round(((clientX - (appState?.offsetLeft || 0)) / zoom - (appState?.scrollX || 0)) * 10) / 10,
    y: Math.round(((clientY - (appState?.offsetTop || 0)) / zoom - (appState?.scrollY || 0)) * 10) / 10,
  };
};

export const toScreenPoint = (point, appState) => {
  const zoom = Number(appState?.zoom?.value) || 1;
  return { x: (point.x + (appState?.scrollX || 0)) * zoom, y: (point.y + (appState?.scrollY || 0)) * zoom };
};
