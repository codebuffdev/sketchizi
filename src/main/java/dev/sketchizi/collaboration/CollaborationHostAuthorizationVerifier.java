package dev.sketchizi.collaboration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Verifies the exact short-lived HMAC host assertion issued by the auth API. */
@Component
public final class CollaborationHostAuthorizationVerifier {
    private static final String AUDIENCE = "sketchizi-collaboration-host";
    private final String secret;
    private final ObjectMapper mapper;

    public CollaborationHostAuthorizationVerifier(
            @Value("${COLLAB_HOST_TOKEN_SECRET:}") String secret,
            ObjectMapper mapper) {
        this.secret = secret == null ? "" : secret;
        this.mapper = mapper;
    }

    public Verification inspect(String token, String roomId) {
        if (secret.getBytes(StandardCharsets.UTF_8).length < 32) return Verification.rejected("server-secret-missing-or-too-short");
        if (token == null || token.isEmpty()) return Verification.rejected("host-credential-missing");
        if (token.length() > 4096) return Verification.rejected("host-credential-too-large");
        String[] parts = token.split("\\.", -1);
        if (parts.length != 2 || parts[0].isEmpty() || parts[1].isEmpty()) return Verification.rejected("credential-format-invalid");

        final JsonNode claims;
        try {
            byte[] suppliedSignature = Base64.getUrlDecoder().decode(parts[1]);
            byte[] expectedSignature = sign(parts[0]);
            if (suppliedSignature.length != expectedSignature.length || !MessageDigest.isEqual(suppliedSignature, expectedSignature)) {
                return Verification.rejected("credential-signature-invalid");
            }
            claims = mapper.readTree(Base64.getUrlDecoder().decode(parts[0]));
        } catch (Exception exception) {
            return Verification.rejected("credential-payload-invalid");
        }

        if (claims == null || !claims.isObject() || !AUDIENCE.equals(text(claims, "aud"))) return Verification.rejected("claim-audience-invalid");
        String subject = text(claims, "sub");
        if (subject == null || subject.trim().isEmpty()) return Verification.rejected("claim-subject-invalid");
        String name = text(claims, "name");
        if (name == null || name.trim().isEmpty() || name.trim().length() > 48) return Verification.rejected("claim-display-name-invalid");
        if (!roomId.equals(text(claims, "roomId"))) return Verification.rejected("claim-room-mismatch");
        JsonNode expiryNode = claims.get("exp");
        if (expiryNode == null || !expiryNode.isIntegralNumber() || !expiryNode.canConvertToLong()) return Verification.rejected("credential-expired-or-expiry-invalid");
        long expiry = expiryNode.longValue();
        long now = System.currentTimeMillis() / 1000L;
        if (expiry <= now || expiry > now + 301L) return Verification.rejected("credential-expired-or-expiry-invalid");
        return new Verification(new Authorization(subject, name.trim(), roomId, expiry), null);
    }

    private byte[] sign(String payload) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return mac.doFinal(payload.getBytes(StandardCharsets.US_ASCII));
    }

    private static String text(JsonNode object, String field) {
        JsonNode node = object == null ? null : object.get(field);
        return node != null && node.isTextual() ? node.textValue() : null;
    }

    public record Authorization(String subject, String name, String roomId, long expiresAt) {}
    public record Verification(Authorization authorization, String reason) {
        static Verification rejected(String reason) { return new Verification(null, reason); }
        public boolean accepted() { return authorization != null; }
    }
}
