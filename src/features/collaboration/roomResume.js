const KEY = "sketchizi-live-room";
// The server keeps a room for a minute after its host is gone, and a guest's place for as long as the room lives.
const HOST_WINDOW_MS = 55_000;
const GUEST_WINDOW_MS = 10 * 60_000;

/**
 * Remembers, for this browser tab only, which room it is in, so that a refresh goes straight back instead of ending the
 * session (host) or asking for the name again (guest).
 */
export function rememberRoom(room, storage = globalThis.sessionStorage, now = Date.now()) {
  try { storage.setItem(KEY, JSON.stringify({ ...room, at: now })); return true; } catch { return false; /* private mode, or too much: nothing to resume, as before */ }
}

export function forgetRoom(storage = globalThis.sessionStorage) {
  try { storage.removeItem(KEY); } catch { /* same */ }
}

/** The room to go back to for the address that was opened, or null. */
export function roomToResume({ addressRoomId = "", storage = globalThis.sessionStorage, now = Date.now() } = {}) {
  try {
    const room = JSON.parse(storage.getItem(KEY) || "null");
    if (!room?.roomId || !room.tabId || !room.name) return null;
    const isHost = room.role === "host";
    if (!(now - Number(room.at) <= (isHost ? HOST_WINDOW_MS : GUEST_WINDOW_MS))) return null;
    if (isHost ? Boolean(addressRoomId) && addressRoomId !== room.roomId : addressRoomId !== room.roomId) return null;
    return room;
  } catch {
    return null;
  }
}
