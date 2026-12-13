package dev.sketchizi.auth.role;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dev.sketchizi.auth.AuthController;
import dev.sketchizi.auth.SketchiziPrincipal;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;

class AuthControllerRoleTest {
    private final UserRoleService roles = new UserRoleService("109176125978131987235", "codebuffdev@gmail.com", user -> false);
    private final AuthController controller = new AuthController(null, roles, false, "http://localhost:5173");

    private static SketchiziPrincipal google(String sub, String email) {
        Instant now = Instant.now();
        OidcIdToken token = OidcIdToken.withTokenValue("t").subject(sub).claim("email", email).claim("name", "Test")
            .issuedAt(now).expiresAt(now.plusSeconds(60)).build();
        return SketchiziPrincipal.fromGoogle(new DefaultOidcUser(AuthorityUtils.createAuthorityList("OIDC_USER"), token));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> user(ResponseEntity<?> response) { return (Map<String, Object>) ((Map<String, Object>) response.getBody()).get("user"); }

    @Test void adminBySubjectExposesRolePlanAndIsAdmin() {
        ResponseEntity<?> response = controller.me(google("109176125978131987235", "x@example.test"));
        Map<String, Object> user = user(response);
        assertEquals("admin", user.get("role"));
        assertEquals("admin", user.get("plan"));
        assertEquals(true, user.get("isAdmin"));
        assertEquals("admin", ((Map<?, ?>) response.getBody()).get("role"));
    }

    @Test void adminByEmailIsCaseInsensitive() {
        Map<String, Object> user = user(controller.me(google("another-sub", "CodeBuffDev@gmail.com")));
        assertEquals("admin", user.get("role"));
        assertTrue((Boolean) user.get("isAdmin"));
    }

    @Test void standardUserIsFreeAndKeepsExistingProfileFields() {
        Map<String, Object> user = user(controller.me(google("plain", "plain@example.test")));
        assertEquals("free", user.get("role"));
        assertEquals("free", user.get("plan"));
        assertFalse((Boolean) user.get("isAdmin"));
        assertEquals("plain", user.get("id"));
        assertEquals("plain@example.test", user.get("email"));
    }

    @Test void anonymousStillGets401() {
        assertEquals(401, controller.me(null).getStatusCode().value());
    }
}
