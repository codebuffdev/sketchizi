package dev.sketchizi.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.net.URI;
import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@TestPropertySource(properties = {
    "COLLAB_HOST_TOKEN_SECRET=test-only-secret-with-more-than-32-bytes",
    "app.identity.hmac-secret="
})
@Import(AuthSecurityIntegrationTest.MockOAuthClientConfig.class)
class AuthSecurityIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("sketchizi_test")
        .withUsername("sketchizi_test")
        .withPassword("sketchizi_test");

    @DynamicPropertySource
    static void configurePostgres(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
    }

    /** The origin the application is actually configured to trust (application-test.yml sets it to the dev server). */
    @org.springframework.beans.factory.annotation.Value("${app.frontend-origin}") String frontendOrigin;

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired SessionRepository<?> sessionRepository;
    @Autowired JdbcIndexedSessionRepository jdbcSessionRepository;

    @TestConfiguration
    static class MockOAuthClientConfig {
        @Bean
        ClientRegistrationRepository testClientRegistrationRepository() {
            ClientRegistration registration = ClientRegistration.withRegistrationId("google")
                .clientId("test-client-id")
                .clientSecret("test-client-secret")
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .redirectUri("{baseUrl}/login/oauth2/code/{registrationId}")
                .scope("openid", "profile", "email")
                .authorizationUri("https://oauth.example.test/authorize")
                .tokenUri("https://oauth.example.test/token")
                .jwkSetUri("https://oauth.example.test/jwks")
                .userInfoUri("https://oauth.example.test/userinfo")
                .userNameAttributeName("sub")
                .clientName("Google")
                .build();
            return new InMemoryClientRegistrationRepository(registration);
        }
    }

    @Test void jdbcSessionSchemaSupportsPersistReadAndExpiredSessionCleanup() {
        Session session = (Session) sessionRepository.createSession();
        assertEquals(Duration.ofDays(7), session.getMaxInactiveInterval(),
                "Spring Session should retain the configured seven-day timeout");
        session.setAttribute("schema-init-check", "persisted-value");
        saveSession(sessionRepository, session);

        assertEquals(1, jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM SPRING_SESSION WHERE SESSION_ID = ?",
                Integer.class, session.getId()));

        Session restored = (Session) sessionRepository.findById(session.getId());
        assertNotNull(restored, "saved session should be readable from JDBC storage");
        assertEquals("persisted-value", restored.getAttribute("schema-init-check"));

        jdbcTemplate.update("UPDATE SPRING_SESSION SET EXPIRY_TIME = 0 WHERE SESSION_ID = ?", session.getId());
        jdbcSessionRepository.cleanUpExpiredSessions();

        assertEquals(0, jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM SPRING_SESSION WHERE SESSION_ID = ?",
                Integer.class, session.getId()));
        assertNull(sessionRepository.findById(session.getId()), "cleaned-up session should no longer be readable");
    }

    @SuppressWarnings({"rawtypes", "unchecked"})
    private static void saveSession(SessionRepository<?> repository, Session session) {
        ((SessionRepository) repository).save(session);
    }

    @Test void aiRequestsUseTheAiSecurityChainAndDoNotFallThroughToAuthCsrf() throws Exception {
        // With no AI identity secret in the test profile, the AI chain must return its
        // explicit configuration error. A 403 here means the auth chain's CSRF filter
        // intercepted the request before the AI identity filter could run.
        mvc.perform(post("/api/v1/ai/conversations")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isServiceUnavailable())
            .andExpect(jsonPath("$.code").value("identity_not_configured"));
    }

    @Test void warmupEndpointIsPublicAndReturnsWithoutApplicationWork() throws Exception {
        mvc.perform(get("/api/warmup"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.ready").value(true));
    }

    @Test void githubLoginRouteExplainsWhenProviderIsNotConfigured() throws Exception {
        mvc.perform(get("/auth/login/github"))
            .andExpect(status().is3xxRedirection())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.redirectedUrl("http://localhost:5173/?authError=github_not_configured"));
    }

    @Test void providerDiscoveryKeepsGoogleAndDisablesGithubUntilConfigured() throws Exception {
        mvc.perform(get("/api/auth/providers"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.google").value(true))
            .andExpect(jsonPath("$.github").value(false));
    }

    @Test void unauthenticatedMeReturns401Json() throws Exception {
        mvc.perform(get("/api/auth/me"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.authenticated").value(false));
    }

    @Test void authenticatedOidcSessionReturnsValidatedPrincipalFields() throws Exception {
        mvc.perform(get("/api/auth/me").with(oidcLogin().idToken(token -> token
                .subject("google-subject-123").claim("email", "test@example.test").claim("name", "Sketchizi Tester"))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.authenticated").value(true))
            .andExpect(jsonPath("$.user.id").value("google-subject-123"))
            .andExpect(jsonPath("$.user.email").value("test@example.test"));
    }

    @Test void collaborationHostTokenRequiresAuthenticationAndCsrf() throws Exception {
        mvc.perform(post("/api/auth/collaboration-host-token")
                .contentType(MediaType.APPLICATION_JSON).content("{\"roomId\":\"room_123456789012345678901234\"}").with(csrf()))
            .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/auth/collaboration-host-token")
                .contentType(MediaType.APPLICATION_JSON).content("{\"roomId\":\"room_123456789012345678901234\"}").with(oidcLogin()))
            .andExpect(status().isForbidden());
    }

    @Test void authenticatedUserReceivesRoomBoundHostAuthorization() throws Exception {
        mvc.perform(post("/api/auth/collaboration-host-token")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"roomId\":\"room_123456789012345678901234\"}")
                .with(oidcLogin().idToken(token -> token.subject("google-subject-123").claim("email", "test@example.test").claim("name", "Sketchizi Tester")))
                .with(csrf()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.name").value("Sketchizi Tester"))
            .andExpect(jsonPath("$.token").isNotEmpty());
    }

    @Test void csrfEndpointReturnsTokenAndHeaderNameWithoutCaching() throws Exception {
        mvc.perform(get("/api/auth/csrf"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")))
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.headerName").value("X-XSRF-TOKEN"))
                .andExpect(jsonPath("$.parameterName").value("_csrf"))
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-cache")))
                .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("must-revalidate")))
                .andExpect(header().exists("X-XSRF-TOKEN"));
    }

    @Test void csrfEndpointAliasAndEagerCookieMaterialization() throws Exception {
        mvc.perform(get("/api/csrf"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie().exists("XSRF-TOKEN"));
        // Any other response also carries the cookie, so a mutating request never meets a missing token.
        mvc.perform(get("/api/auth/me"))
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie().exists("XSRF-TOKEN"));
    }

    @Test void corsPreflightFromTheFrontendOriginAllowsTheXsrfHeaderWithCredentials() throws Exception {
        mvc.perform(options("/api/workspace/diagrams/d1")
                        .header("Origin", frontendOrigin)
                        .header("Access-Control-Request-Method", "PUT")
                        .header("Access-Control-Request-Headers", "x-xsrf-token,content-type,if-match"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", frontendOrigin))
                .andExpect(header().string("Access-Control-Allow-Credentials", "true"))
                .andExpect(header().string("Access-Control-Allow-Headers", org.hamcrest.Matchers.containsStringIgnoringCase("X-XSRF-TOKEN")));
        mvc.perform(options("/api/workspace/diagrams/d1")
                        .header("Origin", "https://evil.example")
                        .header("Access-Control-Request-Method", "PUT"))
                .andExpect(status().isForbidden());
    }

    @Test void logoutRequiresCsrfToken() throws Exception {
        mvc.perform(post("/api/auth/logout")).andExpect(status().isForbidden());
    }

    @Test void logoutWithCsrfInvalidatesTheAuthenticatedSession() throws Exception {
        // Sessions live in Spring Session JDBC, so the container-level MockHttpSession is never what the
        // application sees. Create a real stored session and assert it is removed by logout.
        Session stored = (Session) sessionRepository.createSession();
        stored.setAttribute("logout-test", "present");
        saveSession(sessionRepository, stored);
        String sessionId = stored.getId();
        assertNotNull(sessionRepository.findById(sessionId), "precondition: session must exist before logout");
        String cookieValue = java.util.Base64.getEncoder().encodeToString(sessionId.getBytes(java.nio.charset.StandardCharsets.UTF_8));

        mvc.perform(post("/api/auth/logout").cookie(new jakarta.servlet.http.Cookie("SESSION", cookieValue))
                .with(oidcLogin()).with(csrf()))
            .andExpect(status().isNoContent());

        assertNull(sessionRepository.findById(sessionId), "logout should invalidate the stored session");
    }

    @Test void protectedUnmappedEndpointRejectsAnonymousRequestsBeforeRouting() throws Exception {
        mvc.perform(get("/api/protected/test")).andExpect(status().isUnauthorized());
    }

    @Test void callbackWithoutMatchingSavedOAuthStateFailsSafely() throws Exception {
        var response = mvc.perform(get("/login/oauth2/code/google").param("code", "fake-code").param("state", "attacker-state"))
            .andReturn().getResponse();
        org.junit.jupiter.api.Assertions.assertTrue(response.getStatus() >= 300 && response.getStatus() < 400,
            "invalid OAuth callback should redirect to the recovery route");
        org.junit.jupiter.api.Assertions.assertTrue(response.getRedirectedUrl().contains("authError=login_failed"),
            "invalid OAuth state must not authenticate the browser");
    }

    @Test void oauthAuthorizationRedirectIncludesState() throws Exception {
        var response = mvc.perform(get("/oauth2/authorization/google"))
            .andExpect(status().is3xxRedirection()).andReturn().getResponse();
        String query = URI.create(response.getRedirectedUrl()).getRawQuery();
        org.junit.jupiter.api.Assertions.assertTrue(query.matches(".*(?:^|&)state=[^&]+.*"), "authorization redirect should carry OAuth state");
    }
}
