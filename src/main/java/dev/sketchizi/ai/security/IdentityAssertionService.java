package dev.sketchizi.ai.security;

import com.fasterxml.jackson.databind.JsonNode;
import dev.sketchizi.auth.role.AuthenticatedUser;
import dev.sketchizi.auth.role.UserRoleService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Arrays;
import java.util.Set;
import java.util.Locale;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class IdentityAssertionService {
    private final ObjectMapper mapper;
    private final JdbcTemplate jdbc;
    private final String secret;
    private final String audience;
    private final UserRoleService roles;

    @Autowired
    public IdentityAssertionService(ObjectMapper mapper, JdbcTemplate jdbc,
            @Value("${app.identity.hmac-secret:}") String secret,
            @Value("${app.identity.audience:sketchizi-ai}") String audience,
            UserRoleService roles) {
        this.mapper = mapper;
        this.jdbc = jdbc;
        this.secret = secret == null ? "" : secret;
        this.audience = audience;
        this.roles = roles;
    }

    IdentityAssertionService(ObjectMapper mapper, JdbcTemplate jdbc, String secret, String audience) {
        this(mapper, jdbc, secret, audience, new UserRoleService("", "", user -> false));
    }

    public boolean isConfigured() {
        return secret.getBytes(StandardCharsets.UTF_8).length >= 32;
    }

    public AiAccountPrincipal verifyAndConsume(String token) {
        if (!isConfigured() || token == null || token.length() > 4096) return null;
        String[] parts = token.split("\\.", -1);
        if (parts.length != 3) return null;
        try {
            JsonNode header = mapper.readTree(Base64.getUrlDecoder().decode(parts[0]));
            if (!"HS256".equals(header.path("alg").asText()) || !"JWT".equals(header.path("typ").asText())) return null;
            byte[] suppliedSignature = Base64.getUrlDecoder().decode(parts[2]);
            byte[] expectedSignature = sign(parts[0] + "." + parts[1]);
            if (!MessageDigest.isEqual(expectedSignature, suppliedSignature)) return null;

            JsonNode claims = mapper.readTree(Base64.getUrlDecoder().decode(parts[1]));
            String subject = claims.path("sub").asText("");
            String email = claims.path("email").asText("").trim().toLowerCase(Locale.ROOT);
            String claimAudience = claims.path("aud").asText("");
            long issuedAt = claims.path("iat").asLong(0L);
            long expiresAt = claims.path("exp").asLong(0L);
            UUID jti = UUID.fromString(claims.path("jti").asText(""));
            long now = Instant.now().getEpochSecond();
            if (subject.isBlank() || subject.length() > 255 || !audience.equals(claimAudience)) return null;
            if (issuedAt > now + 5 || expiresAt <= now || expiresAt <= issuedAt || expiresAt - issuedAt > 90) return null;

            try {
                jdbc.update("INSERT INTO sketchizi_ai.ai_identity_assertions (jti, account_id, expires_at) VALUES (?, ?, ?)",
                    jti, subject, OffsetDateTime.ofInstant(Instant.ofEpochSecond(expiresAt), ZoneOffset.UTC));
            } catch (DuplicateKeyException replay) {
                return null;
            }
            // Configuration-only check (no DB read): admin subjects and admin emails share one source of truth.
            // An explicit email_verified=false claim is never trusted for admin-by-email. Gateways that do not
            // forward the claim keep the previous behaviour (treated as verified).
            JsonNode verifiedClaim = claims.path("email_verified");
            boolean emailVerified = !verifiedClaim.isBoolean() || verifiedClaim.asBoolean();
            boolean admin = roles.isConfiguredAdmin(AuthenticatedUser.fromAccountSubject(subject, email, emailVerified));
            return new AiAccountPrincipal(subject, email, admin);
        } catch (org.springframework.dao.DataAccessException unavailable) {
            throw unavailable;
        } catch (Exception invalid) {
            return null;
        }
    }

    private byte[] sign(String value) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return mac.doFinal(value.getBytes(StandardCharsets.UTF_8));
    }
}
