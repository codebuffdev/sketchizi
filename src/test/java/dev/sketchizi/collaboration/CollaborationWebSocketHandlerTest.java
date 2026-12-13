package dev.sketchizi.collaboration;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PingMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;

class CollaborationWebSocketHandlerTest {
    private static final String SECRET = "test-only-shared-secret-with-at-least-32-bytes";
    private static final String ROOM = "room_123456789012345678901234";
    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, List<String>> outbound = new ConcurrentHashMap<>();
    private CollaborationWebSocketHandler handler;

    @BeforeEach
    void setUp() {
        handler = new CollaborationWebSocketHandler(mapper,
                new CollaborationHostAuthorizationVerifier(SECRET, mapper), new CollaborationSceneMerger(), SECRET);
    }

    @AfterEach
    void tearDown() { handler.shutdown(); }

    @Test
    void emptyCanvasHostCreationAndGuestJoinCompleteTheProtocol() throws Exception {
        WebSocketSession host = connect("host-socket");
        send(host, map("type", "join", "roomId", ROOM, "clientId", "client-host-0001",
                "sessionName", "Test session", "hostAuthorizationToken", hostToken(ROOM),
                "snapshot", map("elements", List.of(), "files", Map.of()),
                "presence", map("displayName", "Client supplied", "color", "#123456")));
        JsonNode hostJoined = lastOfType(host, "joined");
        assertNotNull(hostJoined);
        assertEquals("host", hostJoined.path("role").asText());
        assertEquals("host", hostJoined.path("permission").asText());
        assertEquals(0, hostJoined.path("elements").size());
        assertEquals(1, handler.activeRoomCount());

        WebSocketSession guest = connect("guest-socket");
        send(guest, map("type", "join", "roomId", ROOM, "clientId", "client-guest-0001",
                "snapshot", map("elements", List.of(), "files", Map.of()),
                "presence", map("displayName", "Guest", "color", "#abcdef")));
        JsonNode guestJoined = lastOfType(guest, "joined");
        assertNotNull(guestJoined);
        assertEquals("joinee", guestJoined.path("role").asText());
        assertEquals("viewer", guestJoined.path("permission").asText());
        assertEquals(2, guestJoined.path("participants").size());
    }


    @Test
    void heartbeatSendsProtocolPingToConnectedParticipants() throws Exception {
        WebSocketSession host = connect("heartbeat-host");
        send(host, map("type", "join", "roomId", ROOM, "clientId", "client-host-0001",
                "sessionName", "Heartbeat", "hostAuthorizationToken", hostToken(ROOM),
                "snapshot", map("elements", List.of(), "files", Map.of()),
                "presence", map("displayName", "Host", "color", "#123456")));
        assertNotNull(lastOfType(host, "joined"));

        handler.sendHeartbeats();

        verify(host).sendMessage(any(PingMessage.class));
    }

    @Test
    void missingNullOrUnsupportedPresenceActivityFallsBackToIdle() throws Exception {
        WebSocketSession host = connect("presence-default-host");
        send(host, map("type", "join", "roomId", ROOM, "clientId", "client-host-0001",
                "sessionName", "Presence defaults", "hostAuthorizationToken", hostToken(ROOM),
                "snapshot", map("elements", List.of(), "files", Map.of()),
                "presence", map("displayName", "Host", "color", "#123456")));

        JsonNode joined = lastOfType(host, "joined");
        assertNotNull(joined);
        assertEquals("idle", joined.path("participants").get(0).path("activity").asText());

        WebSocketSession guest = connect("presence-default-guest");
        send(guest, map("type", "join", "roomId", ROOM, "clientId", "client-guest-0001",
                "snapshot", map("elements", List.of(), "files", Map.of()),
                "presence", map("displayName", "Guest", "color", "#abcdef")));
        assertNotNull(lastOfType(guest, "joined"));

        send(guest, map("type", "presence:update", "roomId", ROOM, "clientId", "client-guest-0001",
                "presence", map("activity", null)));
        JsonNode nullActivityUpdate = lastOfType(host, "presence:update");
        assertNotNull(nullActivityUpdate);
        assertEquals("idle", nullActivityUpdate.path("presence").path("activity").asText());

        send(guest, map("type", "presence:update", "roomId", ROOM, "clientId", "client-guest-0001",
                "presence", map("activity", "not-a-supported-activity")));
        JsonNode unsupportedActivityUpdate = lastOfType(host, "presence:update");
        assertNotNull(unsupportedActivityUpdate);
        assertEquals("idle", unsupportedActivityUpdate.path("presence").path("activity").asText());
    }

    @Test
    void rejectedInitialSnapshotDoesNotLeaveAnOrphanedRoom() throws Exception {
        WebSocketSession host = connect("invalid-snapshot-host");
        send(host, map("type", "join", "roomId", ROOM, "clientId", "client-host-0001",
                "sessionName", "Invalid snapshot", "hostAuthorizationToken", hostToken(ROOM),
                "snapshot", map("elements", List.of(map("id", "missing-version")), "files", Map.of())));

        JsonNode error = lastOfType(host, "error");
        assertNotNull(error);
        assertEquals("SCENE_UPDATE_REJECTED", error.path("code").asText());
        assertEquals(0, handler.activeRoomCount());
    }

    @Test
    void aGuestCannotCreateARoomWithoutAValidHostAssertion() throws Exception {
        WebSocketSession guest = connect("untrusted-socket");
        send(guest, map("type", "join", "roomId", ROOM, "clientId", "client-guest-0001",
                "sessionName", "Should not be created", "snapshot", map("elements", List.of(), "files", Map.of())));
        JsonNode error = lastOfType(guest, "error");
        assertNotNull(error);
        assertEquals("HOST_AUTHORIZATION_REJECTED", error.path("code").asText());
        assertEquals(0, handler.activeRoomCount());
        verify(guest).close(any(CloseStatus.class));
    }

    @Test
    void aSecondSocketCannotHijackTheActiveHostUsingItsPublicClientId() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        WebSocketSession impostor = connect("impostor-socket");
        send(impostor, map("type", "join", "roomId", ROOM, "clientId", "client-host-0001",
                "snapshot", map("elements", List.of(), "files", Map.of())));
        JsonNode error = lastOfType(impostor, "error");
        assertNotNull(error);
        assertEquals("HOST_AUTHORIZATION_REJECTED", error.path("code").asText());
        assertEquals("host", lastOfType(host, "joined").path("role").asText());
        assertEquals(1, handler.activeRoomCount());
    }


    @Test
    void disconnectedHostIdentityCannotBeClaimedWithoutAValidHostAssertion() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        WebSocketSession guest = connect("guest-socket");
        joinGuest(guest);
        handler.afterConnectionClosed(host, CloseStatus.NO_CLOSE_FRAME);

        WebSocketSession impostor = connect("impostor-socket");
        send(impostor, map("type", "join", "roomId", ROOM, "clientId", "client-host-0001",
                "snapshot", map("elements", List.of(), "files", Map.of())));

        assertEquals("HOST_AUTHORIZATION_REJECTED", lastOfType(impostor, "error").path("code").asText());
        assertEquals("host-disconnected", lastOfType(guest, "host-disconnected").path("type").asText());
        assertEquals(1, handler.activeRoomCount());
    }

    @Test
    void reconnectingGuestReplacesItsPriorSocketWithoutLosingEditorPermission() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        WebSocketSession guest = connect("guest-socket");
        joinGuest(guest);
        send(guest, map("type", "permission:request", "roomId", ROOM, "clientId", "client-guest-0001"));
        send(host, map("type", "permission:decision", "roomId", ROOM, "clientId", "client-host-0001",
                "participantId", "client-guest-0001", "decision", "approve"));

        WebSocketSession reconnectedGuest = connect("guest-reconnected-socket");
        joinGuest(reconnectedGuest);

        assertEquals("joinee", lastOfType(reconnectedGuest, "joined").path("role").asText());
        assertEquals("editor", lastOfType(reconnectedGuest, "joined").path("permission").asText());
        assertNull(lastOfType(guest, "session-ended"));
        assertEquals(2, lastOfType(reconnectedGuest, "joined").path("presence").asInt());
    }

    @Test
    void editsAreReadOnlyUntilTheHostApprovesAndThenSynchronize() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        WebSocketSession guest = connect("guest-socket");
        joinGuest(guest);

        Map<String, Object> element = map("id", "rectangle-1", "version", 1, "versionNonce", 11,
                "isDeleted", false, "x", 25, "y", 40);
        send(guest, map("type", "update", "roomId", ROOM, "clientId", "client-guest-0001",
                "elements", List.of(element), "files", Map.of()));
        assertNotNull(lastOfType(guest, "permission:rejected"));
        assertNull(lastOfType(host, "update"));

        send(guest, map("type", "permission:request", "roomId", ROOM, "clientId", "client-guest-0001"));
        assertNotNull(lastOfType(host, "permission:request"));
        send(host, map("type", "permission:decision", "roomId", ROOM, "clientId", "client-host-0001",
                "participantId", "client-guest-0001", "decision", "approve"));
        assertEquals("editor", lastOfType(guest, "permission:result").path("permission").asText());

        send(guest, map("type", "update", "roomId", ROOM, "clientId", "client-guest-0001",
                "elements", List.of(element), "files", Map.of()));
        assertNotNull(lastOfType(host, "update"));
        assertEquals("client-guest-0001", lastOfType(guest, "authorship:update").path("authorship").path("rectangle-1").path("createdBy").asText());
    }

    @Test
    void malformedMessagesReturnAnExplicitErrorInsteadOfSilentlyHanging() throws Exception {
        WebSocketSession session = connect("malformed-socket");
        handler.handleTextMessage(session, new TextMessage("{not-json"));
        JsonNode error = lastOfType(session, "error");
        assertNotNull(error);
        assertEquals("MALFORMED_JSON", error.path("code").asText());
        assertEquals("join", error.path("phase").asText());
    }

    @Test
    void hostReconnectsWithinTheRecoveryWindowAndGuestsAreNotified() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        WebSocketSession guest = connect("guest-socket");
        joinGuest(guest);

        handler.afterConnectionClosed(host, CloseStatus.NO_CLOSE_FRAME);
        assertEquals(1, handler.activeRoomCount());
        WebSocketSession recoveredHost = connect("recovered-host-socket");
        joinHost(recoveredHost);
        assertEquals("host", lastOfType(recoveredHost, "joined").path("role").asText());
        assertNotNull(lastOfType(guest, "host-reconnected"));
        assertEquals(1, handler.activeRoomCount());
    }

    @Test
    void joineeDisconnectDoesNotStartHostRecoveryOrRemoveTheRoom() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        WebSocketSession guest = connect("guest-socket");
        joinGuest(guest);

        handler.afterConnectionClosed(guest, CloseStatus.NO_CLOSE_FRAME);

        // The host remains active and can continue using the same room.
        send(host, map("type", "presence:update", "roomId", ROOM, "clientId", "client-host-0001",
                "presence", map("activity", "drawing")));
        assertEquals(1, handler.activeRoomCount());
        assertNull(lastOfType(host, "host-disconnected"));
        assertNull(lastOfType(host, "session-ended"));
    }

    @Test
    void hostReconnectCancelsRecoveryAndAJoineeCanStillUseTheSameRoom() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        WebSocketSession guest = connect("guest-socket");
        joinGuest(guest);

        handler.afterConnectionClosed(host, CloseStatus.NO_CLOSE_FRAME);
        WebSocketSession recoveredHost = connect("recovered-host-socket");
        joinHost(recoveredHost);

        // Exercise the room after recovery; stale recovery work must not have
        // removed the room or invalidated the recovered host's connection.
        send(recoveredHost, map("type", "presence:update", "roomId", ROOM, "clientId", "client-host-0001",
                "presence", map("activity", "editing/moving")));
        assertEquals(1, handler.activeRoomCount());
        assertNull(lastOfType(recoveredHost, "session-ended"));
        assertNotNull(lastOfType(guest, "host-reconnected"));
    }

    @Test
    void hostTerminationEndsTheRoomAndNotifiesConnectedParticipants() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        WebSocketSession guest = connect("guest-socket");
        joinGuest(guest);
        send(host, map("type", "terminate", "roomId", ROOM, "clientId", "client-host-0001"));
        assertNotNull(lastOfType(host, "session-ended"));
        assertNotNull(lastOfType(guest, "session-ended"));
        assertEquals(0, handler.activeRoomCount());
    }

    @Test
    void aTerminatedRoomCannotBeRecreatedImmediatelyWithTheSameRoomId() throws Exception {
        WebSocketSession host = connect("host-socket");
        joinHost(host);
        send(host, map("type", "terminate", "roomId", ROOM, "clientId", "client-host-0001"));
        assertEquals(0, handler.activeRoomCount());

        WebSocketSession attemptedRecreation = connect("recreation-socket");
        send(attemptedRecreation, map("type", "join", "roomId", ROOM, "clientId", "client-host-0001",
                "sessionName", "Should remain ended", "hostAuthorizationToken", hostToken(ROOM),
                "snapshot", map("elements", List.of(), "files", Map.of())));

        assertNotNull(lastOfType(attemptedRecreation, "session-ended"));
        assertEquals(0, handler.activeRoomCount());
    }

    private void joinHost(WebSocketSession host) throws Exception {
        send(host, map("type", "join", "roomId", ROOM, "clientId", "client-host-0001",
                "sessionName", "Test session", "hostAuthorizationToken", hostToken(ROOM),
                "snapshot", map("elements", List.of(), "files", Map.of()),
                "presence", map("displayName", "Host", "color", "#123456")));
        assertNotNull(lastOfType(host, "joined"));
    }

    private void joinGuest(WebSocketSession guest) throws Exception {
        send(guest, map("type", "join", "roomId", ROOM, "clientId", "client-guest-0001",
                "snapshot", map("elements", List.of(), "files", Map.of()),
                "presence", map("displayName", "Guest", "color", "#abcdef")));
        assertNotNull(lastOfType(guest, "joined"));
    }

    private WebSocketSession connect(String id) throws Exception {
        WebSocketSession session = mock(WebSocketSession.class);
        when(session.getId()).thenReturn(id);
        when(session.isOpen()).thenReturn(true);
        when(session.getHandshakeHeaders()).thenReturn(new HttpHeaders());
        outbound.put(id, new ArrayList<>());
        doAnswer(invocation -> {
            WebSocketMessage<?> message = invocation.getArgument(0);
            if (message instanceof TextMessage textMessage) outbound.get(id).add(textMessage.getPayload());
            return null;
        }).when(session).sendMessage(any(WebSocketMessage.class));
        handler.afterConnectionEstablished(session);
        return session;
    }

    private void send(WebSocketSession session, Object message) throws Exception {
        handler.handleTextMessage(session, new TextMessage(mapper.writeValueAsString(message)));
    }

    private JsonNode lastOfType(WebSocketSession session, String type) throws Exception {
        List<String> messages = outbound.get(session.getId());
        if (messages == null) return null;
        for (int index = messages.size() - 1; index >= 0; index--) {
            JsonNode node = mapper.readTree(messages.get(index));
            if (type.equals(node.path("type").asText())) return node;
        }
        return null;
    }

    private String hostToken(String roomId) throws Exception {
        long expiry = System.currentTimeMillis() / 1000L + 300L;
        String payload = Base64.getUrlEncoder().withoutPadding().encodeToString(mapper.writeValueAsBytes(Map.of(
                "aud", "sketchizi-collaboration-host", "sub", "google-subject-123", "name", "Verified Host",
                "roomId", roomId, "exp", expiry)));
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String signature = Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.US_ASCII)));
        return payload + "." + signature;
    }

    private static Map<String, Object> map(Object... values) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i + 1 < values.length; i += 2) result.put(String.valueOf(values[i]), values[i + 1]);
        return result;
    }
}
