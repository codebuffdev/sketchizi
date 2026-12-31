import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchCurrentUser, fetchHostAuthorization } from "../auth/authClient.js";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import {
  SketchiziCollaboration,
  createCollaborationRoomId,
  getCollaborationLink,
  getCollaborationRoomId,
  getCollaborationDisplayName,
  getCollaborationClientId,
  saveCollaborationDisplayName,
} from "../../collaboration";
import {
  measureSyncDiagnostic,
  recordSyncDiagnostic,
  summarizeSyncRecords,
  syncDiagnosticNow,
  syncDiagnosticsEnabled,
} from "./syncDiagnostics";
import { createCursorStore } from "./cursorStore.js";
import { forgetRoom, rememberRoom, roomToResume } from "./roomResume.js";
import { mergeRoomElements, restoreRoomElements } from "./roomScene.js";
import { isPagePart, roomKind, systemDesignMark } from "./pageParts.js";
import { createPageLink } from "./pageLink.js";
import { flushOpenEditors } from "../../hooks/useFlushOnLeave.js";

const filesById = (files) => Object.fromEntries((files || []).filter((file) => file?.id).map((file) => [file.id, file]));

const LOST_AFTER_MS = 6000; // a refresh is over by then

export function useCollaboration({ apiRef, showToast, closeNativeMenu, sketchReady, apiReady, fileLoading = false }) {
  const collaborationRef = useRef(null);
  const collaborationRemoteUpdateRef = useRef(false);
  const cursorStoreRef = useRef(null);
  if (!cursorStoreRef.current) cursorStoreRef.current = createCursorStore();
  // A room is one tab. `tabsRef` is filled in once the tabs exist (see useRoomTab).
  const tabsRef = useRef(null);
  const [roomTabId, setRoomTabIdState] = useState("");
  const roomTabIdRef = useRef("");
  roomTabIdRef.live = () => Boolean(collaborationRef.current?.roomId) && !collaborationRef.current.closed;
  const setRoomTabId = useCallback((id) => { roomTabIdRef.current = id || ""; setRoomTabIdState(id || ""); }, []);
  const [shownTabId, setShownTabId] = useState("");
  const shownTabIdRef = useRef(""); // the tab whose own content the editor shows; empty while an editor starts
  const isRoomOnScreen = useCallback(() => Boolean(roomTabIdRef.current) && Boolean(apiRef.current)
    && shownTabIdRef.current === roomTabIdRef.current && tabsRef.current?.activeId() === roomTabIdRef.current, [apiRef]);
  const collaborationRoomId = useMemo(() => getCollaborationRoomId(), []);
  const collaborationClientId = useMemo(() => getCollaborationClientId(), []);
  const [collaborationOpen, setCollaborationOpen] = useState(false);
  const [collaborationMode, setCollaborationMode] = useState("create");
  const [collaborationDraftName, setCollaborationDraftName] = useState("");
  const [collaborationDisplayName, setCollaborationDisplayName] = useState(() => getCollaborationDisplayName());
  const [collaborationSessionName, setCollaborationSessionName] = useState("");
  const [collaborationParticipants, setCollaborationParticipants] = useState([]);
  const [collaborationRoom, setCollaborationRoom] = useState(null);
  const [collaborationLink, setCollaborationLink] = useState(null);
  const [collaborationStatus, setCollaborationStatus] = useState("disconnected");
  const [collaborationError, setCollaborationError] = useState("");
  const [collaborationRole, setCollaborationRole] = useState(null);
  const [collaborationPermission, setCollaborationPermission] = useState(null);
  const [collaborationRequestState, setCollaborationRequestState] = useState("none");
  const [collaborationRequests, setCollaborationRequests] = useState([]);
  const [collaborationAuthorship, setCollaborationAuthorship] = useState({});
  const [collaborationCreationState, setCollaborationCreationState] = useState("idle");
  const [collaborationJoinState, setCollaborationJoinState] = useState("idle");
  const [chatMessages, setChatMessages] = useState([]);
  const [chatError, setChatError] = useState("");
  const [collaborationHostRecovery, setCollaborationHostRecovery] = useState(null);
  const collaborationCreationAttemptRef = useRef(false);
  const collaborationSocketOpenedRef = useRef(false);
  const hostAuthCheckRef = useRef(false);
  const collaborationCreationTimeoutRef = useRef(null);
  const collaborationJoinTimeoutRef = useRef(null);
  const collaborationJoinAttemptRef = useRef(false);
  const collaborationSessionInfoRef = useRef({ id: null, name: "" });

  const clearCollaborationCreationTimeout = useCallback(() => {
    if (collaborationCreationTimeoutRef.current) {
      clearTimeout(collaborationCreationTimeoutRef.current);
      collaborationCreationTimeoutRef.current = null;
    }
  }, []);

  const clearCollaborationJoinTimeout = useCallback(() => {
    if (collaborationJoinTimeoutRef.current) {
      clearTimeout(collaborationJoinTimeoutRef.current);
      collaborationJoinTimeoutRef.current = null;
    }
  }, []);

  const failCollaborationCreation = useCallback((message = "Collaboration failed") => {
    clearCollaborationCreationTimeout();
    collaborationCreationAttemptRef.current = false;
    collaborationRef.current?.close();
    setCollaborationRoom(null);
    setChatMessages([]);
    setChatError("");
    setCollaborationHostRecovery(null);
    setCollaborationLink(null);
    setCollaborationSessionName("");
    setCollaborationParticipants([]);
    setCollaborationStatus("disconnected");
    setCollaborationRole(null);
    setCollaborationPermission(null);
    setCollaborationRequestState("none");
    setCollaborationRequests([]);
    setCollaborationAuthorship({});
    setCollaborationError(message || "Collaboration failed. Check the collaboration server and WebSocket configuration.");
    setCollaborationCreationState("failed");
    setCollaborationOpen(false);
    return message;
  }, [clearCollaborationCreationTimeout]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api?.onPointerUp) return undefined;

    const unsubscribe = api.onPointerUp((activeTool) => {
      if (activeTool?.type !== "freedraw") return;
      collaborationRef.current?.flushPendingUpdates();
    });

    return () => unsubscribe?.();
  }, [apiRef, apiReady]);

  // What others drew while the room's tab was not on screen (or its editor was still starting).
  const awayElementsRef = useRef(new Map());
  const awayFilesRef = useRef(new Map());

  // A room of a page, a board or a network instead of a drawing (see pageRoom.js); null for a drawing.
  const pageRef = useRef(null);
  const [pageLink] = useState(() => createPageLink({
    pageRef,
    read: () => tabsRef.current?.readPage(roomTabIdRef.current, pageRef.current?.kind),
    write: (content) => tabsRef.current?.writePage(roomTabIdRef.current, pageRef.current?.kind, content),
    send: () => { const { elements, files } = pageRef.current.scene(); collaborationRef.current?.broadcastLocalChange(elements, files, null, { scene: true }); },
  }));

  const mergeCollaborativeElements = useCallback((remoteElements) => {
    const api = apiRef.current;
    if (!api || !Array.isArray(remoteElements)) return;
    const diagnosticsEnabled = syncDiagnosticsEnabled();
    const startedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    const existingElements = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements();
    if (diagnosticsEnabled) recordSyncDiagnostic("client.remoteSceneApply.started", {
      incomingElementCount: remoteElements.length,
      existingElementCount: existingElements.length,
      incomingDeletedCount: summarizeSyncRecords(remoteElements).deletedCount,
    });
    try {
      const restoredRemote = measureSyncDiagnostic("client.restoreRemoteElements", { incomingElementCount: remoteElements.length, existingElementCount: existingElements.length }, () => restoreRoomElements(remoteElements, existingElements));
      const reconciled = measureSyncDiagnostic("client.reconcileRemoteElements", { existingElementCount: existingElements.length, restoredElementCount: restoredRemote.length }, () => mergeRoomElements(existingElements, restoredRemote, api.getAppState()));
      collaborationRemoteUpdateRef.current = true;
      try {
        measureSyncDiagnostic("client.remoteUpdateScene", { reconciledElementCount: reconciled.length }, () => api.updateScene({ elements: reconciled, captureUpdate: CaptureUpdateAction.NEVER }));
      } finally {
        collaborationRemoteUpdateRef.current = false;
      }
    } finally {
      if (diagnosticsEnabled) recordSyncDiagnostic("client.remoteSceneApply.completed", {
        durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
        incomingElementCount: remoteElements.length,
        existingElementCount: existingElements.length,
      });
    }
  }, [apiRef]);

  const applyCollaborationState = useCallback(({ kind, elements, files, sourceClientId }) => {
    const api = apiRef.current;
    if (!api) return;
    const diagnosticsEnabled = syncDiagnosticsEnabled();
    const startedAt = diagnosticsEnabled ? syncDiagnosticNow() : 0;
    let incomingElements = Array.isArray(elements) ? elements : [];
    const incomingFiles = Array.isArray(files) ? files : files && typeof files === "object" ? Object.values(files) : [];
    if (diagnosticsEnabled) recordSyncDiagnostic("client.remoteState.received", {
      kind,
      incomingElementCount: incomingElements.length,
      incomingFileCount: incomingFiles.length,
      sourceClientRef: sourceClientId ? String(sourceClientId).slice(-6) : "snapshot",
    });
    try {
      const joining = kind !== "update";
      const marked = roomKind(incomingElements);
      if (joining && !pageRef.current && !roomTabIdRef.current && pagesRef.current?.PAGE_KINDS.includes(marked)) pageRef.current = new pagesRef.current.PageRoom(marked);
      const page = pageRef.current;
      if (page) {
        if (joining && !roomTabIdRef.current) {
          page.receiveFiles(filesById(incomingFiles));
          page.receive(incomingElements);
          setRoomTabId(tabsRef.current?.openPage({ name: collaborationSessionInfoRef.current.name, page }));
          collaborationRef.current?.noteRemoteScene(incomingElements, filesById(incomingFiles));
          return;
        }
        const scene = pageLink.receive(incomingElements, filesById(incomingFiles), joining);
        if (joining) collaborationRef.current?.syncAfterJoin(incomingElements, filesById(incomingFiles), scene);
        else collaborationRef.current?.syncAfterRemoteChange(incomingElements, filesById(incomingFiles), scene);
        return;
      }
      incomingElements = incomingElements.filter((element) => !isPagePart(element));
      elements = Array.isArray(elements) ? incomingElements : elements;
      if (joining && !roomTabIdRef.current) {
        // A guest: the room gets a tab of its own, and whatever was open stays as it is.
        const restored = restoreRoomElements(incomingElements);
        setRoomTabId(tabsRef.current?.open({ name: collaborationSessionInfoRef.current.name, type: marked, elements: restored, files: filesById(incomingFiles) }));
        collaborationRef.current?.noteRemoteScene(incomingElements, filesById(incomingFiles));
        return;
      }
      if (!isRoomOnScreen()) {
        // The person is in another tab: the room's tab keeps up in the background.
        const { elements: existing, files: existingFiles } = tabsRef.current?.read(roomTabIdRef.current) || { elements: [], files: {} };
        const restored = restoreRoomElements(incomingElements, existing);
        const scene = {
          elements: mergeRoomElements(existing, restored, api.getAppState()),
          files: { ...existingFiles, ...filesById(incomingFiles) },
        };
        tabsRef.current?.write(roomTabIdRef.current, scene);
        for (const element of restored) awayElementsRef.current.set(element.id, element);
        for (const file of incomingFiles) awayFilesRef.current.set(file.id, file);
        if (joining) collaborationRef.current?.syncAfterJoin(incomingElements, filesById(incomingFiles), scene);
        else collaborationRef.current?.noteRemoteScene(incomingElements, filesById(incomingFiles));
        return;
      }
      if (joining) {
        mergeCollaborativeElements(incomingElements);
        if (incomingFiles.length) api.addFiles?.(incomingFiles);
        collaborationRef.current?.syncAfterJoin(incomingElements, filesById(incomingFiles), {
          elements: api.getSceneElementsIncludingDeleted?.() || api.getSceneElements(),
          files: api.getFiles?.() || {},
        });
        return;
      }
      mergeCollaborativeElements(elements);
      if (Array.isArray(files) && files.length) api.addFiles?.(files);
      else if (files && typeof files === "object" && Object.keys(files).length) api.addFiles?.(Object.values(files));
      measureSyncDiagnostic("client.syncAfterRemoteChange", diagnosticsEnabled ? {
        sceneElementCount: (api.getSceneElementsIncludingDeleted?.() || api.getSceneElements()).length,
        sceneFileCount: Object.keys(api.getFiles?.() || {}).length,
      } : {}, () => collaborationRef.current?.syncAfterRemoteChange(incomingElements, filesById(incomingFiles), {
        elements: api.getSceneElementsIncludingDeleted?.() || api.getSceneElements(),
        files: api.getFiles?.() || {},
      }));
    } finally {
      if (diagnosticsEnabled) recordSyncDiagnostic("client.remoteState.completed", {
        kind,
        durationMs: Math.max(0, syncDiagnosticNow() - startedAt),
        incomingElementCount: incomingElements.length,
        incomingFileCount: incomingFiles.length,
      });
    }
  }, [apiRef, isRoomOnScreen, mergeCollaborativeElements, pageLink, setRoomTabId]);

  /** The editor now shows this tab's own content (empty id: no editor). Called for every tab. */
  const noteTabShown = useCallback((tabId) => {
    shownTabIdRef.current = tabId || "";
    setShownTabId(tabId || "");
    if (!tabId || !isRoomOnScreen()) return;
    const elements = [...awayElementsRef.current.values()];
    const files = [...awayFilesRef.current.values()];
    awayElementsRef.current.clear();
    awayFilesRef.current.clear();
    if (files.length) apiRef.current.addFiles?.(files);
    if (elements.length) mergeCollaborativeElements(elements);
  }, [apiRef, isRoomOnScreen, mergeCollaborativeElements]);

  /** The room's drawing, wherever it is right now. A guest who has not joined yet has none, and nothing of theirs is sent. */
  const readRoomScene = useCallback(() => {
    if (pageRef.current) { pageLink.flush(); return pageRef.current.scene(); }
    const api = apiRef.current;
    const scene = isRoomOnScreen() ? { elements: api.getSceneElementsIncludingDeleted?.() || api.getSceneElements(), files: api.getFiles?.() || {} }
      : tabsRef.current?.read(roomTabIdRef.current) || { elements: [], files: {} };
    return tabsRef.current?.isSystemDesign(roomTabIdRef.current) ? { ...scene, elements: [...scene.elements, systemDesignMark()] } : scene;
  }, [apiRef, isRoomOnScreen, pageLink]);

  const pagesRef = useRef(null); // the code for pages, there once a session was started or joined

  const connectCollaboration = useCallback(async (roomId, sessionName = "", participantName = "", hostAuthorizationToken = "", { tabId = "", page: pageBefore = null } = {}) => {
    const api = apiRef.current;
    if (!api || !roomId) return;
    try { pagesRef.current ||= await import("./pageRoom.js"); } catch {
      // Offline, or a new version came out meanwhile.
      const message = "Part of Sketchizi did not load. Check your connection, reload the page and try again.";
      if (collaborationCreationAttemptRef.current) failCollaborationCreation(message);
      else { setCollaborationJoinState("failed"); setCollaborationError(message); }
      return;
    }
    if (hostAuthorizationToken && !tabId && !collaborationCreationAttemptRef.current) return; // given up meanwhile
    const normalizedParticipantName = saveCollaborationDisplayName(participantName || collaborationDisplayName);
    if (!normalizedParticipantName) return;
    const isJoineeAttempt = !hostAuthorizationToken && !sessionName;
    if (isJoineeAttempt) {
      clearCollaborationJoinTimeout();
      collaborationJoinAttemptRef.current = true;
      setCollaborationJoinState("joining");
      setCollaborationError("");
      collaborationJoinTimeoutRef.current = setTimeout(() => {
        if (!collaborationJoinAttemptRef.current) return;
        collaborationJoinAttemptRef.current = false;
        collaborationJoinTimeoutRef.current = null;
        collaborationRef.current?.close();
        setCollaborationRoom(null);
        setCollaborationStatus("disconnected");
        setCollaborationMode("join");
        setCollaborationOpen(true);
        setCollaborationJoinState("failed");
        setCollaborationError("Joining is taking too long. Check your connection and try again.");
      }, 30000);
    }
    setCollaborationDisplayName(normalizedParticipantName);
    collaborationRef.current?.close();
    awayElementsRef.current.clear();
    awayFilesRef.current.clear();
    setRoomTabId(tabId || (hostAuthorizationToken ? tabsRef.current?.ensureTab(sessionName) : ""));
    if (!tabId) flushOpenEditors(); // what was typed just now is part of the page too
    const kind = roomTabIdRef.current ? tabsRef.current?.pageKind(roomTabIdRef.current) : "";
    pageRef.current = !kind ? null : new pagesRef.current.PageRoom(kind, tabId ? { elements: pageBefore }
      : { content: tabsRef.current.readPage(roomTabIdRef.current, kind), view: tabsRef.current.readPage(roomTabIdRef.current, kind)?.viewport });
    pageLink.reset();
    setChatMessages([]);
    setChatError("");
    setCollaborationHostRecovery(null);
    setCollaborationRoom(roomId);
    setCollaborationLink(getCollaborationLink(roomId));
    setCollaborationSessionName(sessionName.trim());
    collaborationSessionInfoRef.current = { id: roomId, name: sessionName.trim() };
    setCollaborationError("");
    setCollaborationRole(null);
    const lostTimers = new Map(); // participant -> the wait before the host is told
    const client = new SketchiziCollaboration({
      roomId,
      sessionName,
      hostAuthorizationToken,
      hostAuthorizationTokenProvider: hostAuthorizationToken ? () => fetchHostAuthorization(roomId) : null,
      api,
      getScene: readRoomScene,
      isSharing: () => !pageRef.current && isRoomOnScreen(),
      onState: applyCollaborationState,
      onCursor: (participantId, cursor, view) => cursorStoreRef.current.set(participantId, cursor, view),
      // The host hears when someone goes. A refresh or a short gap is not worth a word, so a lost connection waits a little.
      onDeparture: ({ person, left }) => {
        if (client.role !== "host") return;
        const id = person.participantId;
        clearTimeout(lostTimers.get(id));
        if (left) { showToast(`${person.displayName} left the session.`, "info"); return; }
        lostTimers.set(id, setTimeout(() => {
          const isStillGone = client.presence.some((item) => item.participantId === id && item.status === "disconnected");
          if (client.joined && isStillGone) showToast(`${person.displayName} lost connection. They can come back with the same link.`, "info");
        }, LOST_AFTER_MS));
      },
      onPresence: (participants) => {
        const next = Array.isArray(participants) ? participants : [];
        cursorStoreRef.current.replace(next);
        setCollaborationParticipants(next);
      },
      onSocketOpen: () => {
        collaborationSocketOpenedRef.current = true;
      },
      onJoinSent: () => {
        if (!collaborationCreationAttemptRef.current) return;
        // The initial snapshot can be large, and WebSocket.send() only queues
        // it locally. Start the server-acknowledgement timeout after the join
        // payload has actually been serialized and handed to the browser socket,
        // rather than consuming the entire budget while preparing/uploading it.
        clearCollaborationCreationTimeout();
        collaborationCreationTimeoutRef.current = setTimeout(() => {
          if (!collaborationCreationAttemptRef.current) return;
          failCollaborationCreation("The collaboration server did not acknowledge the join request within 60 seconds after it was sent. Check the Render logs for the join request, room creation, and participant-joined events.");
        }, 60000);
      },
      onStatus: (nextStatus) => {
        setCollaborationStatus(nextStatus);
        if (nextStatus === "connected") {
          setCollaborationError("");
          setCollaborationHostRecovery((current) => current?.state === "recovering" ? { state: "connected", deadline: null, graceMs: 60000 } : null);
          if (collaborationJoinAttemptRef.current) {
            collaborationJoinAttemptRef.current = false;
            clearCollaborationJoinTimeout();
            setCollaborationJoinState("success");
            setCollaborationOpen(false);
          }
        }
        if (!collaborationCreationAttemptRef.current) return;
        if (nextStatus === "connected") {
          clearCollaborationCreationTimeout();
          collaborationCreationAttemptRef.current = false;
          setCollaborationCreationState("success");
          setCollaborationOpen(false);
          return;
        }
        if (nextStatus === "reconnecting") {
          // Keep the initial creation state visible while the client gives the
          // connection a chance to recover. The timeout below prevents an
          // indefinite creating state.
        }
      },
      onError: (message) => {
        if (collaborationJoinAttemptRef.current) {
          collaborationJoinAttemptRef.current = false;
          clearCollaborationJoinTimeout();
          collaborationRef.current?.close();
          setCollaborationRoom(null);
          setCollaborationStatus("disconnected");
          setCollaborationMode("join");
          setCollaborationOpen(true);
          setCollaborationJoinState("failed");
          setCollaborationError(message || "Couldn't join this collaboration. Check the link and your connection, then try again.");
          return;
        }
        if (collaborationCreationAttemptRef.current) {
          failCollaborationCreation(message || "The collaboration connection failed. Check the server and WebSocket endpoint.");
          return;
        }
        setCollaborationError(message);
      },
      onRole: setCollaborationRole,
      onPermission: ({ permission, requestState }) => {
        setCollaborationPermission(permission || null);
        setCollaborationRequestState(requestState || "none");
      },
      onPermissionRequest: (request) => {
        if (request?.participantId) setCollaborationRequests((current) => current.some((item) => item.participantId === request.participantId) ? current : [...current, request]);
      },
      onAuthorship: setCollaborationAuthorship,
      onChatHistory: (messages) => { setChatMessages(Array.isArray(messages) ? messages.map((message) => ({ ...message, __history: true })) : []); setChatError(""); },
      onChatMessage: (message) => setChatMessages((current) => current.some((item) => item.id === message.id) ? current : [...current, message]),
      onChatError: setChatError,
      onHostRecovery: (recovery) => setCollaborationHostRecovery(recovery?.state === "recovering" ? recovery : null),
      onSessionInfo: ({ name, roomId: infoRoomId }) => {
        const resolvedName = name || "Collaboration";
        collaborationSessionInfoRef.current = { id: infoRoomId || roomId, name: resolvedName };
        sessionRef.current = { roomId, role: hostAuthorizationToken ? "host" : "guest", sessionName: resolvedName, name: normalizedParticipantName };
        setCollaborationSessionName(resolvedName);
      },
      onSessionEnded: (message) => {
        const wasInRoom = Boolean(sessionRef.current);
        sessionRef.current = null;
        forgetRoom();
        clearCollaborationJoinTimeout();
        collaborationJoinAttemptRef.current = false;
        setCollaborationJoinState("idle");
        setChatMessages([]);
        setChatError("");
        setCollaborationHostRecovery(null);
        setCollaborationRoom(null);
        setCollaborationLink(null);
        setCollaborationSessionName("");
        setCollaborationParticipants([]);
        setCollaborationStatus("disconnected");
        setCollaborationRole(null);
        setCollaborationPermission(null);
        setCollaborationRequestState("none");
        setCollaborationRequests([]);
        setCollaborationAuthorship({});
        setCollaborationOpen(false);
        if (window.location.pathname.startsWith("/collab/")) window.history.replaceState({}, "", "/");
        // The drawing stays in its tab and is theirs from here on, so there is nothing to confirm or to unlock.
        if (wasInRoom) showToast(`${message} You keep ${pageRef.current ? "the page" : "the drawing"}.`, "info"); else showToast(message, "error");
      },
    });
    collaborationRef.current = client;
    if (isJoineeAttempt) setCollaborationMode("join");
    client.connect();
  }, [apiRef, applyCollaborationState, collaborationDisplayName, clearCollaborationCreationTimeout, clearCollaborationJoinTimeout, failCollaborationCreation, isRoomOnScreen, pageLink, readRoomScene, setRoomTabId, showToast]);

  // A refresh goes back into the room (see roomResume.js). Written when the page goes away, so it is only good for a refresh.
  const sessionRef = useRef(null);
  useEffect(() => {
    const remember = () => {
      if (!sessionRef.current || !roomTabIdRef.current) return;
      const room = { ...sessionRef.current, tabId: roomTabIdRef.current };
      if (!pageRef.current) { rememberRoom(room); return; }
      pageLink.flush();
      // Without its versions the page would be taken from the room as it is there.
      if (!rememberRoom({ ...room, page: [...pageRef.current.parts.values()] })) rememberRoom(room);
    };
    window.addEventListener("pagehide", remember);
    return () => window.removeEventListener("pagehide", remember);
  }, [pageLink]);

  const resumeCollaboration = useCallback(async () => {
    const room = roomToResume({ addressRoomId: collaborationRoomId || "" });
    forgetRoom();
    if (!room || !tabsRef.current?.has(room.tabId)) return false;
    if (room.role !== "host") {
      connectCollaboration(room.roomId, "", room.name, "", { tabId: room.tabId, page: room.page });
      return true;
    }
    try {
      const { token, name } = await fetchHostAuthorization(room.roomId);
      connectCollaboration(room.roomId, room.sessionName, name, token, { tabId: room.tabId, page: room.page });
      return true;
    } catch {
      showToast("Could not go back into the shared session. Start a new one to share this tab again.", "error");
      return false;
    }
  }, [collaborationRoomId, connectCollaboration, showToast]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    const readOnly = fileLoading || Boolean(collaborationRoom && collaborationPermission === "viewer" && shownTabId === roomTabId);
    if (api.getAppState().viewModeEnabled === readOnly) return;
    api.updateScene({ appState: { ...api.getAppState(), viewModeEnabled: readOnly }, captureUpdate: CaptureUpdateAction.NEVER });
  }, [apiRef, apiReady, collaborationPermission, collaborationRoom, fileLoading, roomTabId, shownTabId]);

  const requestEditAccess = useCallback(() => collaborationRef.current?.requestEditAccess(), []);
  const decideEditRequest = useCallback((participantId, decision) => {
    const sent = collaborationRef.current?.decideEditRequest(participantId, decision);
    if (sent) setCollaborationRequests((current) => current.filter((item) => item.participantId !== participantId));
    return sent;
  }, []);
  const revokeEditAccess = useCallback((participantId) => collaborationRef.current?.revokeEditAccess(participantId), []);

  const removeParticipant = useCallback((participantId) => {
    const sent = collaborationRef.current?.removeParticipant(participantId);
    if (sent) setCollaborationRequests((current) => current.filter((item) => item.participantId !== participantId));
    return sent;
  }, []);

  const updateCollaborationPresence = useCallback((patch) => {
    collaborationRef.current?.updatePresence(patch);
  }, []);

  const updateCollaborationCursor = useCallback((cursor) => {
    collaborationRef.current?.updateCursor(cursor);
  }, []);

  const shareLiveStroke = useCallback((pointCount, make) => collaborationRef.current?.shareLiveStroke(pointCount, make), []);

  const updateView = useCallback((view) => collaborationRef.current?.updateView(view), []);
  const setTyping = useCallback((typing) => collaborationRef.current?.setTyping(typing), []);

  const startCollaboration = useCallback(async () => {
    if (collaborationCreationAttemptRef.current || hostAuthCheckRef.current) return;
    closeNativeMenu();
    if (collaborationRoom && collaborationRole) {
      window.dispatchEvent(new CustomEvent("sketchizi:show-session-people"));
      return;
    }
    hostAuthCheckRef.current = true;
    try {
      const { authenticated, user } = await fetchCurrentUser();
      if (!authenticated) {
        window.dispatchEvent(new CustomEvent("sketchizi:auth-required", { detail: {
          message: "Sign in with Google to host a collaboration. You can still join an existing collaboration without signing in.",
          returnTo: "/?startCollaboration=1",
        }}));
        return;
      }
      const profileName = typeof user?.name === "string" && user.name.trim()
        ? user.name.trim()
        : typeof user?.email === "string" && user.email.trim() ? user.email.trim() : "";
      if (!profileName) {
        setCollaborationCreationState("blocked");
        setCollaborationError("Your Google account does not provide a usable display name or email address. Update your profile and try again.");
        setCollaborationMode("create");
        setCollaborationOpen(true);
        return;
      }
      clearCollaborationCreationTimeout();
      setCollaborationCreationState("idle");
      setCollaborationError("");
      setCollaborationMode("create");
      setCollaborationDraftName("");
      setCollaborationDisplayName(profileName);
      setCollaborationOpen(true);
    } catch (error) {
      setCollaborationCreationState("blocked");
      setCollaborationError("Sign-in status is unavailable. Hosting is disabled until Sketchizi can verify your account. You can continue drawing or join an existing collaboration.");
      setCollaborationMode("create");
      setCollaborationOpen(true);
    } finally {
      hostAuthCheckRef.current = false;
    }
  }, [clearCollaborationCreationTimeout, closeNativeMenu, collaborationRoom, collaborationRole, setCollaborationDisplayName]);

  useEffect(() => {
    if (!sketchReady) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("startCollaboration") !== "1") return;
    url.searchParams.delete("startCollaboration");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    void startCollaboration();
  }, [sketchReady, startCollaboration]);

  const dismissCollaborationCreationFailure = useCallback(() => {
    if (collaborationCreationState !== "failed") return;
    setCollaborationCreationState("idle");
    setCollaborationError("");
  }, [collaborationCreationState]);

  const createCollaboration = useCallback(async () => {
    if (collaborationCreationAttemptRef.current) return;
    const name = collaborationDraftName.trim();
    if (!name) return;
    collaborationCreationAttemptRef.current = true;
    collaborationSocketOpenedRef.current = false;
    setCollaborationCreationState("creating");
    setCollaborationError("");
    try {
      const roomId = createCollaborationRoomId();
      const { token, name: authenticatedName } = await fetchHostAuthorization(roomId);
      if (!collaborationCreationAttemptRef.current) return;
      setCollaborationDisplayName(authenticatedName);
      saveCollaborationDisplayName(authenticatedName);
      setCollaborationMode("create");
      setCollaborationOpen(false);
      connectCollaboration(roomId, name, authenticatedName, token);
      // Endpoint validation can fail synchronously before the timeout is needed.
      if (!collaborationCreationAttemptRef.current) return;
      collaborationCreationTimeoutRef.current = setTimeout(() => {
        if (!collaborationCreationAttemptRef.current) return;
        const message = collaborationSocketOpenedRef.current
          ? "The WebSocket connected, but Sketchizi did not send its initial join request within 15 seconds. Check the browser console for the initial snapshot preparation and serialization timings."
          : "The collaboration WebSocket handshake did not complete within 15 seconds. Verify that VITE_COLLAB_WS_URL points to the running collaboration server, ends in /collaboration, and that the server's /health endpoint responds.";
        failCollaborationCreation(message);
      }, 15000);
    } catch (error) {
      collaborationCreationAttemptRef.current = false;
      setCollaborationCreationState("idle");
      setCollaborationError(error?.message || "Collaboration creation failed. Please try again.");
      setCollaborationOpen(true);
    }
  }, [collaborationDraftName, connectCollaboration, failCollaborationCreation, setCollaborationDisplayName]);

  const leaveOrEndCollaboration = useCallback((confirmed = false) => {
    const isHost = collaborationRole === "host";
    const confirmation = isHost
      ? "End collaboration for everyone? The session will close, and its chat history will no longer be available."
      : "Are you sure you want to leave this collaboration session?\n\nYou will disconnect from the session. Other participants will remain connected, and the session will continue.";
    if (!confirmed && !window.confirm(confirmation)) return false;
    if (isHost) {
      collaborationRef.current?.disconnect();
    } else collaborationRef.current?.leave();
    sessionRef.current = null;
    forgetRoom();
    setChatMessages([]);
    setChatError("");
    setCollaborationHostRecovery(null);
    setCollaborationRoom(null);
    setCollaborationLink(null);
    setCollaborationSessionName("");
    setCollaborationParticipants([]);
    setCollaborationStatus("disconnected");
    setCollaborationRole(null);
    setCollaborationPermission(null);
    setCollaborationRequestState("none");
    setCollaborationRequests([]);
    setCollaborationAuthorship({});
    setCollaborationOpen(false);
    if (window.location.pathname.startsWith("/collab/")) window.history.replaceState({}, "", "/");
    showToast(`${isHost ? "Session ended." : "You left the session."} ${pageRef.current ? "The page" : "The drawing"} stays here.`);
    return true;
  }, [collaborationRole, showToast]);

  /** Opened through a room's link: ask for a name, then join. */
  const offerJoin = useCallback(() => {
    if (!collaborationRoomId) return;
    collaborationCreationAttemptRef.current = false;
    clearCollaborationCreationTimeout();
    setCollaborationCreationState("idle");
    setCollaborationOpen(true);
    setCollaborationMode("join");
    setCollaborationRoom(null);
    setCollaborationLink(getCollaborationLink(collaborationRoomId));
    setCollaborationSessionName("");
    setCollaborationDisplayName((current) => current || getCollaborationDisplayName());
    setCollaborationParticipants([]);
    setCollaborationStatus("disconnected");
  }, [clearCollaborationCreationTimeout, collaborationRoomId]);

  useEffect(() => () => {
    clearCollaborationCreationTimeout();
    collaborationCreationAttemptRef.current = false;
    collaborationRef.current?.close();
  }, [clearCollaborationCreationTimeout]);

  const sendChatMessage = useCallback((text, audience, recipientId) => {
    setChatError("");
    if (collaborationHostRecovery?.state === "recovering") { setChatError("Chat sending is paused while the host reconnects."); return false; }
    const sent = collaborationRef.current?.sendChatMessage(text, audience, recipientId) || false;
    if (!sent) setChatError("Message could not be sent. Check the connection and message length.");
    return sent;
  }, [collaborationHostRecovery]);

  return {
    collaborationRef,
    collaborationRemoteUpdateRef,
    collaborationRoomId,
    collaborationClientId,
    collaborationOpen,
    setCollaborationOpen,
    collaborationMode,
    setCollaborationMode,
    collaborationDraftName,
    setCollaborationDraftName,
    collaborationDisplayName,
    setCollaborationDisplayName,
    collaborationSessionName,
    collaborationRoom,
    collaborationLink,
    collaborationStatus,
    collaborationHostRecovery,
    collaborationCreationState,
    collaborationJoinState,
    collaborationParticipants,
    collaborationError,
    setCollaborationError,
    collaborationRole,
    collaborationPermission,
    collaborationRequestState,
    collaborationRequests,
    collaborationAuthorship,
    chatMessages,
    chatError,
    sendChatMessage,
    connectCollaboration,
    startCollaboration,
    createCollaboration,
    dismissCollaborationCreationFailure,
    leaveOrEndCollaboration,
    requestEditAccess,
    decideEditRequest,
    revokeEditAccess,
    removeParticipant,
    updateCollaborationPresence,
    updateCollaborationCursor,
    cursorStore: cursorStoreRef.current,
    shareLiveStroke,
    updateView,
    setTyping,
    roomTabId,
    roomTabIdRef,
    roomTabsRef: tabsRef,
    pageLink,
    noteTabShown,
    resumeCollaboration,
    offerJoin,
  };
}
