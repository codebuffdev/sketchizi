import { logger } from "./logging/logger";
import { resolveCollaborationWebSocketUrl } from "./features/collaboration/collaborationEndpoint.js";
import { normalizeCollaborationFiles } from "./features/collaboration/normalizeCollaborationFiles.js";
import {
  measureSyncDiagnostic,
  recordSyncDiagnostic,
  summarizeSyncMessage,
  summarizeSyncRecords,
  syncDiagnosticNow,
  syncDiagnosticRef,
  syncDiagnosticsEnabled,
  syncUtf8ByteLength,
} from "./features/collaboration/syncDiagnostics";

const ROOM_PATTERN = /^[A-Za-z0-9_-]{20,64}$/;
const CLIENT_KEY = "sketchizi-collaboration-client-id";
const DISPLAY_NAME_KEY = "sketchizi-collaboration-display-name";
const PRESENCE_CURSOR_INTERVAL = 50;
const LIVE_CHANGE_INTERVAL = 50;
const LIVE_STROKE_INTERVAL = 80;
// A pen stroke is sent whole every time, so a long one is sent less often: the traffic of a stroke stays level as it grows.
const LIVE_STROKE_MS_PER_POINT = 0.6;
// The server closes a socket with this code when the same person opened the room somewhere else.
const REPLACED_ELSEWHERE_CODE = 4001;
const PRESENCE_NAME_MAX = 48;
const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;
const COLLAB_BACKPRESSURE_HIGH_WATER_MARK = 256 * 1024;
const COLLAB_BACKPRESSURE_RETRY_MS = 16;
const HOST_AUTH_REFRESH_TIMEOUT_MS = 10_000;
const JOIN_ACK_TIMEOUT_MS = 15_000;

function randomId(length = 24) {
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function getClientId() {
  try {
    const saved = localStorage.getItem(CLIENT_KEY);
    if (saved && /^[A-Za-z0-9_-]{16,64}$/.test(saved)) return saved;
    const id = randomId(24);
    localStorage.setItem(CLIENT_KEY, id);
    return id;
  } catch {
    return randomId(24);
  }
}

export function getCollaborationClientId() {
  return getClientId();
}

export function getCollaborationDisplayName() {
  try {
    const saved = localStorage.getItem(DISPLAY_NAME_KEY);
    return typeof saved === "string" ? saved.trim().slice(0, PRESENCE_NAME_MAX) : "";
  } catch {
    return "";
  }
}

export function saveCollaborationDisplayName(name) {
  const normalized = String(name || "").trim().slice(0, PRESENCE_NAME_MAX);
  try {
    if (normalized) localStorage.setItem(DISPLAY_NAME_KEY, normalized);
  } catch {}
  return normalized;
}

// Told apart easily, and white initials are readable on every one.
const PRESENCE_COLORS = ["#7c3aed", "#c2410c", "#0e7490", "#be185d", "#15803d", "#1d4ed8", "#a16207", "#475569"];
const VIEW_INTERVAL = 100;
const TYPING_MS = 3000;

export function colorForParticipant(clientId) {
  let hash = 0;
  for (const char of String(clientId || "")) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  return PRESENCE_COLORS[Math.abs(hash) % PRESENCE_COLORS.length];
}

function normalizePresence(presence, clientId) {
  const source = presence && typeof presence === "object" ? presence : {};
  const displayName = String(source.displayName || "Guest").trim().slice(0, PRESENCE_NAME_MAX) || "Guest";
  return {
    participantId: clientId,
    displayName,
    joinedAt: Number(source.joinedAt) || Date.now(),
    color: /^#[0-9a-fA-F]{6}$/.test(source.color || "") ? source.color : colorForParticipant(clientId),
    cursor: source.cursor && Number.isFinite(source.cursor.x) && Number.isFinite(source.cursor.y)
      ? { x: source.cursor.x, y: source.cursor.y }
      : null,
    activity: ["idle", "drawing", "editing/moving"].includes(source.activity) ? source.activity : "idle",
    selectedElementIds: Array.isArray(source.selectedElementIds) ? source.selectedElementIds.filter((id) => typeof id === "string").slice(0, 100) : [],
    typing: source.typing === true,
    viewport: normalizeViewport(source.viewport),
    status: ["connected", "reconnecting", "disconnected"].includes(source.status) ? source.status : "connected",
    permission: ["host", "editor", "viewer"].includes(source.permission) ? source.permission : "viewer",
  };
}

/** What is on someone's screen, in canvas coordinates; null from a server that does not pass it on. */
function normalizeViewport(value) {
  const numbers = value && [value.x, value.y, value.width, value.height];
  return numbers?.every(Number.isFinite) && value.width > 0 && value.height > 0 ? { x: value.x, y: value.y, width: value.width, height: value.height } : null;
}

function isPointerMoveOnly(known, next) {
  return ["displayName", "color", "activity", "typing", "status", "permission", "joinedAt"].every((key) => known[key] === next[key])
    && known.selectedElementIds.join(",") === next.selectedElementIds.join(",");
}

export function getCollaborationRoomId() {
  const match = window.location.pathname.match(/^\/collab\/([A-Za-z0-9_-]+)\/?$/);
  return match?.[1] && ROOM_PATTERN.test(match[1]) ? match[1] : null;
}

export function createCollaborationRoomId() {
  return randomId(24);
}

export function getCollaborationLink(roomId) {
  return `${window.location.origin}/collab/${encodeURIComponent(roomId)}`;
}

function safeJsonSize(value) {
  try {
    return new Blob([JSON.stringify(value)]).size;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function elementSignature(element) {
  if (!element) return "";
  return [
    element.id,
    element.version,
    element.versionNonce,
    element.isDeleted ? 1 : 0,
  ].join(":");
}

function fileSignature(file) {
  if (!file) return "";
  return [file.id, file.version, file.dataURL?.length || 0].join(":");
}

export class SketchiziCollaboration {
  constructor({
    roomId,
    sessionName,
    hostAuthorizationToken = "",
    hostAuthorizationTokenProvider = null,
    api,
    onState,
    onPresence,
    onStatus,
    onSocketOpen,
    onJoinSent,
    onError,
    onRole,
    onSessionInfo,
    onSessionEnded,
    onPermission,
    onPermissionRequest,
    onAuthorship,
    onChatMessage,
    onChatHistory,
    onChatError,
    onHostRecovery,
    onCursor,
    onDeparture,
    getScene = null,
    isSharing = null,
  }) {
    if (!ROOM_PATTERN.test(roomId)) throw new Error("Invalid collaboration room.");
    this.roomId = roomId;
    this.sessionName = typeof sessionName === "string" ? sessionName.trim() : "";
    this.hostAuthorizationToken = typeof hostAuthorizationToken === "string" ? hostAuthorizationToken : "";
    this.hostAuthorizationTokenProvider = typeof hostAuthorizationTokenProvider === "function" ? hostAuthorizationTokenProvider : null;
    this.api = api;
    this.clientId = getClientId();
    this.onState = onState;
    this.onPresence = onPresence;
    this.onStatus = onStatus;
    this.onSocketOpen = onSocketOpen;
    this.onJoinSent = onJoinSent;
    this.onError = onError;
    this.onRole = onRole;
    this.onSessionInfo = onSessionInfo;
    this.onSessionEnded = onSessionEnded;
    this.onPermission = onPermission;
    this.onPermissionRequest = onPermissionRequest;
    this.onAuthorship = onAuthorship;
    this.onChatMessage = onChatMessage;
    this.onChatHistory = onChatHistory;
    this.onChatError = onChatError;
    this.onHostRecovery = onHostRecovery;
    this.onCursor = onCursor;
    this.onDeparture = onDeparture; // someone went: they left, or their connection is gone
    this.removedIds = new Set();
    // The scene of the room, and whether the room is what this person has on screen. A room is one tab: other tabs are private.
    this.getScene = getScene;
    this.isSharing = typeof isSharing === "function" ? isSharing : () => true;
    this.liveTimer = null;
    this.lastLiveAt = 0;
    this.lastStrokeAt = 0;
    this.viewTimer = null;
    this.pendingView = null;
    this.lastViewSignature = "";
    this.typingTimer = null;
    this.isTyping = false;
    this.liveElements = null;
    this.displayName = getCollaborationDisplayName() || "Guest";
    this.color = colorForParticipant(this.clientId);
    this.role = null;
    this.permission = null;
    this.requestState = "none";
    this.authorship = new Map();
    this.presence = [];
    this.localPresence = normalizePresence({ displayName: this.displayName, color: this.color }, this.clientId);
    this.lastCursorSentAt = 0;
    this.pendingCursor = null;
    this.cursorTimer = null;
    this.lastSelectionSignature = "";
    this.lastPresenceSignature = "";
    this.activityTimer = null;

    this.socket = null;
    this.closed = false;
    this.joined = false;
    this.reconnectTimer = null;
    this.joinAckTimeout = null;
    this.joinSentAt = null;
    this.reconnectAttempt = 0;
    this.lastElements = new Map();
    this.lastFiles = new Map();
    this.hasInitialized = false;
    this.pendingElements = new Map();
    this.pendingFiles = new Map();
    this.flushFrame = null;
    this.backpressureTimer = null;
    this.syncDiagnosticDeferredAt = null;
  }

  connect() {
    this.closed = false;
    if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.connection.requested", {
      roomRef: syncDiagnosticRef(this.roomId),
      clientRef: syncDiagnosticRef(this.clientId),
      reconnectAttempt: this.reconnectAttempt,
      previouslyInitialized: this.hasInitialized,
    });
    logger.info("Collaboration connection requested", { category: "collaboration", roomId: this.roomId, clientId: this.clientId });
    this.openSocket();
  }

  close() {
    if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.connection.closeRequested", {
      roomRef: syncDiagnosticRef(this.roomId),
      clientRef: syncDiagnosticRef(this.clientId),
      wasJoined: this.joined,
      readyState: this.socket?.readyState ?? null,
      pendingElementCount: this.pendingElements.size,
      pendingFileCount: this.pendingFiles.size,
    });
    this.clearJoinAckTimeout();
    this.cancelPendingFlush();
    this.cancelBackpressureRetry();
    this.cancelPresenceCursor();
    this.cancelLiveChange();
    clearTimeout(this.viewTimer);
    clearTimeout(this.typingTimer);
    this.isTyping = false;
    if (this.activityTimer) clearTimeout(this.activityTimer);
    this.activityTimer = null;
    this.pendingElements.clear();
    this.pendingFiles.clear();
    this.syncDiagnosticDeferredAt = null;
    this.authorship.clear();
    this.onAuthorship?.({});
    this.permission = null;
    this.requestState = "none";
    this.closed = true;
    this.joined = false;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
    this.onStatus?.("disconnected");
  }

  leave() {
    logger.info("Collaboration leave requested", { category: "collaboration", roomId: this.roomId, clientId: this.clientId });
    if (this.joined) {
      this.flushPendingUpdates({ force: true });
      this.send({ type: "leave", roomId: this.roomId, clientId: this.clientId });
    }
    this.close();
  }

  disconnect() {
    logger.info("Collaboration end requested", { category: "collaboration", roomId: this.roomId, clientId: this.clientId });
    if (this.joined) {
      this.flushPendingUpdates({ force: true });
      this.send({ type: "terminate", roomId: this.roomId, clientId: this.clientId });
    }
    this.close();
  }

  requestEditAccess() {
    if (!this.joined || this.permission !== "viewer" || this.requestState === "pending") return false;
    const sent = this.send({ type: "permission:request", roomId: this.roomId, clientId: this.clientId });
    if (sent) {
      logger.info("Collaboration edit request sent", { category: "collaboration", roomId: this.roomId, clientId: this.clientId });
      this.requestState = "pending";
      this.onPermission?.({ permission: this.permission, requestState: this.requestState });
    }
    return sent;
  }

  decideEditRequest(participantId, decision) {
    if (!this.joined || this.role !== "host" || !participantId || !["approve", "deny"].includes(decision)) return false;
    logger.info("Collaboration edit request decided", { category: "collaboration", roomId: this.roomId, clientId: this.clientId, decision });
    return this.send({ type: "permission:decision", roomId: this.roomId, clientId: this.clientId, participantId, decision });
  }

  revokeEditAccess(participantId) {
    if (!this.joined || this.role !== "host" || !participantId || participantId === this.clientId) return false;
    logger.info("Collaboration edit access revoked", { category: "collaboration", roomId: this.roomId, clientId: this.clientId });
    return this.send({ type: "permission:revoke", roomId: this.roomId, clientId: this.clientId, participantId });
  }

  /** Out of the room, for as long as the session goes on. The server tells the others, and does not let this person back in. */
  removeParticipant(participantId) {
    if (!this.joined || this.role !== "host" || !participantId || participantId === this.clientId) return false;
    this.removedIds.add(participantId);
    logger.info("Collaboration participant removed", { category: "collaboration", roomId: this.roomId, clientId: this.clientId });
    return this.send({ type: "participant:remove", roomId: this.roomId, clientId: this.clientId, participantId });
  }

  sendChatMessage(text, audience = "everyone", recipientId = null) {
    if (!this.joined || !["everyone", "host"].includes(audience)) return false;
    const normalized = String(text || "").trim();
    if (!normalized || normalized.length > 4000) return false;
    return this.send({
      type: "chat:send",
      roomId: this.roomId,
      clientId: this.clientId,
      text: normalized,
      audience,
      ...(recipientId ? { recipientId } : {}),
    });
  }

  updateLocalAuthorship(elements) {
    let changed = false;
    for (const element of elements || []) {
      if (!element?.id) continue;
      const signature = elementSignature(element);
      if (this.lastElements.get(element.id) === signature) continue;
      const current = this.authorship.get(element.id);
      if (!current && !element.isDeleted) {
        this.authorship.set(element.id, { createdBy: this.clientId, lastModifiedBy: this.clientId });
        changed = true;
      } else if (current && current.lastModifiedBy !== this.clientId) {
        this.authorship.set(element.id, { ...current, lastModifiedBy: this.clientId });
        changed = true;
      }
    }
    if (changed) this.onAuthorship?.(Object.fromEntries(this.authorship));
  }

  updatePresence(patch = {}) {
    const next = normalizePresence({ ...this.localPresence, ...patch, participantId: this.clientId }, this.clientId);
    this.localPresence = next;
    if (!this.joined) return;
    const signature = [next.displayName, next.color, next.activity, next.selectedElementIds.join(",")].join("|");
    if (signature === this.lastPresenceSignature && !Object.prototype.hasOwnProperty.call(patch, "cursor")) return;
    this.lastPresenceSignature = signature;
    this.send({
      type: "presence:update",
      roomId: this.roomId,
      clientId: this.clientId,
      presence: {
        displayName: next.displayName,
        color: next.color,
        activity: next.activity,
        selectedElementIds: next.selectedElementIds,
        ...(next.cursor ? { cursor: next.cursor } : { cursor: null }),
      },
    });
  }

  /**
   * Everyone picks their own colour, and whoever came later makes way for someone who already had it. So a person has the
   * same colour on every screen, and no two people share one (until there are more people than colours).
   */
  keepOwnColor() {
    const me = this.presence.find((item) => item.participantId === this.clientId);
    if (!me || !this.joined) return;
    const others = this.presence.filter((item) => item !== me && item.status !== "disconnected");
    const isFirst = (item) => item.joinedAt < me.joinedAt || (item.joinedAt === me.joinedAt && item.participantId < me.participantId);
    if (!others.some((item) => item.color === this.localPresence.color && isFirst(item))) return;
    const free = PRESENCE_COLORS.find((color) => !others.some((item) => item.color === color));
    if (!free) return;
    this.color = free;
    this.updatePresence({ color: free });
    this.presence = this.presence.map((item) => (item === me ? { ...item, color: free } : item));
  }

  /** What is on this screen, for people who follow. Only the last one within the interval is sent. */
  updateView(view) {
    this.pendingView = view;
    if (this.viewTimer !== null || !view) return;
    this.viewTimer = setTimeout(() => {
      this.viewTimer = null;
      const next = this.pendingView;
      const signature = next && [next.x, next.y, next.width, next.height].join(",");
      if (!next || !this.joined || !this.isSharing() || signature === this.lastViewSignature) return;
      this.lastViewSignature = signature;
      this.send({ type: "presence:update", roomId: this.roomId, clientId: this.clientId, presence: { viewport: next } });
    }, VIEW_INTERVAL);
  }

  /** Called for every key typed in the chat; it ends by itself a moment after the last one. */
  setTyping(typing) {
    clearTimeout(this.typingTimer);
    if (typing) this.typingTimer = setTimeout(() => this.setTyping(false), TYPING_MS);
    if (typing === this.isTyping) return;
    this.isTyping = typing;
    if (this.joined) this.send({ type: "presence:update", roomId: this.roomId, clientId: this.clientId, presence: { typing } });
  }

  updateCursor(cursor) {
    if (cursor !== null && !this.isSharing()) return;
    if (cursor === null) {
      if (!this.pendingCursor && !this.localPresence.cursor) return;
      this.cancelPresenceCursor();
      this.localPresence = { ...this.localPresence, cursor: null };
      if (this.joined) this.send({ type: "presence:update", roomId: this.roomId, clientId: this.clientId, presence: { cursor: null } });
      return;
    }
    if (!cursor || !Number.isFinite(cursor.x) || !Number.isFinite(cursor.y)) return;
    this.pendingCursor = { x: cursor.x, y: cursor.y };
    const now = performance.now?.() ?? Date.now();
    const elapsed = now - this.lastCursorSentAt;
    if (elapsed >= PRESENCE_CURSOR_INTERVAL) {
      this.flushCursor();
      return;
    }
    if (this.cursorTimer === null) {
      this.cursorTimer = setTimeout(() => { this.cursorTimer = null; this.flushCursor(); }, PRESENCE_CURSOR_INTERVAL - elapsed);
    }
  }

  flushCursor() {
    if (!this.pendingCursor || !this.joined) return;
    const cursor = this.pendingCursor;
    this.pendingCursor = null;
    this.lastCursorSentAt = performance.now?.() ?? Date.now();
    this.localPresence = { ...this.localPresence, cursor };
    this.send({ type: "presence:update", roomId: this.roomId, clientId: this.clientId, presence: { cursor } });
  }

  cancelPresenceCursor() {
    if (this.cursorTimer !== null) clearTimeout(this.cursorTimer);
    this.cursorTimer = null;
    this.pendingCursor = null;
  }

  clearJoinAckTimeout() {
    if (this.joinAckTimeout) {
      clearTimeout(this.joinAckTimeout);
      this.joinAckTimeout = null;
    }
  }

  startJoinAckTimeout(socket) {
    this.clearJoinAckTimeout();
    this.joinSentAt = Date.now();
    this.joinAckTimeout = setTimeout(() => {
      this.joinAckTimeout = null;
      if (this.closed || this.socket !== socket || this.joined || socket.readyState !== WebSocket.OPEN) return;
      const elapsedMs = Date.now() - this.joinSentAt;
      const message = `The collaboration server did not acknowledge the join request within ${Math.round(JOIN_ACK_TIMEOUT_MS / 1000)} seconds. Sketchizi will retry; if this continues, check the connection and server status.`;
      logger.warn("Collaboration join acknowledgement timed out", {
        category: "collaboration",
        roomId: this.roomId,
        clientId: this.clientId,
        elapsedMs,
        reconnectAttempt: this.reconnectAttempt,
      });
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.join.acknowledgementTimeout", {
        roomRef: syncDiagnosticRef(this.roomId),
        clientRef: syncDiagnosticRef(this.clientId),
        elapsedMs,
        reconnectAttempt: this.reconnectAttempt,
      });
      this.onError?.(message);
      // Close only this unjoined socket. The normal close handler schedules the
      // existing bounded-backoff retry without changing the room identity.
      if (this.socket === socket && socket.readyState === WebSocket.OPEN) {
        socket.close(1011, "Join acknowledgement timeout");
      }
    }, JOIN_ACK_TIMEOUT_MS);
  }

  openSocket() {
    if (this.closed) return;
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    let wsUrl;
    try {
      wsUrl = resolveCollaborationWebSocketUrl(import.meta.env.VITE_COLLAB_WS_URL, window.location);
    } catch (error) {
      this.fail(error?.message || "The collaboration WebSocket endpoint is not configured correctly.");
      return;
    }
    this.onStatus?.("connecting");
    logger.debug("Collaboration socket connecting", { category: "collaboration", roomId: this.roomId, clientId: this.clientId });
    if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.websocket.connecting", {
      roomRef: syncDiagnosticRef(this.roomId),
      clientRef: syncDiagnosticRef(this.clientId),
      reconnectAttempt: this.reconnectAttempt,
      urlProtocol: wsUrl.startsWith("wss:") ? "wss" : "ws",
    });

    let socket;
    try {
      socket = new WebSocket(wsUrl);
    } catch (error) {
      this.fail("The collaboration WebSocket URL could not be opened. Check VITE_COLLAB_WS_URL and use a valid wss:// endpoint ending in /collaboration.");
      logger.error("Collaboration WebSocket constructor failed", error, { category: "collaboration", roomId: this.roomId });
      return;
    }
    this.socket = socket;
    let socketOpenedAt = null;

    socket.onopen = async () => {
      socketOpenedAt = Date.now();
      // A successful TCP/WebSocket handshake is not a successful collaboration
      // reconnect. Keep the retry count until the server acknowledges `joined`,
      // otherwise a socket that repeatedly opens but never joins retries forever
      // at the shortest delay.
      const isReconnect = this.reconnectAttempt > 0;
      logger.info("Collaboration WebSocket handshake completed", { category: "collaboration", roomId: this.roomId, clientId: this.clientId, reconnect: isReconnect });
      this.onSocketOpen?.({ reconnect: isReconnect, openedAt: socketOpenedAt });
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.websocket.open", {
        roomRef: syncDiagnosticRef(this.roomId),
        clientRef: syncDiagnosticRef(this.clientId),
        hasInitialized: this.hasInitialized,
      });
      if (isReconnect && this.hostAuthorizationTokenProvider) {
        let refreshTimeoutId;
        try {
          const refreshed = await Promise.race([
            Promise.resolve().then(() => this.hostAuthorizationTokenProvider()),
            new Promise((_, reject) => {
              refreshTimeoutId = setTimeout(
                () => reject(new Error("Host authorization refresh timed out")),
                HOST_AUTH_REFRESH_TIMEOUT_MS,
              );
            }),
          ]);
          if (this.closed || this.socket !== socket || socket.readyState !== WebSocket.OPEN) return;
          if (!refreshed || typeof refreshed.token !== "string" || !refreshed.token) {
            throw new Error("Host authorization refresh returned no token");
          }
          this.hostAuthorizationToken = refreshed.token;
          if (typeof refreshed.name === "string" && refreshed.name.trim()) this.displayName = refreshed.name;
        } catch (error) {
          logger.warn("Collaboration host authorization refresh failed", {
            category: "collaboration",
            roomId: this.roomId,
            clientId: this.clientId,
            reason: error?.message === "Host authorization refresh timed out" ? "timeout" : "request-failed",
          });
          this.fail(error?.message === "Host authorization refresh timed out"
            ? "Reconnecting as host took too long to verify your sign-in. Sketchizi will retry automatically."
            : "Your sign-in session could not be verified to reconnect as host. Sketchizi will retry; if this continues, sign in again.");
          // Force this unjoined socket through the existing bounded-backoff
          // reconnect path instead of leaving it open without a join message.
          if (this.socket === socket && socket.readyState === WebSocket.OPEN) {
            socket.close(1011, "Host authorization refresh failed");
          }
          return;
        } finally {
          if (refreshTimeoutId) clearTimeout(refreshTimeoutId);
        }
      }
      if (this.closed || this.socket !== socket || socket.readyState !== WebSocket.OPEN) return;
      const snapshotStartedAt = Date.now();
      const snapshot = this.snapshot();
      const snapshotPreparedAt = Date.now();
      logger.info("Collaboration initial snapshot prepared", {
        category: "collaboration",
        roomId: this.roomId,
        clientId: this.clientId,
        elementCount: snapshot.elements.length,
        fileCount: Object.keys(snapshot.files).length,
        snapshotPreparationMs: snapshotPreparedAt - snapshotStartedAt,
        elapsedSinceSocketOpenMs: socketOpenedAt === null ? null : snapshotPreparedAt - socketOpenedAt,
      });
      const joinMessage = {
        type: "join",
        roomId: this.roomId,
        clientId: this.clientId,
        sessionName: this.sessionName,
        hostAuthorizationToken: this.hostAuthorizationToken,
        snapshot,
        presence: { displayName: this.displayName, color: this.color, typing: false },
      };
      logger.info("Collaboration join message sending", {
        category: "collaboration",
        roomId: this.roomId,
        clientId: this.clientId,
        hostCredentialPresent: Boolean(this.hostAuthorizationToken),
        sessionNamePresent: Boolean(this.sessionName.trim()),
        elementCount: snapshot.elements.length,
        fileCount: Object.keys(snapshot.files).length,
      });
      const joinSendStartedAt = Date.now();
      const joinSent = this.send(joinMessage);
      logger.info("Collaboration join message send completed", {
        category: "collaboration",
        roomId: this.roomId,
        clientId: this.clientId,
        acceptedByBrowserSocket: joinSent,
        sendCallDurationMs: Date.now() - joinSendStartedAt,
        elapsedSinceSocketOpenMs: socketOpenedAt === null ? null : Date.now() - socketOpenedAt,
        elementCount: snapshot.elements.length,
        fileCount: Object.keys(snapshot.files).length,
      });
      if (joinSent) {
        this.startJoinAckTimeout(socket);
        this.onJoinSent?.({ sentAt: Date.now(), elapsedSinceSocketOpenMs: socketOpenedAt === null ? null : Date.now() - socketOpenedAt });
      }
    };

    socket.onmessage = (event) => {
      const diagnosticsEnabled = syncDiagnosticsEnabled();
      const receivedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
      if (typeof event.data !== "string" || event.data.length > MAX_MESSAGE_BYTES) {
        if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.websocket.messageRejected", {
          roomRef: syncDiagnosticRef(this.roomId),
          reason: typeof event.data !== "string" ? "non-text" : "message-too-large",
          payloadLength: typeof event.data === "string" ? event.data.length : null,
        });
        this.fail("The collaboration server sent an invalid message.");
        return;
      }
      let message;
      const parseStartedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
      try {
        message = JSON.parse(event.data);
      } catch {
        if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.websocket.messageRejected", {
          roomRef: syncDiagnosticRef(this.roomId),
          reason: "malformed-json",
          payloadBytes: diagnosticsEnabled ? syncUtf8ByteLength(event.data) : null,
        });
        this.fail("The collaboration server sent malformed data.");
        return;
      }
      if (diagnosticsEnabled) recordSyncDiagnostic("client.websocket.messageReceived", {
        roomRef: syncDiagnosticRef(this.roomId),
        clientRef: syncDiagnosticRef(this.clientId),
        ...summarizeSyncMessage(message),
        payloadBytes: syncUtf8ByteLength(event.data),
        parseDurationMs: Math.max(0, syncDiagnosticNow() - parseStartedAt),
      });
      const handleStartedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
      this.handleMessage(message);
      if (diagnosticsEnabled) recordSyncDiagnostic("client.websocket.messageHandled", {
        roomRef: syncDiagnosticRef(this.roomId),
        messageType: message?.type || "unknown",
        durationMs: Math.max(0, syncDiagnosticNow() - handleStartedAt),
        receiveToHandledMs: Math.max(0, syncDiagnosticNow() - receivedAt),
      });
    };

    socket.onerror = (error) => {
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.websocket.error", {
        roomRef: syncDiagnosticRef(this.roomId),
        clientRef: syncDiagnosticRef(this.clientId),
        errorName: error?.type || error?.name || "WebSocketError",
        readyState: socket.readyState,
        bufferedAmount: socket.bufferedAmount,
      });
      logger.error("Collaboration socket error", error, { category: "collaboration", roomId: this.roomId });
      if (!this.closed) this.onStatus?.("reconnecting");
    };

    socket.onclose = (event) => {
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.websocket.closed", {
        roomRef: syncDiagnosticRef(this.roomId),
        clientRef: syncDiagnosticRef(this.clientId),
        intentional: this.closed,
        closeCode: event?.code ?? null,
        readyState: socket.readyState,
        pendingElementCount: this.pendingElements.size,
        pendingFileCount: this.pendingFiles.size,
      });
      logger.info("Collaboration WebSocket closed", {
        category: "collaboration",
        roomId: this.roomId,
        clientId: this.clientId,
        intentional: this.closed,
        closeCode: event?.code ?? null,
        closeReason: String(event?.reason || "").slice(0, 160),
        wasJoined: this.joined,
        wasClean: Boolean(event?.wasClean),
      });
      this.clearJoinAckTimeout();
      this.joined = false;
      this.socket = null;
      if (!this.closed && event?.code === REPLACED_ELSEWHERE_CODE) {
        // Reconnecting would throw the other window out in turn, and the two would go on like that.
        this.close();
        this.onSessionEnded?.("You opened this session in another window. It goes on there.");
        return;
      }
      if (!this.closed) {
        this.presence = this.presence.map((participant) => participant.participantId === this.clientId ? { ...participant, status: "reconnecting" } : participant);
        this.onPresence?.(this.presence);
        this.onStatus?.("reconnecting");
        this.scheduleReconnect();
      }
    };
  }

  scheduleReconnect() {
    if (this.reconnectTimer || this.closed) return;
    const delay = Math.min(1000 * (2 ** this.reconnectAttempt), 10000);
    if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.websocket.reconnectScheduled", {
      roomRef: syncDiagnosticRef(this.roomId),
      clientRef: syncDiagnosticRef(this.clientId),
      delayMs: delay,
      reconnectAttempt: this.reconnectAttempt,
    });
    logger.debug("Collaboration reconnect scheduled", { category: "collaboration", roomId: this.roomId, delayMs: delay });
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  fail(message) {
    logger.error("Collaboration error", message, { category: "collaboration", roomId: this.roomId });
    this.onError?.(message);
  }

  send(message) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.sendSkipped", {
        roomRef: syncDiagnosticRef(this.roomId),
        messageType: message?.type || "unknown",
        reason: "socket-not-open",
        readyState: this.socket?.readyState ?? null,
      });
      return false;
    }
    const diagnosticsEnabled = syncDiagnosticsEnabled();
    const serializeStartedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    const wallClockSerializeStartedAt = Date.now();
    const payload = JSON.stringify(message);
    if (message?.type === "join") {
      logger.info("Collaboration join payload serialized", {
        category: "collaboration",
        roomId: this.roomId,
        clientId: this.clientId,
        payloadCharacters: payload.length,
        payloadBytes: syncUtf8ByteLength(payload),
        elementCount: Array.isArray(message.snapshot?.elements) ? message.snapshot.elements.length : 0,
        fileCount: message.snapshot?.files && typeof message.snapshot.files === "object" ? Object.keys(message.snapshot.files).length : 0,
        serializationDurationMs: Date.now() - wallClockSerializeStartedAt,
      });
    }
    if (diagnosticsEnabled) recordSyncDiagnostic("client.serialization.completed", {
      roomRef: syncDiagnosticRef(this.roomId),
      clientRef: syncDiagnosticRef(this.clientId),
      ...summarizeSyncMessage(message),
      payloadBytes: syncUtf8ByteLength(payload),
      serializationDurationMs: Math.max(0, syncDiagnosticNow() - serializeStartedAt),
      readyState: this.socket.readyState,
      bufferedAmountBefore: this.socket.bufferedAmount,
    });
    if (payload.length > MAX_MESSAGE_BYTES) {
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.sendRejected", {
        roomRef: syncDiagnosticRef(this.roomId),
        messageType: message?.type || "unknown",
        reason: "message-too-large",
        payloadLength: payload.length,
      });
      this.fail("This collaboration update is too large.");
      return false;
    }
    const sendStartedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    try {
      this.socket.send(payload);
      return true;
    } finally {
      if (diagnosticsEnabled) recordSyncDiagnostic("client.websocket.sendCompleted", {
        roomRef: syncDiagnosticRef(this.roomId),
        messageType: message?.type || "unknown",
        payloadBytes: syncUtf8ByteLength(payload),
        sendCallDurationMs: Math.max(0, syncDiagnosticNow() - sendStartedAt),
        bufferedAmountAfter: this.socket?.bufferedAmount ?? null,
      });
    }
  }

  cancelBackpressureRetry() {
    if (this.backpressureTimer !== null) clearTimeout(this.backpressureTimer);
    this.backpressureTimer = null;
  }

  scheduleBackpressureRetry() {
    if (this.backpressureTimer !== null || this.closed) return;
    if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.backpressure.retryScheduled", {
      roomRef: syncDiagnosticRef(this.roomId),
      delayMs: COLLAB_BACKPRESSURE_RETRY_MS,
      pendingElementCount: this.pendingElements.size,
      pendingFileCount: this.pendingFiles.size,
      bufferedAmount: this.socket?.bufferedAmount ?? null,
    });
    this.backpressureTimer = setTimeout(() => {
      this.backpressureTimer = null;
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.backpressure.retryFired", {
        roomRef: syncDiagnosticRef(this.roomId),
        pendingElementCount: this.pendingElements.size,
        pendingFileCount: this.pendingFiles.size,
        bufferedAmount: this.socket?.bufferedAmount ?? null,
      });
      this.flushPendingUpdates();
    }, COLLAB_BACKPRESSURE_RETRY_MS);
  }

  sendSceneUpdate(message, { force = false } = {}) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.sceneUpdateSendSkipped", {
        roomRef: syncDiagnosticRef(this.roomId),
        reason: "socket-not-open",
        readyState: this.socket?.readyState ?? null,
        force,
      });
      return false;
    }
    const diagnosticsEnabled = syncDiagnosticsEnabled();
    const serializeStartedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    const payload = JSON.stringify(message);
    const payloadBytes = diagnosticsEnabled ? syncUtf8ByteLength(payload) : null;
    if (diagnosticsEnabled) recordSyncDiagnostic("client.sceneUpdateSerialized", {
      roomRef: syncDiagnosticRef(this.roomId),
      clientRef: syncDiagnosticRef(this.clientId),
      ...summarizeSyncMessage(message),
      payloadBytes,
      serializationDurationMs: Math.max(0, syncDiagnosticNow() - serializeStartedAt),
      bufferedAmount: this.socket.bufferedAmount,
      force,
    });
    if (payload.length > MAX_MESSAGE_BYTES) {
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.sceneUpdateSendRejected", {
        roomRef: syncDiagnosticRef(this.roomId),
        reason: "message-too-large",
        payloadLength: payload.length,
        payloadBytes,
      });
      this.fail("This collaboration update is too large.");
      return false;
    }
    if (!force && this.socket.bufferedAmount > COLLAB_BACKPRESSURE_HIGH_WATER_MARK) {
      if (diagnosticsEnabled && this.syncDiagnosticDeferredAt === null) this.syncDiagnosticDeferredAt = syncDiagnosticNow();
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.sceneUpdateDeferred", {
        roomRef: syncDiagnosticRef(this.roomId),
        pendingElementCount: this.pendingElements.size,
        pendingFileCount: this.pendingFiles.size,
        payloadBytes,
        bufferedAmount: this.socket.bufferedAmount,
        highWaterMarkBytes: COLLAB_BACKPRESSURE_HIGH_WATER_MARK,
        force,
      });
      this.scheduleBackpressureRetry();
      return false;
    }
    const sendStartedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    try {
      this.socket.send(payload);
      if (diagnosticsEnabled) {
        const deferredDurationMs = this.syncDiagnosticDeferredAt === null ? null : Math.max(0, syncDiagnosticNow() - this.syncDiagnosticDeferredAt);
        this.syncDiagnosticDeferredAt = null;
        if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.sceneUpdateSent", {
          roomRef: syncDiagnosticRef(this.roomId),
          ...summarizeSyncMessage(message),
          payloadBytes,
          sendCallDurationMs: Math.max(0, syncDiagnosticNow() - sendStartedAt),
          bufferedAmountAfter: this.socket.bufferedAmount,
          deferredDurationMs,
          force,
        });
      }
      return true;
    } catch (error) {
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.sceneUpdateSendError", {
        roomRef: syncDiagnosticRef(this.roomId),
        errorName: error?.name || "Error",
        payloadBytes,
        bufferedAmount: this.socket?.bufferedAmount ?? null,
      });
      throw error;
    }
  }

  snapshot() {
    const diagnosticsEnabled = syncDiagnosticsEnabled();
    const startedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    const scene = this.getScene?.() || {
      elements: this.api.getSceneElementsIncludingDeleted?.() || this.api.getSceneElements(),
      files: this.api.getFiles?.() || {},
    };
    const elements = scene.elements || [];
    const allFiles = normalizeCollaborationFiles(scene.files || {});

    // Excalidraw's file registry can retain image data that is no longer used
    // by the current scene. Sending that entire registry makes even an empty
    // canvas produce an unexpectedly large initial join payload. Only include
    // files referenced by scene elements; retain deleted elements' file refs
    // as well so the snapshot remains consistent with the scene tombstones.
    const referencedFileIds = new Set(
      (elements || [])
        .map((element) => element?.fileId)
        .filter((fileId) => typeof fileId === "string" && fileId.length > 0),
    );
    const files = Object.create(null);
    for (const [registryKey, file] of Object.entries(allFiles)) {
      const fileId = typeof file?.id === "string" && file.id.length > 0 ? file.id : registryKey;
      if (referencedFileIds.has(fileId) || referencedFileIds.has(registryKey)) files[registryKey] = file;
    }
    this.remember(elements, files);
    if (diagnosticsEnabled) recordSyncDiagnostic("client.snapshot.created", {
      roomRef: syncDiagnosticRef(this.roomId),
      clientRef: syncDiagnosticRef(this.clientId),
      elementCount: elements.length,
      fileCount: Object.keys(files).length,
      deletedCount: summarizeSyncRecords(elements).deletedCount,
      durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
    });
    return { elements, files };
  }

  remember(elements, files) {
    const diagnosticsEnabled = syncDiagnosticsEnabled();
    const startedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    const normalizedFiles = normalizeCollaborationFiles(files || {});
    this.lastElements = new Map((elements || []).map((element) => [element.id, elementSignature(element)]));
    this.lastFiles = new Map(Object.entries(normalizedFiles).map(([id, file]) => [id, fileSignature(file)]));
    if (diagnosticsEnabled) recordSyncDiagnostic("client.baseline.remembered", {
      roomRef: syncDiagnosticRef(this.roomId),
      elementCount: (elements || []).length,
      fileCount: Object.keys(files || {}).length,
      durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
    });
  }

  /**
   * After someone else's change went into the scene: that change is known, and whatever else differs from what was last
   * sent or received is still ours to send (an edit made in the same moment, or a position on top that two people took).
   */
  syncAfterRemoteChange(elements, files, scene) {
    this.noteRemoteScene(elements, files);
    this.pendingElements.clear(); // found again below, unless the other change replaced it
    this.broadcastLocalChange(scene?.elements || [], scene?.files || {}, null, { scene: true });
  }

  schedulePendingFlush() {
    if (this.flushFrame !== null) {
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.flushSchedule.coalesced", {
        roomRef: syncDiagnosticRef(this.roomId),
        pendingElementCount: this.pendingElements.size,
        pendingFileCount: this.pendingFiles.size,
      });
      return;
    }
    if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.flushSchedule.created", {
      roomRef: syncDiagnosticRef(this.roomId),
      pendingElementCount: this.pendingElements.size,
      pendingFileCount: this.pendingFiles.size,
      schedulingMethod: typeof requestAnimationFrame === "function" ? "requestAnimationFrame" : "setTimeout-16ms",
    });
    const flush = () => {
      this.flushFrame = null;
      this.flushPendingUpdates();
    };
    // A hidden page gets no animation frames, and its last edits should not wait until it is looked at again.
    if (typeof requestAnimationFrame === "function" && !(typeof document !== "undefined" && document.hidden)) {
      this.flushFrame = requestAnimationFrame(flush);
    } else {
      this.flushFrame = setTimeout(flush, 16);
    }
  }

  cancelPendingFlush() {
    if (this.flushFrame === null) return;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(this.flushFrame);
    else clearTimeout(this.flushFrame);
    this.flushFrame = null;
  }

  flushPendingUpdates({ force = false } = {}) {
    const diagnosticsEnabled = syncDiagnosticsEnabled();
    const startedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    const pendingElementsBefore = this.pendingElements.size;
    const pendingFilesBefore = this.pendingFiles.size;
    if (!pendingElementsBefore && !pendingFilesBefore) return true;
    if (diagnosticsEnabled) recordSyncDiagnostic("client.flush.started", {
      roomRef: syncDiagnosticRef(this.roomId),
      pendingElementsBefore,
      pendingFilesBefore,
      force,
      joined: this.joined,
      readyState: this.socket?.readyState ?? null,
      bufferedAmount: this.socket?.bufferedAmount ?? null,
    });
    if (!this.joined || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      if (diagnosticsEnabled) recordSyncDiagnostic("client.flush.deferred", {
        roomRef: syncDiagnosticRef(this.roomId),
        reason: "not-joined-or-socket-not-open",
        durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
      });
      return false;
    }
    if (!force && this.socket.bufferedAmount > COLLAB_BACKPRESSURE_HIGH_WATER_MARK) {
      if (diagnosticsEnabled && this.syncDiagnosticDeferredAt === null) this.syncDiagnosticDeferredAt = syncDiagnosticNow();
      if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.flush.deferred", {
        roomRef: syncDiagnosticRef(this.roomId),
        reason: "backpressure-high-water-mark",
        pendingElementsBefore,
        pendingFilesBefore,
        bufferedAmount: this.socket.bufferedAmount,
        highWaterMarkBytes: COLLAB_BACKPRESSURE_HIGH_WATER_MARK,
        durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
      });
      this.scheduleBackpressureRetry();
      return false;
    }

    const changedElements = [];
    let transientCreatedThenDeleted = 0;
    let unchangedElements = 0;
    for (const element of this.pendingElements.values()) {
      const signature = elementSignature(element);
      const baseline = this.lastElements.get(element.id);

      // If an element was created and deleted before the next animation frame,
      // the remote side never needed to see it. Existing elements still send
      // their deletion normally because their baseline signature is present.
      if (baseline === undefined && element.isDeleted) {
        transientCreatedThenDeleted += 1;
        continue;
      }
      if (baseline !== signature) changedElements.push(element);
      else unchangedElements += 1;
    }

    const changedFiles = [];
    let unchangedFiles = 0;
    // Update messages carry files as an array, so the registry key is lost.
    // Normalize again at the serialization boundary to guarantee every file
    // has an own, enumerable ID even if a prior source record used a getter.
    for (const [registryKey, file] of this.pendingFiles.entries()) {
      const normalizedRecords = normalizeCollaborationFiles({ [registryKey]: file });
      for (const normalizedFile of Object.values(normalizedRecords)) {
        if (this.lastFiles.get(normalizedFile.id) !== fileSignature(normalizedFile)) changedFiles.push(normalizedFile);
        else unchangedFiles += 1;
      }
    }

    if (!changedElements.length && !changedFiles.length) {
      this.pendingElements.clear();
      this.pendingFiles.clear();
      if (diagnosticsEnabled) recordSyncDiagnostic("client.flush.completed", {
        roomRef: syncDiagnosticRef(this.roomId),
        outcome: "no-changes",
        pendingElementsBefore,
        pendingFilesBefore,
        changedElementCount: 0,
        changedFileCount: 0,
        unchangedElements,
        unchangedFiles,
        transientCreatedThenDeleted,
        pendingElementsAfter: 0,
        pendingFilesAfter: 0,
        durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
      });
      return true;
    }

    const updateMessage = {
      type: "update",
      roomId: this.roomId,
      clientId: this.clientId,
      elements: changedElements,
      files: changedFiles,
    };
    const sent = this.sendSceneUpdate(updateMessage, { force });
    if (!sent) {
      if (diagnosticsEnabled) recordSyncDiagnostic("client.flush.completed", {
        roomRef: syncDiagnosticRef(this.roomId),
        outcome: "deferred-or-rejected",
        pendingElementsBefore,
        pendingFilesBefore,
        changedElementCount: changedElements.length,
        changedFileCount: changedFiles.length,
        transientCreatedThenDeleted,
        pendingElementsAfter: this.pendingElements.size,
        pendingFilesAfter: this.pendingFiles.size,
        durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
      });
      return false;
    }

    for (const element of changedElements) this.lastElements.set(element.id, elementSignature(element));
    for (const file of changedFiles) this.lastFiles.set(file.id, fileSignature(file));
    this.pendingElements.clear();
    this.pendingFiles.clear();
    if (diagnosticsEnabled) recordSyncDiagnostic("client.flush.completed", {
      roomRef: syncDiagnosticRef(this.roomId),
      outcome: "sent",
      pendingElementsBefore,
      pendingFilesBefore,
      changedElementCount: changedElements.length,
      changedDeletedElementCount: changedElements.filter((element) => element.isDeleted).length,
      changedFileCount: changedFiles.length,
      unchangedElements,
      unchangedFiles,
      transientCreatedThenDeleted,
      pendingElementsAfter: this.pendingElements.size,
      pendingFilesAfter: this.pendingFiles.size,
      durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
    });
    return true;
  }

  /** The room's elements as the server or another person just sent them: known, so not sent back. */
  noteRemoteScene(elements, files) {
    for (const element of elements || []) this.lastElements.set(element.id, elementSignature(element));
    for (const [id, file] of Object.entries(normalizeCollaborationFiles(files || {}))) this.lastFiles.set(id, fileSignature(file));
  }

  /** After (re)joining: whatever this side has that the server's copy lacks was never delivered, so send it now. */
  syncAfterJoin(serverElements, serverFiles, scene) {
    this.remember(serverElements, serverFiles);
    this.broadcastLocalChange(scene?.elements || [], scene?.files || {}, null, { scene: true });
  }

  /** Allowed to edit (again, after the server restarted): what was drawn here while it could not be sent goes out now. */
  changePermission(permission) {
    const couldEdit = ["host", "editor"].includes(this.permission);
    this.permission = permission || this.permission;
    if (couldEdit || this.permission !== "editor") return;
    const scene = this.getScene?.();
    if (scene) this.broadcastLocalChange(scene.elements || [], scene.files || {}, null, { scene: true });
  }

  cancelLiveChange() {
    if (this.liveTimer !== null) clearTimeout(this.liveTimer);
    this.liveTimer = null;
    this.liveElements = null;
  }

  /**
   * Shares a gesture while it is still going on: a shape being moved or pulled out, typing. It costs the person drawing
   * next to nothing; the full change (with images) still goes out through broadcastLocalChange at the end.
   */
  shareLiveChange(elements, appState = null) {
    if (!this.joined || !["host", "editor"].includes(this.permission) || !this.isSharing()) return;
    this.liveElements = elements || [];
    if (this.liveTimer !== null) return;
    const now = performance.now?.() ?? Date.now();
    this.liveTimer = setTimeout(() => {
      const latest = this.liveElements || [];
      this.liveTimer = null;
      this.liveElements = null;
      this.lastLiveAt = performance.now?.() ?? Date.now();
      let changed = false;
      for (const element of latest) {
        if (this.lastElements.get(element.id) === elementSignature(element)) continue;
        this.pendingElements.set(element.id, element);
        changed = true;
      }
      if (!changed) return;
      this.setActivity(appState?.newElement ? "drawing" : "editing/moving");
      this.flushPendingUpdates();
    }, Math.max(0, this.lastLiveAt + LIVE_CHANGE_INTERVAL - now));
  }

  /** A pen stroke still being drawn; `make` builds it, only when it is time to send it again. Returns the element sent. */
  shareLiveStroke(pointCount, make) {
    if (!this.joined || !["host", "editor"].includes(this.permission) || !this.isSharing()) return null;
    const now = performance.now?.() ?? Date.now();
    if (now - this.lastStrokeAt < Math.max(LIVE_STROKE_INTERVAL, pointCount * LIVE_STROKE_MS_PER_POINT)) return null;
    this.lastStrokeAt = now;
    const element = make();
    if (!element) return null;
    this.pendingElements.set(element.id, element);
    this.setActivity("drawing");
    this.flushPendingUpdates();
    return element;
  }

  setSelection(selectedElementIds) {
    if (!this.isSharing()) return;
    const next = Array.isArray(selectedElementIds) ? selectedElementIds.filter((id) => typeof id === "string").sort() : [];
    if (next.join(",") === this.localPresence.selectedElementIds.join(",")) return;
    this.updatePresence({ selectedElementIds: next });
  }

  setActivity(activity) {
    const normalized = ["idle", "drawing", "editing/moving"].includes(activity) ? activity : "idle";
    this.updatePresence({ activity: normalized });
    if (this.activityTimer) clearTimeout(this.activityTimer);
    if (normalized !== "idle") {
      this.activityTimer = setTimeout(() => {
        this.activityTimer = null;
        this.updatePresence({ activity: "idle" });
      }, 650);
    }
  }

  broadcastLocalChange(elements, files, appState = null, { scene = false } = {}) {
    if (!this.joined || !["host", "editor"].includes(this.permission)) return;
    if (!scene && !this.isSharing()) return;
    this.cancelLiveChange();
    const diagnosticsEnabled = syncDiagnosticsEnabled();
    const startedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    const elementList = elements || [];
    const normalizedFiles = normalizeCollaborationFiles(files || {});
    const fileEntries = Object.entries(normalizedFiles);
    let changedElement = false;
    let changedElementCount = 0;
    let coalescedElementCount = 0;
    let changedDeletedElementCount = 0;
    let changedFileCount = 0;
    let coalescedFileCount = 0;
    measureSyncDiagnostic("client.localAuthorshipUpdate", { elementCount: elementList.length }, () => this.updateLocalAuthorship(elementList));

    for (const element of elementList) {
      const signature = elementSignature(element);
      if (this.lastElements.get(element.id) !== signature) {
        if (diagnosticsEnabled && this.pendingElements.has(element.id)) coalescedElementCount += 1;
        this.pendingElements.set(element.id, element);
        changedElement = true;
        changedElementCount += 1;
        if (element.isDeleted) changedDeletedElementCount += 1;
      }
    }
    if (changedElement && !scene) this.setActivity(appState?.selectedElementsAreBeingDragged || appState?.isResizing || appState?.isRotating || appState?.editingTextElement ? "editing/moving" : "drawing");

    for (const [id, file] of fileEntries) {
      if (this.lastFiles.get(id) !== fileSignature(file)) {
        if (diagnosticsEnabled && this.pendingFiles.has(id)) coalescedFileCount += 1;
        this.pendingFiles.set(id, file);
        changedFileCount += 1;
      }
    }

    this.schedulePendingFlush();
    if (diagnosticsEnabled) recordSyncDiagnostic("client.localChange.detected", {
      roomRef: syncDiagnosticRef(this.roomId),
      clientRef: syncDiagnosticRef(this.clientId),
      elementsExamined: elementList.length,
      filesExamined: fileEntries.length,
      changedElementCount,
      changedDeletedElementCount,
      changedFileCount,
      coalescedElementCount,
      coalescedFileCount,
      pendingElementsAfter: this.pendingElements.size,
      pendingFilesAfter: this.pendingFiles.size,
      durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
    });
  }

  handleMessage(message) {
    if (!message || typeof message !== "object") return;

    // Join rejection messages are intentionally allowed to omit roomId (for
    // example, when the server cannot validate the requested room). Process
    // errors before the room-scoped-message guard so clients see the server's
    // concrete rejection instead of falling through to the creation timeout.
    if (message.type === "error") {
      if (message.roomId && message.roomId !== this.roomId) return;
      this.clearJoinAckTimeout();
      const reason = typeof message.message === "string" && message.message.trim()
        ? message.message.trim().slice(0, 300)
        : "The collaboration server rejected the request.";
      logger.error("Collaboration server rejected request", reason, {
        category: "collaboration",
        roomId: this.roomId,
        clientId: this.clientId,
        errorCode: typeof message.code === "string" ? message.code : "SERVER_REJECTED",
        phase: typeof message.phase === "string" ? message.phase : "unknown",
      });
      this.fail(reason);
      return;
    }
    if (message.roomId !== this.roomId) return;

    switch (message.type) {
      case "joined": {
        this.clearJoinAckTimeout();
        const joinAcknowledgedAt = Date.now();
        const joinAckDurationMs = this.joinSentAt === null ? null : Math.max(0, joinAcknowledgedAt - this.joinSentAt);
        const diagnosticsEnabled = syncDiagnosticsEnabled();
        const snapshotKind = this.hasInitialized ? "reconnect" : "initial";
        if (diagnosticsEnabled) recordSyncDiagnostic("client.joined.snapshotReceived", {
          roomRef: syncDiagnosticRef(this.roomId),
          clientRef: syncDiagnosticRef(this.clientId),
          snapshotKind,
          elementCount: Array.isArray(message.elements) ? message.elements.length : 0,
          fileCount: message.files && typeof message.files === "object" ? Object.keys(message.files).length : 0,
          participantCount: Array.isArray(message.participants) ? message.participants.length : 0,
          authorshipCount: message.authorship && typeof message.authorship === "object" ? Object.keys(message.authorship).length : 0,
          chatHistoryCount: Array.isArray(message.chatHistory) ? message.chatHistory.length : 0,
          deletedElementCount: Array.isArray(message.elements) ? summarizeSyncRecords(message.elements).deletedCount : 0,
        });
        this.joined = true;
        // Reset backoff only after the collaboration protocol completes the join.
        this.reconnectAttempt = 0;
        this.role = message.role === "host" ? "host" : "joinee";
        this.permission = message.permission === "host" ? "host" : message.permission === "editor" ? "editor" : "viewer";
        this.requestState = ["none", "pending", "approved", "denied"].includes(message.requestState) ? message.requestState : "none";
        logger.info("Collaboration join acknowledged by server", { category: "collaboration", roomId: this.roomId, clientId: this.clientId, role: this.role, permission: this.permission, joinAckDurationMs });
        if (diagnosticsEnabled) recordSyncDiagnostic("client.join.acknowledged", {
          roomRef: syncDiagnosticRef(this.roomId),
          clientRef: syncDiagnosticRef(this.clientId),
          joinAckDurationMs,
          reconnect: snapshotKind === "reconnect",
        });
        this.onRole?.(this.role);
        this.onPermission?.({ permission: this.permission, requestState: this.requestState });
        this.onSessionInfo?.({
          name: typeof message.name === "string" ? message.name : "",
          roomId: message.roomId,
        });
        this.authorship = new Map(Object.entries(message.authorship || {}).filter(([id, value]) => value && typeof value === "object"));
        this.onAuthorship?.(Object.fromEntries(this.authorship));
        this.presence = Array.isArray(message.participants) ? message.participants.map((item) => normalizePresence(item, item?.participantId)) : [];
        if (!this.presence.some((item) => item.participantId === this.clientId)) this.presence.push(this.localPresence);
        this.localPresence = this.presence.find((item) => item.participantId === this.clientId) || this.localPresence;
        this.lastPresenceSignature = [this.localPresence.displayName, this.localPresence.color, this.localPresence.activity, this.localPresence.selectedElementIds.join(",")].join("|");
        this.lastViewSignature = "";
        this.isTyping = false;
        this.keepOwnColor();
        this.onPresence?.(this.presence);
        this.onStatus?.("connected");
        this.onChatHistory?.(Array.isArray(message.chatHistory) ? message.chatHistory : []);
        if (Array.isArray(message.elements)) {
          const stateStartedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
          this.onState?.({
            kind: snapshotKind,
            elements: message.elements,
            files: message.files && typeof message.files === "object" ? message.files : {},
          });
          this.hasInitialized = true;
          if (diagnosticsEnabled) recordSyncDiagnostic("client.joined.snapshotAppliedCallbackCompleted", {
            roomRef: syncDiagnosticRef(this.roomId),
            snapshotKind,
            elementCount: message.elements.length,
            durationMs: Math.max(0, syncDiagnosticNow() - stateStartedAt),
          });
        }
        break;
      }
      case "permission:request":
        if (this.role === "host") {
          logger.info("Collaboration edit request received", { category: "collaboration", roomId: this.roomId });
          this.onPermissionRequest?.(message.requester || null);
        }
        break;

      case "permission:update": {
        const current = this.presence.find((item) => item.participantId === message.clientId);
        const next = {
          ...(current || normalizePresence(message.presence, message.clientId)),
          ...(message.presence && typeof message.presence === "object" ? message.presence : {}),
          participantId: message.clientId,
          permission: message.permission || current?.permission || "viewer",
        };
        this.presence = this.presence.some((item) => item.participantId === next.participantId)
          ? this.presence.map((item) => item.participantId === next.participantId ? next : item)
          : [...this.presence, next];
        if (message.clientId === this.clientId) {
          this.changePermission(message.permission);
          this.requestState = message.requestState || this.requestState;
          logger.info("Collaboration permission changed", { category: "collaboration", roomId: this.roomId, clientId: this.clientId, permission: this.permission, requestState: this.requestState });
          this.onPermission?.({ permission: this.permission, requestState: this.requestState });
        }
        this.onPresence?.(this.presence);
        break;
      }

      case "permission:result":
        this.changePermission(message.permission);
        this.requestState = message.requestState || (message.decision === "approve" ? "approved" : "denied");
        logger.info("Collaboration permission result received", { category: "collaboration", roomId: this.roomId, clientId: this.clientId, permission: this.permission, requestState: this.requestState, decision: message.decision });
        this.onPermission?.({ permission: this.permission, requestState: this.requestState, decision: message.decision });
        break;

      case "authorship:update":
        if (message.authorship && typeof message.authorship === "object") {
          for (const [id, value] of Object.entries(message.authorship)) this.authorship.set(id, value);
          this.onAuthorship?.(Object.fromEntries(this.authorship));
        }
        break;

      case "presence:update": {
        const known = this.presence.find((item) => item.participantId === message.clientId);
        // A lost connection comes with nothing but the new status: the name and the rest stay as they were.
        const next = normalizePresence({ ...known, ...message.presence }, message.clientId);
        // Pointers move twenty times a second for every person: only the pointer layer hears about those.
        if (known && isPointerMoveOnly(known, next)) {
          known.cursor = next.cursor;
          known.viewport = next.viewport;
          this.onCursor?.(next.participantId, next.cursor, next.viewport);
          break;
        }
        this.presence = this.presence.some((item) => item.participantId === next.participantId)
          ? this.presence.map((item) => item.participantId === next.participantId ? { ...item, ...next } : item)
          : [...this.presence, next];
        this.keepOwnColor();
        this.onPresence?.(this.presence);
        if (known?.status === "connected" && next.status === "disconnected") this.onDeparture?.({ person: next, left: false });
        break;
      }

      case "presence:remove": {
        const gone = this.presence.find((item) => item.participantId === message.clientId);
        if (gone && !this.removedIds.has(message.clientId)) this.onDeparture?.({ person: gone, left: true });
        this.presence = this.presence.filter((item) => item.participantId !== message.clientId);
        this.onPresence?.(this.presence);
        break;
      }

      case "presence":
        if (Array.isArray(message.participants)) {
          this.presence = message.participants.map((item) => normalizePresence(item, item?.participantId));
          this.keepOwnColor();
          this.onPresence?.(this.presence);
        }
        break;

      case "update": {
        if (!Array.isArray(message.elements)) {
          if (syncDiagnosticsEnabled()) recordSyncDiagnostic("client.remoteUpdate.rejected", {
            roomRef: syncDiagnosticRef(this.roomId),
            reason: "elements-not-array",
          });
          return;
        }
        const diagnosticsEnabled = syncDiagnosticsEnabled();
        const remoteStateStartedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
        if (diagnosticsEnabled) recordSyncDiagnostic("client.remoteUpdate.received", {
          roomRef: syncDiagnosticRef(this.roomId),
          sourceClientRef: message.clientId ? syncDiagnosticRef(message.clientId) : "unknown",
          ...summarizeSyncMessage(message),
        });
        if (message.authorship && typeof message.authorship === "object") {
          for (const [id, value] of Object.entries(message.authorship)) this.authorship.set(id, value);
          this.onAuthorship?.(Object.fromEntries(this.authorship));
        }
        this.onState?.({
          kind: "update",
          sourceClientId: message.clientId,
          elements: message.elements,
          files: Array.isArray(message.files) ? message.files : [],
        });
        if (diagnosticsEnabled) recordSyncDiagnostic("client.remoteUpdate.stateCallbackCompleted", {
          roomRef: syncDiagnosticRef(this.roomId),
          sourceClientRef: message.clientId ? syncDiagnosticRef(message.clientId) : "unknown",
          elementCount: message.elements.length,
          durationMs: Math.max(0, syncDiagnosticNow() - remoteStateStartedAt),
        });
        break;
      }

      case "chat:message":
        if (message.message && typeof message.message.id === "string" && typeof message.message.text === "string") {
          this.onChatMessage?.(message.message);
        }
        break;

      case "chat:error":
        this.onChatError?.(typeof message.message === "string" ? message.message : "Unable to send chat message.");
        break;

      case "host-disconnected":
        this.onHostRecovery?.({ state: "recovering", deadline: Date.now() + (Number(message.graceMs) || 60000), graceMs: Number(message.graceMs) || 60000 });
        break;

      case "host-reconnected":
        this.onHostRecovery?.({ state: "connected", deadline: null, graceMs: 60000 });
        break;

      case "session-ended":
        logger.info("Collaboration session ended", { category: "collaboration", roomId: this.roomId });
        this.closed = true;
        this.joined = false;
        if (this.socket) {
          this.socket.onclose = null;
          this.socket.close();
          this.socket = null;
        }
        this.presence = [];
        this.authorship.clear();
        this.onAuthorship?.({});
        this.permission = null;
        this.requestState = "none";
        this.onPermission?.({ permission: null, requestState: "none" });
        this.onPresence?.([]);
        this.onStatus?.("disconnected");
        this.onSessionEnded?.(typeof message.message === "string" ? message.message : "The host ended the collaboration session.");
        break;

      case "error":
        this.fail(typeof message.message === "string" ? message.message : "Collaboration error.");
        break;

      default:
        break;
    }
  }
}
