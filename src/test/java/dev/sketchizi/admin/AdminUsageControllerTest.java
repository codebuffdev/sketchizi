package dev.sketchizi.admin;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.auth.SketchiziPrincipal;
import dev.sketchizi.auth.role.RequireRoleInterceptor;
import dev.sketchizi.auth.role.UserRoleService;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** Docker-free MockMvc test of the usage endpoint's authorization contract: 401 anonymous, 403 free/pro, 200 admin. */
class AdminUsageControllerTest {
    private static final String ADMIN_SUB = "109176125978131987235";
    private MockMvc mvc;
    private AdminUsageService service;

    @BeforeEach void setUp() {
        UserRoleService roles = new UserRoleService(ADMIN_SUB, "codebuffdev@gmail.com", user -> "pro-sub".equals(user.providerSubject()));
        service = mock(AdminUsageService.class);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("range", "30d");
        payload.put("totals", Map.of("accounts", 2));
        payload.put("accounts", List.of(Map.of("id", "1", "email", "a@example.test", "role", "free")));
        when(service.report(anyString())).thenReturn(payload);
        mvc = MockMvcBuilders.standaloneSetup(new AdminUsageController(service))
            .addInterceptors(new RequireRoleInterceptor(roles, new ObjectMapper())).build();
    }

    @AfterEach void clear() { SecurityContextHolder.clearContext(); }

    private static void signIn(String sub, String email) {
        Instant now = Instant.now();
        OidcIdToken token = OidcIdToken.withTokenValue("t").subject(sub).claim("email", email)
            .issuedAt(now).expiresAt(now.plusSeconds(60)).build();
        SketchiziPrincipal principal = SketchiziPrincipal.fromGoogle(new DefaultOidcUser(AuthorityUtils.createAuthorityList("OIDC_USER"), token));
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities()));
    }

    @Test void anonymousIs401AndNeverQueries() throws Exception {
        mvc.perform(get("/api/admin/usage")).andExpect(status().isUnauthorized());
        verify(service, never()).report(anyString());
    }

    @Test void freeAndProAre403AndNeverQuery() throws Exception {
        signIn("free-sub", "free@example.test");
        mvc.perform(get("/api/admin/usage")).andExpect(status().isForbidden()).andExpect(jsonPath("$.accounts").doesNotExist());
        signIn("pro-sub", "pro@example.test");
        mvc.perform(get("/api/admin/usage")).andExpect(status().isForbidden()).andExpect(jsonPath("$.accounts").doesNotExist());
        verify(service, never()).report(anyString());
    }

    @Test void adminGets200NoStoreAndNormalizedRange() throws Exception {
        signIn(ADMIN_SUB, "admin@example.test");
        when(service.report("7d")).thenReturn(Map.of("range", "7d", "accounts", List.of()));
        mvc.perform(get("/api/admin/usage").param("range", "bogus")).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
            .andExpect(jsonPath("$.range").value("7d"));
        verify(service).report("7d");
    }

    @Test void adminRangeIsPassedThrough() throws Exception {
        signIn(ADMIN_SUB, null);
        mvc.perform(get("/api/admin/usage").param("range", "30d")).andExpect(status().isOk())
            .andExpect(jsonPath("$.totals.accounts").value(2)).andExpect(jsonPath("$.accounts[0].email").value("a@example.test"));
        verify(service).report("30d");
    }

    @Test void rangeNormalization() {
        org.junit.jupiter.api.Assertions.assertEquals("24h", AdminUsageService.normalizeRange(" 24H "));
        org.junit.jupiter.api.Assertions.assertEquals("7d", AdminUsageService.normalizeRange(null));
        org.junit.jupiter.api.Assertions.assertEquals("7d", AdminUsageService.normalizeRange("90d"));
    }
}
