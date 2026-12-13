package dev.sketchizi.collaboration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PingMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/**
 * Protocol-compatible implementation of Sketchizi 1.10.78 collaboration.
 * Rooms are deliberately in-memory and the service must run as one instance.
 */
@Component
public final class CollaborationWebSocketHandler extends TextWebSocketHandler {
    private static final Logger log = LoggerFactory.getLogger(CollaborationWebSocketHandler.class);
    private static final int MAX_MESSAGE_BYTES = 8 * 1024 * 1024;
    private static final int MAX_ROOM_NAME_LENGTH = 120;
    private static final int MAX_DISPLAY_NAME_LENGTH = 48;
    private static final int MAX_CHAT_TEXT_LENGTH = 4000;
    private static final int MAX_CHAT_HISTORY = 500;
    private static final int CHAT_RATE_WINDOW_MS = 10_000;
    private static final int CHAT_RATE_LIMIT = 8;
    private static final long HOST_RECOVERY_GRACE_MS = 60_000L;
    private static final long WEBSOCKET_HEARTBEAT_INTERVAL_SECONDS = 25L;
    private static final long TERMINATED_ROOM_TTL_MS = TimeUnit.HOURS.toMillis(24);
    private static final int MAX_TERMINATED_ROOM_MARKERS = 10_000;
    private static final Set<String> PRESENCE_ACTIVITIES = Set.of("idle", "drawing", "editing/moving");

    private final ObjectMapper mapper;
    private final CollaborationHostAuthorizationVerifier hostAuthorizationVerifier;
    private final CollaborationSceneMerger sceneMerger;
    private final String hostSecret;
    private final ConcurrentMap<String, Room> rooms = new ConcurrentHashMap<>();
    private final ConcurrentMap<String, Long> terminatedRooms = new ConcurrentHashMap<>();
    private final ConcurrentMap<String, ConnectionState> connections = new ConcurrentHashMap<>();
    private final Object registryLock = new Object();
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(task -> {
        Thread thread = new Thread(task, "sketchizi-collaboration-room-lifecycle");
        thread.setDaemon(true);
        return thread;
    });
    private final ScheduledExecutorService heartbeatScheduler = Executors.newSingleThreadScheduledExecutor(task -> {
        Thread thread = new Thread(task, "sketchizi-collaboration-websocket-heartbeat");
        thread.setDaemon(true);
        return thread;
    });

    public CollaborationWebSocketHandler(
            ObjectMapper mapper,
            CollaborationHostAuthorizationVerifier hostAuthorizationVerifier,
            CollaborationSceneMerger sceneMerger,
            @Value("${COLLAB_HOST_TOKEN_SECRET:}") String hostSecret) {
        this.mapper = mapper;
        this.hostAuthorizationVerifier = hostAuthorizationVerifier;
        this.sceneMerger = sceneMerger;
        this.hostSecret = hostSecret == null ? "" : hostSecret;
        // Protocol-level pings keep otherwise-idle WebSocket paths active through
        // intermediaries. Browsers answer WebSocket ping frames automatically;
        // no application-level collaboration message or frontend change is needed.
        heartbeatScheduler.scheduleAtFixedRate(this::sendHeartbeats,
                WEBSOCKET_HEARTBEAT_INTERVAL_SECONDS,
                WEBSOCKET_HEARTBEAT_INTERVAL_SECONDS,
                TimeUnit.SECONDS);
    }

    void sendHeartbeats() {
        for (Room room : rooms.values()) {
            synchronized (room) {
                if (room.terminated) continue;
                for (WebSocketSession session : new ArrayList<>(room.clients)) {
                    if (session == null || !session.isOpen()) continue;
                    try {
                        synchronized (session) {
                            if (session.isOpen()) session.sendMessage(new PingMessage(ByteBuffer.allocate(0)));
                        }
                    } catch (IOException | IllegalStateException exception) {
                        log.warn("Collaboration WebSocket heartbeat send failed connectionRef={} roomRef={} errorType={}",
                                ref(session.getId()), ref(room.id), exception.getClass().getSimpleName());
                        closeQuietly(session, CloseStatus.SERVER_ERROR);
                    }
                }
            }
        }
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        ConnectionState state = new ConnectionState();
        connections.put(session.getId(), state);
        log.info("Collaboration WebSocket accepted connectionRef={} originPresent={}",
                ref(session.getId()), session.getHandshakeHeaders().containsKey("Origin"));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        ConnectionState state = connections.computeIfAbsent(session.getId(), ignored -> new ConnectionState());
        String payload = message.getPayload();
        if (payload.getBytes(StandardCharsets.UTF_8).length > MAX_MESSAGE_BYTES) {
            sendError(session, state, null, "MESSAGE_TOO_LARGE", "message", "The collaboration message exceeds the supported size limit.");
            closeQuietly(session, CloseStatus.TOO_BIG_TO_PROCESS);
            return;
        }

        final JsonNode body;
        try {
            body = mapper.readTree(payload);
        } catch (Exception exception) {
            sendError(session, state, null, "MALFORMED_JSON", phase(state), "Malformed collaboration message.");
            return;
        }
        if (body == null || !body.isObject()) {
            sendError(session, state, text(body, "roomId"), "MESSAGE_SHAPE_INVALID", phase(state), "Malformed collaboration message.");
            return;
        }

        String type = text(body, "type");
        if ("join".equals(type)) {
            try {
                handleJoin(session, state, body);
            } catch (RuntimeException exception) {
                log.error("Collaboration join processing failed connectionRef={} roomRef={} errorType={}",
                        ref(session.getId()), ref(text(body, "roomId")), exception.getClass().getSimpleName(), exception);
                sendError(session, state, text(body, "roomId"), "JOIN_INTERNAL_ERROR", "join",
                        "The collaboration server could not complete this join. Please retry.");
            }
            return;
        }

        String roomId = state.roomId;
        String clientId = state.clientId;
        String messageRoomId = text(body, "roomId");
        String messageClientId = text(body, "clientId");
        if (roomId == null || clientId == null || !roomId.equals(messageRoomId) || !clientId.equals(messageClientId)) {
            sendError(session, state, messageRoomId, "NOT_JOINED", "message", "Not joined to a valid room.");
            return;
        }
        Room room = rooms.get(roomId);
        if (room == null) {
            sendError(session, state, roomId, "NOT_JOINED", "message", "Not joined to a valid room.");
            return;
        }

        try {
            synchronized (room) {
                if (room.terminated || !room.clients.contains(session) || rooms.get(room.id) != room) {
                    sendError(session, state, roomId, "NOT_JOINED", "message", "Not joined to a valid room.");
                    return;
                }
                handleJoinedMessage(session, state, room, body, type);
            }
        } catch (RuntimeException exception) {
            log.error("Collaboration message processing failed roomRef={} clientRef={} type={}", ref(roomId), ref(clientId), safeType(type), exception);
            sendError(session, state, roomId, "INTERNAL_ERROR", "message", "The collaboration server could not process this message. Please retry.");
        }
    }

    @Override
    protected void handleBinaryMessage(WebSocketSession session, org.springframework.web.socket.BinaryMessage message) {
        ConnectionState state = connections.get(session.getId());
        sendError(session, state, null, "BINARY_MESSAGE_UNSUPPORTED", phase(state), "Collaboration messages must use the text protocol.");
        closeQuietly(session, CloseStatus.NOT_ACCEPTABLE.withReason("Text messages required"));
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        ConnectionState state = connections.get(session.getId());
        if (state == null || state.roomId == null) {
            connections.remove(session.getId());
            log.info("Collaboration WebSocket closed connectionRef={} joined=false code={} reason={}",
                    ref(session.getId()), status.getCode(), safeReason(status.getReason()));
            return;
        }
        String closedRoomId = state.roomId;
        Room room = rooms.get(closedRoomId);
        if (room != null) {
            synchronized (room) {
                // removeClient needs the connection's clientId to update presence
                // and start host recovery, so remove the connection mapping only
                // after room lifecycle processing has completed.
                if (!room.terminated) removeClient(room, session, false);
            }
        }
        connections.remove(session.getId(), state);
        log.info("Collaboration WebSocket closed connectionRef={} roomRef={} joined=true code={} reason={}",
                ref(session.getId()), ref(closedRoomId), status.getCode(), safeReason(status.getReason()));
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        ConnectionState state = connections.get(session.getId());
        String errorType = exception == null ? "unknown" : exception.getClass().getSimpleName();
        String errorMessage = exception == null ? "" : safeReason(exception.getMessage());
        log.warn("Collaboration WebSocket transport error connectionRef={} roomRef={} joined={} errorType={} errorMessage={}",
                ref(session.getId()), ref(state == null ? null : state.roomId), state != null && state.roomId != null,
                errorType, errorMessage, exception);
        if (session.isOpen()) closeQuietly(session, CloseStatus.SERVER_ERROR);
    }

    private void handleJoin(WebSocketSession session, ConnectionState state, JsonNode message) {
        String roomId = text(message, "roomId");
        String suppliedClientId = text(message, "clientId");
        if (state.roomId != null || roomId == null || !roomId.matches("[A-Za-z0-9_-]{20,64}")
                || suppliedClientId == null || suppliedClientId.isBlank()) {
            sendError(session, state, roomId, "INVALID_JOIN", "join", "Invalid collaboration join.");
            return;
        }
        String clientId = suppliedClientId.substring(0, Math.min(64, suppliedClientId.length()));
        String hostToken = text(message, "hostAuthorizationToken");
        long joinStartedNanos = System.nanoTime();
        JsonNode incomingSnapshot = message.path("snapshot");
        int incomingElementCount = defaultArray(incomingSnapshot.path("elements")).size();
        int incomingFileCount = defaultObject(incomingSnapshot.path("files")).size();
        log.info("Collaboration join started connectionRef={} roomRef={} clientRef={} hostTokenPresent={} incomingElements={} incomingFiles={} payloadBytes={}",
                ref(session.getId()), ref(roomId), ref(clientId), hostToken != null && !hostToken.isBlank(),
                incomingElementCount, incomingFileCount, message.toString().getBytes(StandardCharsets.UTF_8).length);
        CollaborationHostAuthorizationVerifier.Verification verification = hostAuthorizationVerifier.inspect(hostToken, roomId);
        CollaborationHostAuthorizationVerifier.Authorization hostAuthorization = verification.authorization();
        Room room;
        boolean newRoom = false;

        // Serialize only room creation. This prevents two concurrent host joins
        // from creating two in-memory Room objects for the same room ID.
        synchronized (registryLock) {
            pruneTerminatedMarkers();
            Long terminatedAt = terminatedRooms.get(roomId);
            if (terminatedAt != null) {
                send(session, map("type", "session-ended", "roomId", roomId,
                        "message", "This collaboration session is no longer available."));
                closeQuietly(session, new CloseStatus(1000, "Collaboration session ended"));
                return;
            }
            room = rooms.get(roomId);
            if (room == null) {
                if (hostAuthorization == null) {
                    log.warn("Collaboration host authorization rejected roomRef={} reason={} credentialPresent={} secretConfigured={}",
                            ref(roomId), verification.reason(), hostToken != null && !hostToken.isBlank(), hostSecret.length() >= 32);
                    sendError(session, state, roomId, "HOST_AUTHORIZATION_REJECTED", "join",
                            "Collaboration hosting authorization was rejected. Check the auth service and collaboration server host-token secret configuration, then try again.");
                    closeQuietly(session, new CloseStatus(1008, "Host authorization required"));
                    return;
                }
                String name = text(message, "sessionName");
                name = name == null ? "" : name.trim();
                if (name.isEmpty() || name.length() > MAX_ROOM_NAME_LENGTH) {
                    sendError(session, state, roomId, "SESSION_NAME_INVALID", "join", "A collaboration name is required to create a session.");
                    closeQuietly(session, new CloseStatus(1008, "Collaboration name required"));
                    return;
                }
                Room candidate = new Room(roomId, name, hostAuthorization.subject(), hostAuthorization.name());
                try {
                    JsonNode snapshot = message.path("snapshot");
                    sceneMerger.merge(roomId, candidate.elements, candidate.files, candidate.authorship,
                            defaultArray(snapshot.path("elements")), defaultObject(snapshot.path("files")), clientId);
                } catch (CollaborationSceneMerger.MergeException exception) {
                    sendMergeError(session, state, roomId, "join", exception);
                    closeQuietly(session, new CloseStatus(1008, "Invalid initial state"));
                    return;
                } catch (RuntimeException exception) {
                    log.warn("Collaboration initial snapshot rejected roomRef={} reasonType={}", ref(roomId), exception.getClass().getSimpleName());
                    sendError(session, state, roomId, "INITIAL_SNAPSHOT_REJECTED", "join", "Invalid collaboration scene.");
                    closeQuietly(session, new CloseStatus(1008, "Invalid initial state"));
                    return;
                }
                room = candidate;
                rooms.put(roomId, room);
                newRoom = true;
                log.info("Collaboration room created roomRef={} elementCount={} fileCount={}", ref(roomId), room.elements.size(), room.files.size());
            }
        }

        if (!newRoom) {
            try {
                if (!room.initialized.await(10, TimeUnit.SECONDS)) {
                    sendError(session, state, roomId, "ROOM_INITIALIZATION_TIMEOUT", "join",
                            "The collaboration room is still initializing. Please retry joining.");
                    closeQuietly(session, new CloseStatus(1013, "Room is still initializing"));
                    return;
                }
            } catch (InterruptedException exception) {
                Thread.currentThread().interrupt();
                sendError(session, state, roomId, "JOIN_INTERRUPTED", "join",
                        "The collaboration join was interrupted. Please retry.");
                closeQuietly(session, new CloseStatus(1013, "Join interrupted"));
                return;
            }
        }

        try {
        synchronized (room) {
            if (room.terminated || rooms.get(room.id) != room) {
                send(session, map("type", "session-ended", "roomId", roomId,
                        "message", "This collaboration session is no longer available."));
                closeQuietly(session, new CloseStatus(1000, "Collaboration session ended"));
                return;
            }

            WebSocketSession previousSocket = findClientSocket(room, clientId);
            boolean hostProof = hostAuthorization != null
                    && room.hostSubject != null
                    && room.hostSubject.equals(hostAuthorization.subject());

            // Preserve the existing client reconnect behavior for guests: a new
            // socket with the same public participant ID replaces the older one.
            // The host is different because host rights must never be inferred
            // from that public ID; replacing the host requires a matching signed
            // assertion for the room's authenticated host subject.
            boolean replacingHostSocket = previousSocket != null && previousSocket != session && previousSocket == room.host;
            boolean claimingRememberedHostIdentity = "host".equals(room.permissions.get(clientId));
            if ((replacingHostSocket || claimingRememberedHostIdentity) && !hostProof) {
                sendError(session, state, roomId, "HOST_AUTHORIZATION_REJECTED", "join",
                        "Host reconnection requires a valid host authorization. Reopen hosting from the signed-in host session.");
                closeQuietly(session, new CloseStatus(1008, "Host authorization required"));
                return;
            }
            boolean reconnectingHost = previousSocket != null && previousSocket == room.host && hostProof;
            boolean authorizedHostReconnect = hostProof && (room.host == null || !room.host.isOpen());
            boolean isHost = newRoom || authorizedHostReconnect || reconnectingHost;

            if (previousSocket != null && previousSocket != session) {
                // Replace the previous socket for this participant ID. Host
                // replacement is guarded by the signed assertion above. Clear
                // the old mapping first so its close callback cannot mark the
                // newly connected participant as disconnected.
                room.clients.remove(previousSocket);
                ConnectionState previousState = connections.get(previousSocket.getId());
                if (previousState != null) {
                    previousState.roomId = null;
                    previousState.clientId = null;
                }
                closeQuietly(previousSocket, new CloseStatus(4001, "Reconnected"));
            }

            if (!newRoom && room.clients.isEmpty()) {
                try {
                    JsonNode snapshot = message.path("snapshot");
                    sceneMerger.merge(room.id, room.elements, room.files, room.authorship,
                            defaultArray(snapshot.path("elements")), defaultObject(snapshot.path("files")), clientId);
                } catch (CollaborationSceneMerger.MergeException exception) {
                    sendMergeError(session, state, roomId, "join", exception);
                    closeQuietly(session, new CloseStatus(1008, "Invalid initial state"));
                    return;
                } catch (RuntimeException exception) {
                    sendError(session, state, roomId, "INITIAL_SNAPSHOT_REJECTED", "join", "Invalid collaboration scene.");
                    closeQuietly(session, new CloseStatus(1008, "Invalid initial state"));
                    return;
                }
            }

            room.clients.add(session);
            state.roomId = roomId;
            state.clientId = clientId;
            if (isHost || reconnectingHost) {
                room.host = session;
                cancelHostRecovery(room);
                boolean wasRecovering = room.hostDisconnectedAt > 0;
                room.hostDisconnectedAt = 0;
                room.hostRecoveryDeadline = 0;
                if (wasRecovering) broadcast(room, session, map("type", "host-reconnected", "roomId", room.id));
            }

            String permission = session == room.host ? "host" : room.permissions.getOrDefault(clientId, "viewer");
            // Host rights are bound to the live, host-authorized socket, never
            // to a client-supplied identity string alone.
            if (session != room.host && "host".equals(permission)) permission = "viewer";
            room.permissions.put(clientId, permission);
            Map<String, Object> previousPresence = room.presence.get(clientId);
            JsonNode incomingPresence = message.path("presence");
            JsonNode verifiedPresence = session == room.host && room.hostSubject != null
                    ? withDisplayName(incomingPresence, room.hostName) : null;
            room.presence.put(clientId, sanitizePresence(clientId,
                    verifiedPresence == null ? incomingPresence : verifiedPresence, previousPresence, permission));
            String requestState = room.pendingRequests.containsKey(clientId) ? "pending"
                    : ("editor".equals(permission) || previousPresence != null && "editor".equals(previousPresence.get("permission")) ? "approved" : "none");

            Map<String, Object> snapshot = roomSnapshot(room);
            List<Map<String, Object>> chatHistory = filterChatHistory(room.chatMessages, clientId, session == room.host);
            Map<String, Object> joined = new LinkedHashMap<>();
            joined.put("type", "joined");
            joined.put("roomId", room.id);
            joined.put("clientId", clientId);
            joined.put("role", session == room.host ? "host" : "joinee");
            joined.put("permission", permission);
            joined.put("requestState", requestState);
            joined.put("presence", room.clients.size());
            joined.putAll(snapshot);
            joined.put("chatHistory", chatHistory);
            // Serialize the potentially large initial snapshot only once. The prior
            // path serialized it in send() and then serialized it again solely to
            // calculate the diagnostic payload size, adding avoidable CPU and
            // allocation work to every join.
            int joinedPayloadBytes = sendAndMeasure(session, joined);
            long joinDurationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - joinStartedNanos);
            log.info("Collaboration participant joined roomRef={} clientRef={} role={} permission={} participants={} elements={} files={} joinDurationMs={} snapshotPayloadBytes={} reconnectingHost={}",
                    ref(room.id), ref(clientId), session == room.host ? "host" : "joinee", permission,
                    room.clients.size(), room.elements.size(), room.files.size(), joinDurationMs, joinedPayloadBytes,
                    reconnectingHost || authorizedHostReconnect);
            broadcast(room, session, map("type", "presence", "roomId", room.id,
                    "count", room.clients.size(), "participants", new ArrayList<>(room.presence.values())));
        }
        } finally {
            if (newRoom) {
                synchronized (room) {
                    if (room.host != session || !room.clients.contains(session)) {
                        rooms.remove(room.id, room);
                    }
                }
                room.initialized.countDown();
            }
        }
    }

    private void handleJoinedMessage(WebSocketSession session, ConnectionState state, Room room, JsonNode message, String type) {
        String clientId = state.clientId;
        switch (type == null ? "" : type) {
            case "leave" -> {
                removeClient(room, session, true);
                state.roomId = null;
                state.clientId = null;
            }
            case "terminate" -> {
                if (session != room.host) {
                    sendError(session, state, null, "HOST_ONLY", "message", "Only the host can disconnect the collaboration session.");
                    return;
                }
                terminateRoom(room, "The host ended the collaboration session.");
            }
            case "permission:request" -> {
                String permission = room.permissions.getOrDefault(clientId, "viewer");
                if (!"viewer".equals(permission) || room.pendingRequests.containsKey(clientId)) return;
                room.pendingRequests.put(clientId, System.currentTimeMillis());
                Map<String, Object> requester = room.presence.get(clientId);
                if (isOpen(room.host)) {
                    Map<String, Object> safeRequester = requester == null
                            ? map("participantId", clientId, "displayName", "Guest", "color", "#7c3aed", "permission", "viewer")
                            : withPermission(requester, "viewer");
                    send(room.host, map("type", "permission:request", "roomId", room.id, "requester", safeRequester));
                }
            }
            case "permission:decision" -> {
                if (session != room.host) {
                    sendError(session, state, null, "HOST_ONLY", "message", "Only the host can approve or deny edit requests.");
                    return;
                }
                String participantId = text(message, "participantId");
                String decision = text(message, "decision");
                if (participantId == null || participantId.isBlank() || !("approve".equals(decision) || "deny".equals(decision))) return;
                WebSocketSession target = findClientSocket(room, participantId);
                if (target == null) {
                    room.pendingRequests.remove(participantId);
                    return;
                }
                String nextPermission = "approve".equals(decision) ? "editor" : "viewer";
                room.permissions.put(participantId, nextPermission);
                room.pendingRequests.remove(participantId);
                Map<String, Object> participant = room.presence.get(participantId);
                Map<String, Object> nextPresence = participant == null ? null : withPermission(participant, nextPermission);
                if (nextPresence != null) room.presence.put(participantId, nextPresence);
                String requestState = "approve".equals(decision) ? "approved" : "denied";
                send(target, map("type", "permission:result", "roomId", room.id, "participantId", participantId,
                        "decision", decision, "permission", nextPermission, "requestState", requestState));
                Map<String, Object> update = map("type", "permission:update", "roomId", room.id, "clientId", participantId,
                        "permission", nextPermission, "requestState", requestState);
                if (nextPresence != null) update.put("presence", nextPresence);
                broadcast(room, null, update);
            }
            case "permission:revoke" -> {
                if (session != room.host) {
                    sendError(session, state, null, "HOST_ONLY", "message", "Only the host can revoke edit access.");
                    return;
                }
                String participantId = text(message, "participantId");
                if (participantId == null || participantId.isBlank() || participantId.equals(clientId)) return;
                WebSocketSession target = findClientSocket(room, participantId);
                if (target == null) return;
                room.permissions.put(participantId, "viewer");
                room.pendingRequests.remove(participantId);
                Map<String, Object> participant = room.presence.get(participantId);
                Map<String, Object> nextPresence = participant == null ? null : withPermission(participant, "viewer");
                if (nextPresence != null) room.presence.put(participantId, nextPresence);
                send(target, map("type", "permission:result", "roomId", room.id, "participantId", participantId,
                        "decision", "revoke", "permission", "viewer", "requestState", "none"));
                Map<String, Object> update = map("type", "permission:update", "roomId", room.id, "clientId", participantId,
                        "permission", "viewer", "requestState", "none");
                if (nextPresence != null) update.put("presence", nextPresence);
                broadcast(room, null, update);
            }
            case "chat:send" -> handleChat(session, room, message);
            case "presence:update" -> {
                Map<String, Object> current = room.presence.get(clientId);
                Map<String, Object> next = sanitizePresence(clientId, message.path("presence"), current, null);
                room.presence.put(clientId, next);
                broadcast(room, session, map("type", "presence:update", "roomId", room.id, "clientId", clientId, "presence", next));
            }
            case "update" -> handleSceneUpdate(session, room, message, clientId);
            default -> { /* Unknown message types are ignored for protocol compatibility. */ }
        }
    }

    private void handleSceneUpdate(WebSocketSession session, Room room, JsonNode message, String clientId) {
        String permission = room.permissions.getOrDefault(clientId, session == room.host ? "host" : "viewer");
        if (!("host".equals(permission) || "editor".equals(permission))) {
            send(session, map("type", "permission:rejected", "roomId", room.id, "message", "You are currently read-only."));
            return;
        }
        long updateStartedNanos = System.nanoTime();
        int incomingElements = defaultArray(message.path("elements")).size();
        int incomingFiles = defaultObject(message.path("files")).size();
        int incomingPayloadBytes = message.toString().getBytes(StandardCharsets.UTF_8).length;
        try {
            long mergeStartedNanos = System.nanoTime();
            CollaborationSceneMerger.MergeResult accepted = sceneMerger.merge(room.id, room.elements, room.files, room.authorship,
                    defaultArray(message.path("elements")), defaultObject(message.path("files")), clientId);
            long mergeDurationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - mergeStartedNanos);
            if (accepted.elements().isEmpty() && accepted.files().isEmpty()) {
                log.debug("Collaboration sync update ignored roomRef={} clientRef={} incomingElements={} incomingFiles={} payloadBytes={} mergeDurationMs={} totalDurationMs={} reason=no-effective-changes",
                        ref(room.id), ref(clientId), incomingElements, incomingFiles, incomingPayloadBytes, mergeDurationMs,
                        TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - updateStartedNanos));
                return;
            }
            long broadcastStartedNanos = System.nanoTime();
            broadcast(room, session, map("type", "update", "roomId", room.id, "clientId", clientId,
                    "elements", accepted.elements(), "files", accepted.files(), "authorship", accepted.authorship()));
            long broadcastDurationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - broadcastStartedNanos);
            long totalDurationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - updateStartedNanos);
            if (totalDurationMs >= 50 || incomingPayloadBytes >= 64 * 1024) {
                log.info("Collaboration sync update processed roomRef={} clientRef={} incomingElements={} incomingFiles={} acceptedElements={} acceptedFiles={} incomingPayloadBytes={} mergeDurationMs={} broadcastDurationMs={} totalDurationMs={} recipients={}",
                        ref(room.id), ref(clientId), incomingElements, incomingFiles, accepted.elements().size(), accepted.files().size(),
                        incomingPayloadBytes, mergeDurationMs, broadcastDurationMs, totalDurationMs, Math.max(0, room.clients.size() - 1));
            } else {
                log.debug("Collaboration sync update processed roomRef={} clientRef={} incomingElements={} incomingFiles={} acceptedElements={} acceptedFiles={} incomingPayloadBytes={} mergeDurationMs={} broadcastDurationMs={} totalDurationMs={} recipients={}",
                        ref(room.id), ref(clientId), incomingElements, incomingFiles, accepted.elements().size(), accepted.files().size(),
                        incomingPayloadBytes, mergeDurationMs, broadcastDurationMs, totalDurationMs, Math.max(0, room.clients.size() - 1));
            }
            if (!accepted.authorship().isEmpty()) send(session, map("type", "authorship:update", "roomId", room.id, "authorship", accepted.authorship()));
        } catch (CollaborationSceneMerger.MergeException exception) {
            log.warn("Collaboration scene update rejected roomRef={} clientRef={} code={} reason={}",
                    ref(room.id), ref(clientId), exception.code(), exception.reason());
            sendMergeError(session, connections.get(session.getId()), room.id, "update", exception);
        } catch (RuntimeException exception) {
            log.error("Collaboration scene update failed roomRef={} clientRef={} errorType={}",
                    ref(room.id), ref(clientId), exception.getClass().getSimpleName(), exception);
            sendError(session, connections.get(session.getId()), room.id, "SCENE_UPDATE_REJECTED", "update", "Invalid collaboration scene.");
        }
    }

    private void handleChat(WebSocketSession session, Room room, JsonNode message) {
        String clientId = sessionStateClient(session);
        long now = System.currentTimeMillis();
        Deque<Long> recent = room.chatRate.computeIfAbsent(clientId, ignored -> new ArrayDeque<>());
        while (!recent.isEmpty() && now - recent.peekFirst() >= CHAT_RATE_WINDOW_MS) recent.removeFirst();
        if (room.terminated || !room.clients.contains(session) || recent.size() >= CHAT_RATE_LIMIT) {
            send(session, map("type", "chat:error", "roomId", room.id, "message", "Chat rate limit reached or room unavailable."));
            return;
        }
        // Count every chat attempt, including malformed attempts, against the
        // same rate limit used by the previous Node implementation.
        recent.addLast(now);
        String text = text(message, "text");
        text = text == null ? "" : text.trim();
        String audience = text(message, "audience");
        if (text.isEmpty() || text.length() > MAX_CHAT_TEXT_LENGTH || !("everyone".equals(audience) || "host".equals(audience))) {
            send(session, map("type", "chat:error", "roomId", room.id,
                    "message", "Messages must contain 1–" + MAX_CHAT_TEXT_LENGTH + " characters and use a supported audience."));
            return;
        }
        Map<String, Object> senderPresence = room.presence.get(clientId);
        if (senderPresence == null) return;
        boolean isHost = session == room.host;
        String hostId = room.host == null ? "" : sessionStateClient(room.host);
        String requestedRecipientId = text(message, "recipientId");
        Set<String> connected = new LinkedHashSet<>();
        for (WebSocketSession client : room.clients) {
            String id = sessionStateClient(client);
            if (id != null) connected.add(id);
        }
        Set<String> present = new LinkedHashSet<>(room.presence.keySet());
        Set<String> recipients = new LinkedHashSet<>();
        String conversationId = null;
        if ("everyone".equals(audience)) {
            recipients.addAll(connected);
        } else if (isHost) {
            if (requestedRecipientId == null || requestedRecipientId.isBlank() || requestedRecipientId.equals(clientId)
                    || requestedRecipientId.equals(hostId) || !connected.contains(requestedRecipientId) || !present.contains(requestedRecipientId)) {
                send(session, map("type", "chat:error", "roomId", room.id, "message", "Choose a connected participant for the private reply."));
                return;
            }
            recipients.add(clientId);
            recipients.add(requestedRecipientId);
            conversationId = requestedRecipientId;
        } else {
            if (requestedRecipientId != null && !requestedRecipientId.isBlank()) {
                send(session, map("type", "chat:error", "roomId", room.id, "message", "Private messages can only be sent to the host."));
                return;
            }
            if (hostId.isBlank() || !connected.contains(hostId)) {
                send(session, map("type", "chat:error", "roomId", room.id, "message", "The host is not connected."));
                return;
            }
            recipients.add(clientId);
            recipients.add(hostId);
            conversationId = clientId;
        }
        String senderName = String.valueOf(senderPresence.getOrDefault("displayName", "Guest"));
        Map<String, Object> chatMessage = map("id", Long.toString(now, 36) + "-" + UUID.randomUUID().toString().replace("-", "").substring(0, 10),
                "senderId", clientId, "senderName", senderName, "audience", audience,
                "conversationId", conversationId, "text", text, "timestamp", now);
        room.chatMessages.add(chatMessage);
        if (room.chatMessages.size() > MAX_CHAT_HISTORY) room.chatMessages.subList(0, room.chatMessages.size() - MAX_CHAT_HISTORY).clear();
        for (WebSocketSession client : room.clients) {
            String recipientId = sessionStateClient(client);
            if (recipientId != null && recipients.contains(recipientId)) {
                send(client, map("type", "chat:message", "roomId", room.id, "message", chatMessage));
            }
        }
    }

    private void removeClient(Room room, WebSocketSession session, boolean intentional) {
        if (!room.clients.contains(session)) return;
        String clientId = sessionStateClient(session);
        boolean wasHost = room.host == session;
        room.clients.remove(session);
        if (wasHost) {
            if (intentional) {
                terminateRoom(room, "The host ended the collaboration session.");
                return;
            }
            room.host = null;
            room.hostDisconnectedAt = System.currentTimeMillis();
            room.hostRecoveryDeadline = room.hostDisconnectedAt + HOST_RECOVERY_GRACE_MS;
            if (clientId != null && room.presence.containsKey(clientId)) {
                Map<String, Object> current = new LinkedHashMap<>(room.presence.get(clientId));
                current.put("status", "disconnected");
                room.presence.put(clientId, current);
            }
            broadcast(room, null, map("type", "host-disconnected", "roomId", room.id,
                    "deadline", room.hostRecoveryDeadline, "graceMs", HOST_RECOVERY_GRACE_MS));
            broadcast(room, null, map("type", "presence", "roomId", room.id,
                    "count", room.clients.size(), "participants", new ArrayList<>(room.presence.values())));
            scheduleHostRecoveryExpiry(room);
            return;
        }

        if (intentional && clientId != null) {
            room.presence.remove(clientId);
            room.permissions.remove(clientId);
            room.pendingRequests.remove(clientId);
            room.chatRate.remove(clientId);
            broadcast(room, null, map("type", "presence:remove", "roomId", room.id, "clientId", clientId));
        } else if (clientId != null && room.presence.containsKey(clientId)) {
            Map<String, Object> current = new LinkedHashMap<>(room.presence.get(clientId));
            current.put("status", "disconnected");
            room.presence.put(clientId, current);
            broadcast(room, null, map("type", "presence:update", "roomId", room.id,
                    "clientId", clientId, "presence", map("status", "disconnected")));
        }
        if (room.clients.isEmpty() && room.presence.isEmpty()) {
            room.chatMessages.clear();
            room.chatRate.clear();
            rooms.remove(room.id, room);
            return;
        }
        broadcast(room, null, map("type", "presence", "roomId", room.id,
                "count", room.clients.size(), "participants", new ArrayList<>(room.presence.values())));
    }

    /**
     * Every host disconnect gets a monotonically increasing recovery generation.
     * A cancelled/stale scheduled task can therefore never terminate a room after
     * a later disconnect/reconnect cycle has superseded it.
     * Caller must hold the room monitor.
     */
    private void scheduleHostRecoveryExpiry(Room room) {
        cancelHostRecovery(room);
        long generation = ++room.hostRecoveryGeneration;
        long expectedDeadline = room.hostRecoveryDeadline;
        room.hostRecoveryTask = scheduler.schedule(
                () -> expireHostRecovery(room, generation, expectedDeadline),
                HOST_RECOVERY_GRACE_MS, TimeUnit.MILLISECONDS);
    }

    /** Caller must hold the room monitor. */
    private void cancelHostRecovery(Room room) {
        room.hostRecoveryGeneration++;
        if (room.hostRecoveryTask != null) room.hostRecoveryTask.cancel(false);
        room.hostRecoveryTask = null;
    }

    private void expireHostRecovery(Room room, long generation, long expectedDeadline) {
        synchronized (room) {
            // Check both the generation and registry identity. Cancellation alone is
            // insufficient because a scheduled task may already have started.
            if (room.terminated || rooms.get(room.id) != room
                    || room.hostRecoveryGeneration != generation
                    || room.hostDisconnectedAt == 0
                    || room.hostRecoveryDeadline != expectedDeadline
                    || (room.host != null && room.host.isOpen())) {
                log.debug("Collaboration stale host recovery expiry ignored roomRef={} generation={} currentGeneration={} hostPresent={} roomRegistered={}",
                        ref(room.id), generation, room.hostRecoveryGeneration, room.host != null, rooms.get(room.id) == room);
                return;
            }
            // A socket can be assigned as host only while holding this same room
            // monitor. A closed-but-not-yet-cleaned socket is not a recovered host.
            if (room.host != null) room.host = null;
            log.info("Collaboration host recovery deadline expired roomRef={} recoveryGraceMs={} connectedParticipants={} generation={}",
                    ref(room.id), HOST_RECOVERY_GRACE_MS, room.clients.size(), generation);
            terminateRoom(room, "The collaboration session ended because the host could not reconnect in time.");
        }
    }

    private void terminateRoom(Room room, String reason) {
        if (room == null || room.terminated) return;
        room.terminated = true;
        cancelHostRecovery(room);
        room.hostDisconnectedAt = 0;
        room.hostRecoveryDeadline = 0;
        room.chatMessages.clear();
        room.chatRate.clear();
        synchronized (registryLock) {
            terminatedRooms.put(room.id, System.currentTimeMillis());
            trimTerminatedMarkers();
        }
        for (WebSocketSession client : new ArrayList<>(room.clients)) {
            send(client, map("type", "session-ended", "roomId", room.id, "message", reason));
            closeQuietly(client, new CloseStatus(1000, "Collaboration session ended"));
        }
        room.clients.clear();
        room.presence.clear();
        rooms.remove(room.id, room);
    }

    private void broadcast(Room room, WebSocketSession sender, Object message) {
        // Encode once per broadcast. Re-serializing an image-heavy scene update
        // for every recipient multiplies CPU and allocation costs by room size.
        boolean sceneUpdate = message instanceof Map<?, ?> values && "update".equals(values.get("type"));
        long serializationStartedNanos = System.nanoTime();
        final String json;
        try {
            json = mapper.writeValueAsString(message);
        } catch (IOException exception) {
            log.error("Collaboration broadcast serialization failed roomRef={} errorType={}",
                    ref(room.id), exception.getClass().getSimpleName(), exception);
            if (sender != null) {
                sendError(sender, connections.get(sender.getId()), room.id, "BROADCAST_SERIALIZATION_FAILED",
                        "message", "The collaboration update could not be serialized. Please retry.");
            }
            return;
        }
        long serializationDurationMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - serializationStartedNanos);
        long sendStartedNanos = System.nanoTime();
        int recipients = 0;
        for (WebSocketSession client : new ArrayList<>(room.clients)) {
            if (client != sender && client.isOpen()) {
                recipients++;
                sendSerialized(client, json);
            }
        }
        if (sceneUpdate) {
            log.debug("Collaboration sync broadcast roomRef={} senderRef={} recipients={} payloadBytes={} serializationDurationMs={} sendDurationMs={} totalDurationMs={}",
                    ref(room.id), sender == null ? "none" : ref(sender.getId()), recipients,
                    json.getBytes(StandardCharsets.UTF_8).length, serializationDurationMs,
                    TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - sendStartedNanos),
                    TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - serializationStartedNanos));
        }
    }

    private void sendError(WebSocketSession session, ConnectionState state, String roomId, String code, String phase, String message) {
        Map<String, Object> error = map("type", "error", "code", code, "phase", phase, "message", message);
        if (roomId != null) error.put("roomId", roomId);
        send(session, error);
    }

    private void sendMergeError(WebSocketSession session, ConnectionState state, String roomId, String phase,
            CollaborationSceneMerger.MergeException exception) {
        sendError(session, state, roomId, exception.code(), phase, exception.getMessage());
    }

    private int sendAndMeasure(WebSocketSession session, Object message) {
        if (session == null || !session.isOpen()) return -1;
        try {
            String json = mapper.writeValueAsString(message);
            int payloadBytes = json.getBytes(StandardCharsets.UTF_8).length;
            sendSerialized(session, json);
            return payloadBytes;
        } catch (IOException exception) {
            log.warn("Collaboration message serialization failed connectionRef={} errorType={}",
                    ref(session.getId()), exception.getClass().getSimpleName());
            closeQuietly(session, CloseStatus.SERVER_ERROR);
            return -1;
        }
    }

    private void send(WebSocketSession session, Object message) {
        if (session == null || !session.isOpen()) return;
        final String json;
        try {
            json = mapper.writeValueAsString(message);
        } catch (IOException exception) {
            log.warn("Collaboration message serialization failed connectionRef={} errorType={}",
                    ref(session.getId()), exception.getClass().getSimpleName());
            closeQuietly(session, CloseStatus.SERVER_ERROR);
            return;
        }
        sendSerialized(session, json);
    }

    private void sendSerialized(WebSocketSession session, String json) {
        if (session == null || !session.isOpen()) return;
        try {
            synchronized (session) {
                if (session.isOpen()) session.sendMessage(new TextMessage(json));
            }
        } catch (IOException | IllegalStateException exception) {
            log.warn("Collaboration WebSocket send failed connectionRef={} errorType={}",
                    ref(session.getId()), exception.getClass().getSimpleName());
            closeQuietly(session, CloseStatus.SERVER_ERROR);
        }
    }

    private Map<String, Object> roomSnapshot(Room room) {
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("name", room.name);
        List<JsonNode> elements = new ArrayList<>();
        room.elements.values().forEach(value -> elements.add(value.deepCopy()));
        snapshot.put("elements", elements);
        Map<String, JsonNode> files = new LinkedHashMap<>();
        room.files.forEach((key, value) -> files.put(key, value.deepCopy()));
        snapshot.put("files", files);
        Map<String, Map<String, String>> authorship = new LinkedHashMap<>();
        room.authorship.forEach((key, value) -> authorship.put(key, new LinkedHashMap<>(value)));
        snapshot.put("authorship", authorship);
        snapshot.put("participants", new ArrayList<>(room.presence.values()));
        return snapshot;
    }

    private static List<Map<String, Object>> filterChatHistory(List<Map<String, Object>> messages, String clientId, boolean isHost) {
        List<Map<String, Object>> result = new ArrayList<>();
        for (Map<String, Object> message : messages) {
            if ("everyone".equals(message.get("audience")) || isHost || clientId.equals(message.get("conversationId"))) {
                result.add(new LinkedHashMap<>(message));
            }
        }
        return result;
    }

    private Map<String, Object> sanitizePresence(String clientId, JsonNode source, Map<String, Object> previous, String permission) {
        String displayName = text(source, "displayName");
        displayName = displayName == null || displayName.trim().isEmpty()
                ? String.valueOf(previous == null ? "Guest" : previous.getOrDefault("displayName", "Guest"))
                : displayName.trim().substring(0, Math.min(MAX_DISPLAY_NAME_LENGTH, displayName.trim().length()));
        String color = text(source, "color");
        if (color == null || !color.matches("#[0-9a-fA-F]{6}")) color = String.valueOf(previous == null ? "#7c3aed" : previous.getOrDefault("color", "#7c3aed"));

        Object cursor;
        JsonNode sourceCursor = source == null ? null : source.get("cursor");
        if (sourceCursor != null && sourceCursor.isObject()
                && sourceCursor.has("x") && sourceCursor.has("y")
                && finiteNumber(sourceCursor.get("x")) && finiteNumber(sourceCursor.get("y"))) {
            cursor = map("x", sourceCursor.get("x").numberValue(), "y", sourceCursor.get("y").numberValue());
        } else if (sourceCursor != null && sourceCursor.isNull()) {
            cursor = null;
        } else {
            cursor = previous == null ? null : previous.getOrDefault("cursor", null);
        }

        String activity = text(source, "activity");
        if (activity == null || !PRESENCE_ACTIVITIES.contains(activity)) {
            Object previousActivity = previous == null ? null : previous.get("activity");
            activity = previousActivity instanceof String value && PRESENCE_ACTIVITIES.contains(value)
                    ? value
                    : "idle";
        }
        List<String> selected = new ArrayList<>();
        JsonNode selectedNode = source == null ? null : source.get("selectedElementIds");
        if (selectedNode instanceof ArrayNode selectedArray) {
            for (JsonNode item : selectedArray) if (item.isTextual() && selected.size() < 100) selected.add(item.textValue());
        } else if (previous != null && previous.get("selectedElementIds") instanceof List<?> old) {
            for (Object item : old) if (item instanceof String value && selected.size() < 100) selected.add(value);
        }
        long joinedAt = previous != null && previous.get("joinedAt") instanceof Number number && number.longValue() > 0
                ? number.longValue() : System.currentTimeMillis();
        Map<String, Object> result = map("participantId", clientId, "displayName", displayName, "color", color,
                "cursor", cursor, "activity", activity, "selectedElementIds", selected,
                "joinedAt", joinedAt, "status", "connected",
                "permission", permission != null ? permission : String.valueOf(previous == null ? "viewer" : previous.getOrDefault("permission", "viewer")));
        return result;
    }

    private static boolean finiteNumber(JsonNode node) {
        return node != null && node.isNumber() && Double.isFinite(node.doubleValue());
    }

    private static JsonNode defaultArray(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode() || node.isBoolean() && !node.booleanValue()
                || node.isNumber() && node.doubleValue() == 0 || node.isTextual() && node.textValue().isEmpty()) {
            return com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.arrayNode();
        }
        return node;
    }

    private static JsonNode defaultObject(JsonNode node) {
        if (node == null || node.isNull() || node.isMissingNode() || node.isBoolean() && !node.booleanValue()
                || node.isNumber() && node.doubleValue() == 0 || node.isTextual() && node.textValue().isEmpty()) {
            return com.fasterxml.jackson.databind.node.JsonNodeFactory.instance.objectNode();
        }
        return node;
    }

    private JsonNode withDisplayName(JsonNode source, String displayName) {
        ObjectNode result = source != null && source.isObject() ? ((ObjectNode) source).deepCopy() : mapper.createObjectNode();
        result.put("displayName", displayName);
        return result;
    }

    private static Map<String, Object> withPermission(Map<String, Object> source, String permission) {
        Map<String, Object> result = new LinkedHashMap<>(source);
        result.put("permission", permission);
        return result;
    }

    private WebSocketSession findClientSocket(Room room, String clientId) {
        for (WebSocketSession client : room.clients) if (clientId.equals(sessionStateClient(client))) return client;
        return null;
    }

    private String sessionStateClient(WebSocketSession session) {
        ConnectionState state = session == null ? null : connections.get(session.getId());
        return state == null ? null : state.clientId;
    }

    private static boolean isOpen(WebSocketSession session) { return session != null && session.isOpen(); }
    private static String phase(ConnectionState state) { return state != null && state.roomId != null ? "session" : "join"; }
    private static String safeType(String type) { return type == null ? "unknown" : type.length() > 40 ? type.substring(0, 40) : type; }
    private static String safeReason(String reason) { return reason == null ? "" : reason.length() > 160 ? reason.substring(0, 160) : reason; }
    private static String ref(String value) { return value == null ? "none" : value.length() <= 8 ? value : value.substring(value.length() - 8); }

    private static String text(JsonNode node, String field) {
        JsonNode value = node == null ? null : node.get(field);
        return value != null && value.isTextual() ? value.textValue() : null;
    }

    private static Map<String, Object> map(Object... pairs) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i + 1 < pairs.length; i += 2) result.put(String.valueOf(pairs[i]), pairs[i + 1]);
        return result;
    }

    private void closeQuietly(WebSocketSession session, CloseStatus status) {
        try { if (session != null && session.isOpen()) session.close(status); }
        catch (IOException exception) { log.debug("WebSocket close failed connectionRef={} errorType={}", ref(session == null ? null : session.getId()), exception.getClass().getSimpleName()); }
    }

    private void pruneTerminatedMarkers() {
        long cutoff = System.currentTimeMillis() - TERMINATED_ROOM_TTL_MS;
        terminatedRooms.entrySet().removeIf(entry -> entry.getValue() < cutoff);
    }

    private void trimTerminatedMarkers() {
        if (terminatedRooms.size() <= MAX_TERMINATED_ROOM_MARKERS) return;
        long removeCount = terminatedRooms.size() - MAX_TERMINATED_ROOM_MARKERS;
        terminatedRooms.entrySet().stream().sorted(Map.Entry.comparingByValue()).limit(removeCount)
                .map(Map.Entry::getKey).toList().forEach(terminatedRooms::remove);
    }

    public int activeRoomCount() { return rooms.size(); }

    @PreDestroy
    public void shutdown() {
        scheduler.shutdownNow();
        heartbeatScheduler.shutdownNow();
        for (Room room : rooms.values()) {
            synchronized (room) {
                room.terminated = true;
                cancelHostRecovery(room);
                for (WebSocketSession session : new ArrayList<>(room.clients)) closeQuietly(session, CloseStatus.GOING_AWAY);
                room.clients.clear();
            }
        }
        rooms.clear();
        connections.clear();
    }

    private static final class ConnectionState {
        private volatile String roomId;
        private volatile String clientId;
    }

    private static final class Room {
        private final String id;
        private final String name;
        private final String hostSubject;
        private final String hostName;
        private final CountDownLatch initialized = new CountDownLatch(1);
        private final Set<WebSocketSession> clients = new LinkedHashSet<>();
        private final Map<String, JsonNode> elements = new LinkedHashMap<>();
        private final Map<String, JsonNode> files = new LinkedHashMap<>();
        private final Map<String, Map<String, String>> authorship = new LinkedHashMap<>();
        private final Map<String, String> permissions = new LinkedHashMap<>();
        private final Map<String, Long> pendingRequests = new LinkedHashMap<>();
        private final Map<String, Map<String, Object>> presence = new LinkedHashMap<>();
        private final List<Map<String, Object>> chatMessages = new ArrayList<>();
        private final Map<String, Deque<Long>> chatRate = new LinkedHashMap<>();
        private WebSocketSession host;
        private boolean terminated;
        private long hostDisconnectedAt;
        private long hostRecoveryDeadline;
        private long hostRecoveryGeneration;
        private ScheduledFuture<?> hostRecoveryTask;
        private Room(String id, String name, String hostSubject, String hostName) {
            this.id = id; this.name = name; this.hostSubject = hostSubject; this.hostName = hostName;
        }
    }
}
