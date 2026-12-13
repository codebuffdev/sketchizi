package dev.sketchizi.auth.role;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.auth.SketchiziPrincipal;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.web.method.HandlerMethod;

class RequireRoleInterceptorTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private final UserRoleService roles = new UserRoleService("admin-sub", "", user -> "paid-sub".equals(user.providerSubject()));
    private final RequireRoleInterceptor interceptor = new RequireRoleInterceptor(roles, MAPPER);

    static class Probe {
        @RequireRole(UserRole.ADMIN) public void adminOnly() {}
        @RequireRole(UserRole.PRO) public void proOnly() {}
        public void open() {}
    }

    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private static void signIn(String sub) {
        Instant now = Instant.now();
        OidcIdToken token = OidcIdToken.withTokenValue("t").subject(sub).claim("email", sub + "@example.test")
            .issuedAt(now).expiresAt(now.plusSeconds(60)).build();
        SketchiziPrincipal principal = SketchiziPrincipal.fromGoogle(new DefaultOidcUser(AuthorityUtils.createAuthorityList("OIDC_USER"), token));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    private MockHttpServletResponse call(String method) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        boolean allowed = interceptor.preHandle(new MockHttpServletRequest(), response, new HandlerMethod(new Probe(), Probe.class.getMethod(method)));
        response.setHeader("X-Allowed", String.valueOf(allowed));
        return response;
    }

    @Test void unannotatedHandlerIsAlwaysAllowed() throws Exception {
        assertEquals("true", call("open").getHeader("X-Allowed"));
    }

    @Test void freeUserGetsUpgradeRequiredForProRoute() throws Exception {
        signIn("plain-sub");
        MockHttpServletResponse response = call("proOnly");
        assertEquals(403, response.getStatus());
        JsonNode body = MAPPER.readTree(response.getContentAsString());
        assertEquals("UPGRADE_REQUIRED", body.get("code").asText());
        assertEquals("pro", body.get("requiredRole").asText());
        assertEquals("free", body.get("currentRole").asText());
    }

    @Test void proUserPassesProButNotAdminRoute() throws Exception {
        signIn("paid-sub");
        assertEquals("true", call("proOnly").getHeader("X-Allowed"));
        MockHttpServletResponse denied = call("adminOnly");
        assertEquals(403, denied.getStatus());
        JsonNode body = MAPPER.readTree(denied.getContentAsString());
        assertEquals("admin", body.get("requiredRole").asText());
        assertEquals("pro", body.get("currentRole").asText());
    }

    @Test void adminPassesEveryRoute() throws Exception {
        signIn("admin-sub");
        assertTrue(Boolean.parseBoolean(call("adminOnly").getHeader("X-Allowed")));
        assertTrue(Boolean.parseBoolean(call("proOnly").getHeader("X-Allowed")));
    }

    @Test void anonymousGets401() throws Exception {
        MockHttpServletResponse response = call("proOnly");
        assertEquals(401, response.getStatus());
        assertFalse(Boolean.parseBoolean(response.getHeader("X-Allowed")));
    }
}
