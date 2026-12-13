package dev.sketchizi.admin;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.auth.SketchiziPrincipal;
import dev.sketchizi.auth.role.RequireRoleInterceptor;
import dev.sketchizi.auth.role.UserRoleService;
import java.time.Instant;
import java.util.Properties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.info.GitProperties;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

/** Docker-free MockMvc test of the authorization contract: 401 anonymous, 403 free/pro, 200 admin. */
class AdminDiagnosticsControllerTest {
    private static final String ADMIN_SUB = "109176125978131987235";
    private static final String ADMIN_EMAIL = "codebuffdev@gmail.com";
    private MockMvc mvc;

    @BeforeEach void setUp() {
        UserRoleService roles = new UserRoleService(ADMIN_SUB, ADMIN_EMAIL, user -> "pro-sub".equals(user.providerSubject()));
        Properties props = new Properties();
        props.setProperty("commit.id", "86accef1234567890abcdef1234567890abcdef0");
        props.setProperty("branch", "main");
        AdminDiagnosticsService service = new AdminDiagnosticsService(
            new MockEnvironment().withProperty("DATABASE_PASSWORD", "super-secret-db-password"),
            new GitProperties(props), null, () -> 2, () -> true);
        mvc = MockMvcBuilders.standaloneSetup(new AdminDiagnosticsController(service))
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

    @Test void anonymousIs401() throws Exception {
        mvc.perform(get("/api/admin/diagnostics")).andExpect(status().isUnauthorized());
    }

    @Test void freeUserIs403() throws Exception {
        signIn("free-sub", "free@example.test");
        mvc.perform(get("/api/admin/diagnostics")).andExpect(status().isForbidden())
            .andExpect(jsonPath("$.currentRole").value("free")).andExpect(jsonPath("$.requiredRole").value("admin"))
            .andExpect(jsonPath("$.build").doesNotExist());
    }

    @Test void proUserIs403() throws Exception {
        signIn("pro-sub", "pro@example.test");
        mvc.perform(get("/api/admin/diagnostics")).andExpect(status().isForbidden())
            .andExpect(jsonPath("$.currentRole").value("pro")).andExpect(jsonPath("$.quotas").doesNotExist());
    }

    @Test void adminBySubjectGets200WithPayload() throws Exception {
        signIn(ADMIN_SUB, "someone@example.test");
        mvc.perform(get("/api/admin/diagnostics")).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
            .andExpect(jsonPath("$.build.shortHash").value("86accef"))
            .andExpect(jsonPath("$.build.branch").value("main"))
            .andExpect(jsonPath("$.quotas.aiAccountQuestionLimit").value(10))
            .andExpect(jsonPath("$.runtime.dbHealthy").value(true))
            .andExpect(jsonPath("$.collab.activeRooms").value(2));
    }

    @Test void adminByEmailGets200() throws Exception {
        signIn("another-sub", "CodeBuffDev@Gmail.com");
        mvc.perform(get("/api/admin/diagnostics")).andExpect(status().isOk()).andExpect(jsonPath("$.build.fullHash").exists());
    }

    @Test void responseNeverContainsConfiguredSecrets() throws Exception {
        signIn(ADMIN_SUB, null);
        String body = mvc.perform(get("/api/admin/diagnostics")).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        org.junit.jupiter.api.Assertions.assertFalse(body.contains("super-secret-db-password"));
    }
}
