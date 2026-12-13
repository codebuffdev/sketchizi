package dev.sketchizi.admin;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.boot.info.GitProperties;
import org.springframework.mock.env.MockEnvironment;

class AdminDiagnosticsServiceTest {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final String FULL = "86accef1234567890abcdef1234567890abcdef0";
    private static final String[] SECRET_VALUES = {
        "super-secret-db-password", "hmac-secret-value-0123456789abcdef0123", "gsk_live_groq_api_key_value",
        "gemini-api-key-value", "github-client-secret-value", "base64-token-encryption-key-value"};

    /** An environment stuffed with real-looking secrets, as in production. */
    private static MockEnvironment environment() {
        return new MockEnvironment()
            .withProperty("DATABASE_PASSWORD", SECRET_VALUES[0])
            .withProperty("spring.datasource.password", SECRET_VALUES[0])
            .withProperty("app.identity.hmac-secret", SECRET_VALUES[1])
            .withProperty("AI_IDENTITY_HMAC_SECRET", SECRET_VALUES[1])
            .withProperty("spring.ai.openai.api-key", SECRET_VALUES[2])
            .withProperty("GROQ_API_KEY", SECRET_VALUES[2])
            .withProperty("spring.ai.google.genai.api-key", SECRET_VALUES[3])
            .withProperty("GITHUB_CLIENT_SECRET", SECRET_VALUES[4])
            .withProperty("app.github.token-encryption-key", SECRET_VALUES[5])
            .withProperty("app.limits.account-question-limit", "10")
            .withProperty("app.limits.account-window-hours", "12")
            .withProperty("app.limits.conversation-question-limit", "5")
            .withProperty("app.limits.max-concurrent-requests", "2")
            .withProperty("app.limits.max-elements", "1500")
            .withProperty("spring.ai.google.genai.chat.model", "gemini-3.5-flash-lite")
            .withProperty("app.auth.github-enabled", "true")
            .withProperty("app.github.repository-authorization-enabled", "true")
            .withProperty("spring.datasource.hikari.maximum-pool-size", "5")
            .withProperty("app.frontend-origin", "https://sketchizi.pages.dev");
    }

    private static GitProperties git(String commit, String branch, String buildTimeMillis) {
        return git(commit, branch, buildTimeMillis, null);
    }

    private static GitProperties git(String commit, String branch, String buildTimeMillis, String message) {
        Properties properties = new Properties();
        if (message != null) properties.setProperty("commit.message.short", message);
        if (commit != null) properties.setProperty("commit.id", commit);
        if (branch != null) properties.setProperty("branch", branch);
        if (buildTimeMillis != null) properties.setProperty("build.time", buildTimeMillis);
        return new GitProperties(properties);
    }

    @Test void payloadMatchesTheContract() {
        AdminDiagnosticsService service = new AdminDiagnosticsService(environment(), git(FULL, "main", "1795855500000"), null, () -> 3, () -> true);
        JsonNode json = MAPPER.valueToTree(service.snapshot());

        assertEquals("86accef", json.at("/build/shortHash").asText());
        assertEquals(FULL, json.at("/build/fullHash").asText());
        assertEquals("main", json.at("/build/branch").asText());
        assertTrue(json.at("/build/builtAt").asText().endsWith("Z"));
        assertTrue(json.at("/build/uptimeSeconds").asLong() >= 0);

        assertEquals(10, json.at("/quotas/aiAccountQuestionLimit").asInt());
        assertEquals(12, json.at("/quotas/aiAccountWindowHours").asInt());
        assertEquals(5, json.at("/quotas/aiConversationQuestionLimit").asInt());
        assertEquals(2, json.at("/quotas/aiMaxConcurrentRequests").asInt());
        assertEquals(1500, json.at("/quotas/aiMaxDiagramElements").asInt());

        assertEquals("gemini-3.5-flash-lite", json.at("/runtime/geminiModel").asText());
        assertTrue(json.at("/runtime/githubOauthEnabled").asBoolean());
        assertTrue(json.at("/runtime/githubRepoAuthEnabled").asBoolean());
        assertEquals(5, json.at("/runtime/dbPoolSize").asInt());
        assertTrue(json.at("/runtime/dbHealthy").asBoolean());
        assertEquals("https://sketchizi.pages.dev", json.at("/runtime/frontendOrigin").asText());
        assertEquals(3, json.at("/collab/activeRooms").asInt());
    }

    @Test void serializedPayloadContainsNoSecretValuesOrSecretLikeKeys() throws Exception {
        AdminDiagnosticsService service = new AdminDiagnosticsService(environment(), git(FULL, "main", null), null, () -> 0, () -> true);
        String serialized = MAPPER.writeValueAsString(service.snapshot());
        for (String secret : SECRET_VALUES) assertFalse(serialized.contains(secret), "leaked: " + secret);
        String lower = serialized.toLowerCase();
        for (String word : new String[] {"password", "secret", "apikey", "api-key", "token", "hmac", "credential"}) {
            assertFalse(lower.contains(word), "secret-like word in payload: " + word);
        }
    }

    @Test void dbHealthReflectsTheProbe() {
        AdminDiagnosticsService down = new AdminDiagnosticsService(environment(), git(FULL, "main", null), null, () -> 0, () -> false);
        assertFalse(MAPPER.valueToTree(down.snapshot()).at("/runtime/dbHealthy").asBoolean());
    }

    @Test void gitPropertiesWinOverEnvironmentVariables() {
        MockEnvironment env = environment().withProperty("RENDER_GIT_COMMIT", "deadbeefdeadbeef").withProperty("GIT_BRANCH", "other");
        AdminDiagnosticsService service = new AdminDiagnosticsService(env, git(FULL, "main", null), null, () -> 0, () -> true);
        assertEquals(FULL, service.commitHash());
        assertEquals("main", service.branch());
    }

    @Test void environmentFallbacksApplyInDocumentedOrderWithoutGitProperties() {
        assertEquals("aaaaaaa1111", fallback(new MockEnvironment().withProperty("GIT_COMMIT_SHA", "aaaaaaa1111")
            .withProperty("RENDER_GIT_COMMIT", "bbbbbbb2222")));
        assertEquals("bbbbbbb2222", fallback(new MockEnvironment().withProperty("RENDER_GIT_COMMIT", "bbbbbbb2222")
            .withProperty("RAILWAY_GIT_COMMIT_SHA", "ccccccc3333")));
        assertEquals("ccccccc3333", fallback(new MockEnvironment().withProperty("RAILWAY_GIT_COMMIT_SHA", "ccccccc3333")
            .withProperty("COMMIT_SHA", "ddddddd4444")));
        assertEquals("ddddddd4444", fallback(new MockEnvironment().withProperty("COMMIT_SHA", "DDDDDDD4444")));
        assertEquals("unknown", fallback(new MockEnvironment()));
        // A blank value (an unset Docker ARG) falls through instead of being reported.
        assertEquals("ccccccc3333", fallback(new MockEnvironment().withProperty("GIT_COMMIT_SHA", "")
            .withProperty("RAILWAY_GIT_COMMIT_SHA", "ccccccc3333")));
    }

    @Test void branchFallsBackToEnvironmentAndRejectsUnsafeValues() {
        AdminDiagnosticsService render = new AdminDiagnosticsService(new MockEnvironment().withProperty("RENDER_GIT_BRANCH", "feature/roles"), null, null, () -> 0, () -> true);
        assertEquals("feature/roles", render.branch());
        AdminDiagnosticsService unsafe = new AdminDiagnosticsService(new MockEnvironment().withProperty("GIT_BRANCH", "<script>alert(1)</script>"), null, null, () -> 0, () -> true);
        assertEquals("unknown", unsafe.branch());
    }

    @Test void malformedCommitValuesAreNeverEchoed() {
        AdminDiagnosticsService service = new AdminDiagnosticsService(
            new MockEnvironment().withProperty("COMMIT_SHA", "not a hash; DROP TABLE"), null, null, () -> 0, () -> true);
        JsonNode build = MAPPER.valueToTree(service.snapshot()).get("build");
        assertEquals("unknown", build.get("fullHash").asText());
        assertEquals("unknown", build.get("shortHash").asText());
        assertTrue(build.get("builtAt").isNull());
    }

    @Test void missingBuildMetadataStillProducesAPayload() {
        AdminDiagnosticsService service = new AdminDiagnosticsService(new MockEnvironment(), null, null, () -> 0, () -> true);
        Map<String, Object> snapshot = service.snapshot();
        assertTrue(snapshot.containsKey("build") && snapshot.containsKey("quotas") && snapshot.containsKey("runtime"));
        assertNull(service.builtAt());
        assertEquals(10, MAPPER.valueToTree(snapshot).at("/quotas/aiAccountQuestionLimit").asInt());
    }

    @Test void commitMessageComesFromGitPropertiesThenEnvThenUnavailable() {
        AdminDiagnosticsService fromGit = new AdminDiagnosticsService(new MockEnvironment().withProperty("GIT_COMMIT_MESSAGE", "env"),
            git(FULL, "main", null, "Fix diagnostics\n\nlong body"), null, () -> 0, () -> true);
        assertEquals("Fix diagnostics", fromGit.commitMessage());
        assertEquals("Fix diagnostics", MAPPER.valueToTree(fromGit.snapshot()).at("/build/commitMessage").asText());

        assertEquals("from env", new AdminDiagnosticsService(new MockEnvironment().withProperty("GIT_COMMIT_MESSAGE", "from env"), null, null, () -> 0, () -> true).commitMessage());
        assertEquals("second", new AdminDiagnosticsService(new MockEnvironment().withProperty("GIT_COMMIT_MESSAGE", " ").withProperty("COMMIT_MESSAGE", "second\nbody"), null, null, () -> 0, () -> true).commitMessage());
        assertEquals("Unavailable", new AdminDiagnosticsService(new MockEnvironment(), null, null, () -> 0, () -> true).commitMessage());
    }

    @Test void commitMessageIsCappedAtOneHundredTwentyCharacters() {
        AdminDiagnosticsService service = new AdminDiagnosticsService(new MockEnvironment().withProperty("COMMIT_MESSAGE", "x".repeat(300)), null, null, () -> 0, () -> true);
        assertEquals(120, service.commitMessage().length());
    }

    @Test void upperSnakeCaseEnvironmentVariablesDriveQuotasAndRuntime() {
        MockEnvironment env = new MockEnvironment()
            .withProperty("AI_ACCOUNT_QUESTION_LIMIT", "20").withProperty("AI_ACCOUNT_WINDOW_HOURS", "6")
            .withProperty("AI_CONVERSATION_QUESTION_LIMIT", "7").withProperty("AI_MAX_CONCURRENT_REQUESTS", "3")
            .withProperty("AI_MAX_DIAGRAM_ELEMENTS", "900").withProperty("GEMINI_MODEL", "gemini-x")
            .withProperty("GITHUB_OAUTH_ENABLED", "true").withProperty("GITHUB_REPOSITORY_AUTHORIZATION_ENABLED", "true")
            .withProperty("DB_POOL_SIZE", "8").withProperty("FRONTEND_ORIGIN", "https://example.test");
        JsonNode json = MAPPER.valueToTree(new AdminDiagnosticsService(env, null, null, () -> 0, () -> true).snapshot());
        assertEquals(20, json.at("/quotas/aiAccountQuestionLimit").asInt());
        assertEquals(6, json.at("/quotas/aiAccountWindowHours").asInt());
        assertEquals(7, json.at("/quotas/aiConversationQuestionLimit").asInt());
        assertEquals(3, json.at("/quotas/aiMaxConcurrentRequests").asInt());
        assertEquals(900, json.at("/quotas/aiMaxDiagramElements").asInt());
        assertEquals("gemini-x", json.at("/runtime/geminiModel").asText());
        assertTrue(json.at("/runtime/githubOauthEnabled").asBoolean());
        assertTrue(json.at("/runtime/githubRepoAuthEnabled").asBoolean());
        assertEquals(8, json.at("/runtime/dbPoolSize").asInt());
        assertEquals("https://example.test", json.at("/runtime/frontendOrigin").asText());
    }

    @Test void emptyEnvironmentYieldsNoNullQuotaOrRuntimeValues() {
        JsonNode json = MAPPER.valueToTree(new AdminDiagnosticsService(new MockEnvironment(), null, null, () -> 0, () -> true).snapshot());
        for (String path : new String[] {"/quotas/aiAccountQuestionLimit", "/quotas/aiAccountWindowHours", "/quotas/aiConversationQuestionLimit",
                "/quotas/aiMaxConcurrentRequests", "/quotas/aiMaxDiagramElements", "/runtime/geminiModel", "/runtime/githubOauthEnabled",
                "/runtime/githubRepoAuthEnabled", "/runtime/dbPoolSize", "/runtime/dbHealthy", "/runtime/frontendOrigin"}) {
            assertFalse(json.at(path).isMissingNode() || json.at(path).isNull(), path);
        }
        assertEquals(10, json.at("/quotas/aiAccountQuestionLimit").asInt());
        assertEquals(12, json.at("/quotas/aiAccountWindowHours").asInt());
        assertEquals(2, json.at("/quotas/aiMaxConcurrentRequests").asInt());
        assertEquals(5, json.at("/runtime/dbPoolSize").asInt());
    }

    @Test void everyPlatformCommitMessageVariableIsHonoured() {
        for (String key : new String[] {"RENDER_GIT_COMMIT_MESSAGE", "RAILWAY_GIT_COMMIT_MESSAGE"}) {
            AdminDiagnosticsService service = new AdminDiagnosticsService(new MockEnvironment().withProperty(key, "from " + key), null, null, () -> 0, () -> true);
            assertEquals("from " + key, service.commitMessage());
        }
    }

    @Test void githubLookupFillsTheMessageOnceAndIsCachedBySha() {
        AtomicInteger calls = new AtomicInteger();
        MockEnvironment env = new MockEnvironment().withProperty("GIT_COMMIT_SHA", "8aa96be").withProperty("GITHUB_BACKEND_REPO", "acme/sketchizi-backend")
            .withProperty("GITHUB_TOKEN", "ghp_secret_token_value");
        String[] seen = new String[3];
        AdminDiagnosticsService service = new AdminDiagnosticsService(env, null, null, () -> 0, () -> true, (repo, sha, token) -> {
            calls.incrementAndGet(); seen[0] = repo; seen[1] = sha; seen[2] = token;
            return "Fix CSRF token refresh\n\nlong body";
        });
        assertEquals("Fix CSRF token refresh", service.commitMessage());
        assertEquals("Fix CSRF token refresh", MAPPER.valueToTree(service.snapshot()).at("/build/commitMessage").asText());
        assertEquals(1, calls.get());
        assertEquals("acme/sketchizi-backend", seen[0]);
        assertEquals("8aa96be", seen[1]);
        assertEquals("ghp_secret_token_value", seen[2]);
    }

    @Test void githubLookupIsSkippedWhenAnEarlierSourceHasTheMessage() {
        AtomicInteger calls = new AtomicInteger();
        MockEnvironment env = new MockEnvironment().withProperty("GIT_COMMIT_SHA", "8aa96be").withProperty("GITHUB_BACKEND_REPO", "acme/repo")
            .withProperty("COMMIT_MESSAGE", "from env");
        AdminDiagnosticsService service = new AdminDiagnosticsService(env, null, null, () -> 0, () -> true, (r, s, t) -> { calls.incrementAndGet(); return "github"; });
        assertEquals("from env", service.commitMessage());
        assertEquals(0, calls.get());
    }

    @Test void githubLookupNeedsAValidShaAndRepoSlug() {
        AtomicInteger calls = new AtomicInteger();
        AdminDiagnosticsService.GitHubCommitLookup lookup = (r, s, t) -> { calls.incrementAndGet(); return "x"; };
        assertEquals("Unavailable", new AdminDiagnosticsService(new MockEnvironment().withProperty("GITHUB_BACKEND_REPO", "acme/repo"), null, null, () -> 0, () -> true, lookup).commitMessage());
        assertEquals("Unavailable", new AdminDiagnosticsService(new MockEnvironment().withProperty("GIT_COMMIT_SHA", "8aa96be"), null, null, () -> 0, () -> true, lookup).commitMessage());
        assertEquals("Unavailable", new AdminDiagnosticsService(new MockEnvironment().withProperty("GIT_COMMIT_SHA", "8aa96be").withProperty("GITHUB_BACKEND_REPO", "../etc/passwd"), null, null, () -> 0, () -> true, lookup).commitMessage());
        assertEquals(0, calls.get());
    }

    @Test void failedGithubLookupReturnsUnavailableAndIsNotRetriedImmediately() {
        AtomicInteger calls = new AtomicInteger();
        MockEnvironment env = new MockEnvironment().withProperty("RENDER_GIT_COMMIT", "8aa96be1234").withProperty("RENDER_GIT_REPO_SLUG", "acme/repo");
        AdminDiagnosticsService service = new AdminDiagnosticsService(env, null, null, () -> 0, () -> true, (r, s, t) -> { calls.incrementAndGet(); return null; });
        assertEquals("Unavailable", service.commitMessage());
        assertEquals("Unavailable", service.commitMessage());
        assertEquals(1, calls.get());
    }

    @Test void githubTokenNeverAppearsInThePayload() throws Exception {
        MockEnvironment env = new MockEnvironment().withProperty("GIT_COMMIT_SHA", "8aa96be").withProperty("GITHUB_BACKEND_REPO", "acme/repo")
            .withProperty("GITHUB_TOKEN", "ghp_secret_token_value").withProperty("GITHUB_PAT", "ghp_pat_value");
        AdminDiagnosticsService service = new AdminDiagnosticsService(env, null, null, () -> 0, () -> true, (r, s, t) -> "subject");
        String serialized = MAPPER.writeValueAsString(service.snapshot());
        assertFalse(serialized.contains("ghp_secret_token_value") || serialized.contains("ghp_pat_value"));
    }

    @Test void gitHubResponseParserReadsTheCommitMessageAndIgnoresFileDiffs() throws Exception {
        String body = "{\"sha\":\"abc\",\"message\":\"top-level is not it\",\"commit\":{\"author\":{\"name\":\"n\"},\"message\":\"Real subject\\n\\nbody\"},\"files\":[{\"patch\":\"@@ big\"}]}";
        assertEquals("Real subject\n\nbody", GitHubCommitSubjectClient.readCommitMessage(new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8))));
        assertNull(GitHubCommitSubjectClient.readCommitMessage(new ByteArrayInputStream("{\"sha\":\"abc\"}".getBytes(StandardCharsets.UTF_8))));
        assertNull(GitHubCommitSubjectClient.readCommitMessage(new ByteArrayInputStream("[]".getBytes(StandardCharsets.UTF_8))));
    }

    private static String fallback(MockEnvironment env) {
        return new AdminDiagnosticsService(env, null, null, () -> 0, () -> true).commitHash();
    }
}
