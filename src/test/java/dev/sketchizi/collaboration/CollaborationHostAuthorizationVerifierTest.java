package dev.sketchizi.collaboration;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;

class CollaborationHostAuthorizationVerifierTest {
    private static final String SECRET = "test-only-shared-secret-with-at-least-32-bytes";
    private static final String ROOM = "room_123456789012345678901234";
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void verifiesTheSameRoomBoundTokenIssuedByTheAuthService() throws Exception {
        CollaborationHostAuthorizationVerifier verifier = new CollaborationHostAuthorizationVerifier(SECRET, mapper);
        var result = verifier.inspect(token(ROOM, System.currentTimeMillis() / 1000L + 300L), ROOM);
        assertTrue(result.accepted());
        assertEquals("google-subject-123", result.authorization().subject());
        assertEquals("Verified Host", result.authorization().name());
    }

    @Test
    void rejectsInvalidSecretSignatureRoomAudienceAndExpiry() throws Exception {
        CollaborationHostAuthorizationVerifier verifier = new CollaborationHostAuthorizationVerifier(SECRET, mapper);
        String valid = token(ROOM, System.currentTimeMillis() / 1000L + 300L);
        assertEquals("server-secret-missing-or-too-short",
                new CollaborationHostAuthorizationVerifier("short", mapper).inspect(valid, ROOM).reason());
        assertEquals("claim-room-mismatch", verifier.inspect(valid, "another_room_123456789012345678").reason());
        assertEquals("credential-signature-invalid", verifier.inspect(valid + "x", ROOM).reason());
        assertEquals("credential-expired-or-expiry-invalid",
                verifier.inspect(token(ROOM, System.currentTimeMillis() / 1000L - 5), ROOM).reason());
        assertEquals("claim-audience-invalid",
                verifier.inspect(token(ROOM, System.currentTimeMillis() / 1000L + 100, "another-audience"), ROOM).reason());
    }

    private String token(String room, long expiry) throws Exception { return token(room, expiry, "sketchizi-collaboration-host"); }
    private String token(String room, long expiry, String audience) throws Exception {
        String payload = Base64.getUrlEncoder().withoutPadding().encodeToString(mapper.writeValueAsBytes(
                java.util.Map.of("aud", audience, "sub", "google-subject-123", "name", "Verified Host", "roomId", room, "exp", expiry)));
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String signature = Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(payload.getBytes(StandardCharsets.US_ASCII)));
        return payload + "." + signature;
    }
}
