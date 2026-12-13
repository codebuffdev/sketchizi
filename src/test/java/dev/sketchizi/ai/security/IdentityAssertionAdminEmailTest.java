package dev.sketchizi.ai.security;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.auth.role.UserRoleService;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/** Admin-by-email through the AI gateway assertion must honour an explicit email_verified claim. */
class IdentityAssertionAdminEmailTest {
    private static final String SECRET = "test-only-shared-secret-with-at-least-32-bytes";
    private static final String ADMIN_EMAIL = "admin@example.test";
    private static final String ADMIN_SUBJECT = "admin-google-sub";
    private IdentityAssertionService service;

    @BeforeEach
    void setUp() {
        JdbcTemplate jdbc = mock(JdbcTemplate.class);
        when(jdbc.update(anyString(), any(), any(), any())).thenReturn(1);
        UserRoleService roles = new UserRoleService(ADMIN_SUBJECT, ADMIN_EMAIL, user -> false);
        service = new IdentityAssertionService(new ObjectMapper(), jdbc, SECRET, "sketchizi-ai", roles);
    }

    @Test void claimAbsentKeepsPreviousBehaviourForAdminEmail() throws Exception {
        AiAccountPrincipal principal = service.verifyAndConsume(token("someone", ADMIN_EMAIL, null));
        assertNotNull(principal);
        assertTrue(principal.admin());
    }

    @Test void verifiedTrueGrantsAdminByEmail() throws Exception {
        assertTrue(service.verifyAndConsume(token("someone", ADMIN_EMAIL, true)).admin());
    }

    @Test void explicitlyUnverifiedAdminEmailIsNotAdmin() throws Exception {
        AiAccountPrincipal principal = service.verifyAndConsume(token("someone", ADMIN_EMAIL, false));
        assertNotNull(principal, "the assertion itself is still valid");
        assertFalse(principal.admin());
        assertEquals("someone", principal.accountId());
    }

    @Test void adminSubjectIsStillAdminWhenTheEmailIsUnverified() throws Exception {
        assertTrue(service.verifyAndConsume(token(ADMIN_SUBJECT, "other@example.test", false)).admin());
    }

    private String token(String subject, String email, Boolean emailVerified) throws Exception {
        long now = Instant.now().getEpochSecond();
        Map<String, Object> claims = new LinkedHashMap<>();
        claims.put("sub", subject);
        claims.put("email", email);
        claims.put("aud", "sketchizi-ai");
        claims.put("iat", now);
        claims.put("exp", now + 60);
        claims.put("jti", UUID.randomUUID().toString());
        if (emailVerified != null) claims.put("email_verified", emailVerified);
        String header = encode("{\"alg\":\"HS256\",\"typ\":\"JWT\"}");
        String body = encode(new ObjectMapper().writeValueAsString(claims));
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String signature = Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal((header + "." + body).getBytes(StandardCharsets.UTF_8)));
        return header + "." + body + "." + signature;
    }

    private static String encode(String value) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(value.getBytes(StandardCharsets.UTF_8));
    }
}
