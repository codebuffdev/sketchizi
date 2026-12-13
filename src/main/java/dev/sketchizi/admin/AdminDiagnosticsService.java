package dev.sketchizi.admin;

import dev.sketchizi.collaboration.CollaborationWebSocketHandler;
import jakarta.annotation.PreDestroy;
import java.lang.management.ManagementFactory;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.function.IntSupplier;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.info.BuildProperties;
import org.springframework.boot.info.GitProperties;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Builds the admin telemetry payload. Safety rule: this class reads only an explicit allowlist of
 * configuration keys below (never the whole Environment), so credentials such as DATABASE_PASSWORD,
 * AI_IDENTITY_HMAC_SECRET, GROQ_API_KEY or GITHUB_TOKEN_ENCRYPTION_KEY can not reach the response.
 */
@Service
public class AdminDiagnosticsService {
    private static final Logger log = LoggerFactory.getLogger(AdminDiagnosticsService.class);
    private static final long DB_PROBE_TIMEOUT_MILLIS = 1000L;
    private static final Pattern HASH = Pattern.compile("[0-9a-fA-F]{7,64}");
    private static final Pattern BRANCH = Pattern.compile("[A-Za-z0-9._/#+@-]{1,120}");
    private static final List<String> COMMIT_ENV = List.of("GIT_COMMIT_SHA", "RENDER_GIT_COMMIT", "RAILWAY_GIT_COMMIT_SHA", "COMMIT_SHA");
    private static final List<String> BRANCH_ENV = List.of("GIT_BRANCH", "RENDER_GIT_BRANCH", "RAILWAY_GIT_BRANCH");
    private static final List<String> COMMIT_MESSAGE_ENV = List.of("GIT_COMMIT_MESSAGE", "COMMIT_MESSAGE", "RENDER_GIT_COMMIT_MESSAGE", "RAILWAY_GIT_COMMIT_MESSAGE");
    private static final List<String> REPO_KEYS = List.of("GITHUB_BACKEND_REPO", "app.github.backend-repo", "RENDER_GIT_REPO_SLUG");
    private static final List<String> GITHUB_TOKEN_KEYS = List.of("GITHUB_TOKEN", "GITHUB_PAT");
    private static final Pattern REPO_SLUG = Pattern.compile("[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}");
    /** After a failed GitHub lookup, do not try again for this long (each try can cost up to 2s). */
    private static final long GITHUB_RETRY_COOLDOWN_MILLIS = 5 * 60_000L;

    /** Resolves a commit's full message from a repository slug and SHA; returns null when unavailable. */
    interface GitHubCommitLookup { String commitMessage(String repo, String sha, String token); }
    static final String COMMIT_MESSAGE_UNAVAILABLE = "Unavailable";
    static final int COMMIT_MESSAGE_MAX_CHARS = 120;

    private final Environment env;
    private final GitProperties git;
    private final BuildProperties build;
    private final IntSupplier activeRooms;
    private final BooleanSupplier dbProbe;
    private final GitHubCommitLookup githubLookup;
    // Commit subjects fetched from GitHub, keyed by SHA: one lookup per deployed commit.
    private final ConcurrentHashMap<String, String> githubSubjectCache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Long> githubFailureAt = new ConcurrentHashMap<>();
    // One slot running and a tiny queue: a hung database can never pile up probe threads.
    private final ExecutorService probeExecutor = new ThreadPoolExecutor(1, 1, 0L, TimeUnit.MILLISECONDS,
        new ArrayBlockingQueue<>(1), task -> {
            Thread thread = new Thread(task, "sketchizi-admin-db-probe");
            thread.setDaemon(true);
            return thread;
        }, new ThreadPoolExecutor.AbortPolicy());

    @Autowired
    public AdminDiagnosticsService(Environment env, ObjectProvider<GitProperties> git, ObjectProvider<BuildProperties> build,
            CollaborationWebSocketHandler collaboration, JdbcTemplate jdbc) {
        this.env = env;
        this.git = git.getIfAvailable();
        this.build = build.getIfAvailable();
        this.activeRooms = collaboration::activeRoomCount;
        this.dbProbe = () -> pingDatabase(jdbc);
        this.githubLookup = new GitHubCommitSubjectClient();
    }

    /** Test constructor: no Spring context, database or WebSocket handler required. */
    AdminDiagnosticsService(Environment env, GitProperties git, BuildProperties build, IntSupplier activeRooms, BooleanSupplier dbProbe) {
        this(env, git, build, activeRooms, dbProbe, (repo, sha, token) -> null);
    }

    AdminDiagnosticsService(Environment env, GitProperties git, BuildProperties build, IntSupplier activeRooms, BooleanSupplier dbProbe,
            GitHubCommitLookup githubLookup) {
        this.githubLookup = githubLookup;
        this.env = env;
        this.git = git;
        this.build = build;
        this.activeRooms = activeRooms;
        this.dbProbe = dbProbe;
    }

    @PreDestroy
    void shutdown() { probeExecutor.shutdownNow(); }

    public Map<String, Object> snapshot() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("build", build());
        body.put("quotas", quotas());
        body.put("runtime", runtime());
        body.put("collab", Map.of("activeRooms", activeRooms.getAsInt()));
        return body;
    }

    private Map<String, Object> build() {
        String full = commitHash();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("shortHash", full.equals("unknown") ? "unknown" : full.substring(0, 7));
        out.put("fullHash", full);
        out.put("branch", branch());
        out.put("commitMessage", commitMessage());
        out.put("builtAt", builtAt());
        out.put("uptimeSeconds", Math.max(0L, ManagementFactory.getRuntimeMXBean().getUptime() / 1000L));
        return out;
    }

    /** Build-time git.properties wins (exact code that was compiled); environment variables cover builds without .git. */
    String commitHash() {
        String candidate = git == null ? null : git.getCommitId();
        if (candidate != null && HASH.matcher(candidate.trim()).matches()) return candidate.trim().toLowerCase(Locale.ROOT);
        for (String key : COMMIT_ENV) {
            String value = env.getProperty(key);
            if (value != null && HASH.matcher(value.trim()).matches()) return value.trim().toLowerCase(Locale.ROOT);
        }
        return "unknown";
    }

    String branch() {
        String candidate = git == null ? null : git.getBranch();
        if (candidate != null && BRANCH.matcher(candidate.trim()).matches()) return candidate.trim();
        for (String key : BRANCH_ENV) {
            String value = env.getProperty(key);
            if (value != null && BRANCH.matcher(value.trim()).matches()) return value.trim();
        }
        return "unknown";
    }

    /**
     * Commit subject, first match wins: git.properties (short, then full), then GIT_COMMIT_MESSAGE / COMMIT_MESSAGE /
     * RENDER_GIT_COMMIT_MESSAGE / RAILWAY_GIT_COMMIT_MESSAGE, then a one-time GitHub lookup for the deployed SHA
     * (cached), otherwise "Unavailable". Always a single line of at most {@value #COMMIT_MESSAGE_MAX_CHARS} characters.
     */
    String commitMessage() {
        if (git != null) {
            for (String key : List.of("commit.message.short", "commit.message.full")) {
                String subject = subject(git.get(key));
                if (subject != null) return subject;
            }
        }
        for (String key : COMMIT_MESSAGE_ENV) {
            String subject = subject(env.getProperty(key));
            if (subject != null) return subject;
        }
        String fromGitHub = githubSubject();
        return fromGitHub != null ? fromGitHub : COMMIT_MESSAGE_UNAVAILABLE;
    }

    /** Cached by SHA, so GitHub is asked at most once per deployed commit; null when it cannot be resolved. */
    private String githubSubject() {
        String sha = commitHash();
        if (sha.equals("unknown")) return null;
        String cached = githubSubjectCache.get(sha);
        if (cached != null) return cached;
        String repo = firstValue(REPO_KEYS);
        if (repo == null || !REPO_SLUG.matcher(repo).matches()) return null;
        synchronized (githubSubjectCache) {
            cached = githubSubjectCache.get(sha);
            if (cached != null) return cached;
            Long failedAt = githubFailureAt.get(sha);
            if (failedAt != null && System.currentTimeMillis() - failedAt < GITHUB_RETRY_COOLDOWN_MILLIS) return null;
            String subject = null;
            try {
                subject = subject(githubLookup.commitMessage(repo, sha, firstValue(GITHUB_TOKEN_KEYS)));
            } catch (RuntimeException unavailable) {
                log.warn("Commit message lookup failed; causeType={}", unavailable.getClass().getSimpleName());
            }
            if (subject == null) { githubFailureAt.put(sha, System.currentTimeMillis()); return null; }
            githubFailureAt.remove(sha);
            githubSubjectCache.put(sha, subject);
            return subject;
        }
    }

    private String firstValue(List<String> keys) {
        for (String key : keys) {
            String value = env.getProperty(key);
            if (value != null && !value.isBlank()) return value.trim();
        }
        return null;
    }

    /** First non-empty line, whitespace-collapsed and capped; null when nothing usable. */
    private static String subject(String raw) {
        if (raw == null) return null;
        String stripped = raw.strip();
        if (stripped.isEmpty()) return null;
        String line = stripped.split("\\R", 2)[0].replaceAll("\\s+", " ").strip();
        if (line.isEmpty()) return null;
        return line.length() > COMMIT_MESSAGE_MAX_CHARS ? line.substring(0, COMMIT_MESSAGE_MAX_CHARS - 1) + "…" : line;
    }

    /** ISO-8601 UTC instant, or null when no build metadata is available. */
    String builtAt() {
        // Spring Boot normalises git.build.time to an Instant for us.
        Instant fromGit = git == null ? null : git.getInstant("build.time");
        if (fromGit != null) return fromGit.toString();
        Instant fromBuildInfo = build == null ? null : build.getTime();
        return fromBuildInfo == null ? null : fromBuildInfo.toString();
    }

    private Map<String, Object> quotas() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("aiAccountQuestionLimit", intValue("AI_ACCOUNT_QUESTION_LIMIT", "app.limits.account-question-limit", 10));
        out.put("aiAccountWindowHours", intValue("AI_ACCOUNT_WINDOW_HOURS", "app.limits.account-window-hours", 12));
        out.put("aiConversationQuestionLimit", intValue("AI_CONVERSATION_QUESTION_LIMIT", "app.limits.conversation-question-limit", 5));
        out.put("aiMaxConcurrentRequests", intValue("AI_MAX_CONCURRENT_REQUESTS", "app.limits.max-concurrent-requests", 2));
        out.put("aiMaxDiagramElements", intValue("AI_MAX_DIAGRAM_ELEMENTS", "app.limits.max-elements", 1500));
        return out;
    }

    private Map<String, Object> runtime() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("geminiModel", stringValue("GEMINI_MODEL", "spring.ai.google.genai.chat.model", "gemini-3.5-flash-lite"));
        out.put("builtinModel", stringValue("GROQ_MODEL", "spring.ai.openai.chat.options.model", "openai/gpt-oss-120b"));
        out.put("githubOauthEnabled", boolValue("GITHUB_OAUTH_ENABLED", "app.auth.github-enabled", false));
        out.put("githubRepoAuthEnabled", boolValue("GITHUB_REPOSITORY_AUTHORIZATION_ENABLED", "app.github.repository-authorization-enabled", false));
        out.put("dbPoolSize", intValue("DB_POOL_SIZE", "spring.datasource.hikari.maximum-pool-size", 5));
        out.put("dbHealthy", dbProbe.getAsBoolean());
        out.put("frontendOrigin", stringValue("FRONTEND_ORIGIN", "app.frontend-origin", "https://sketchizi.pages.dev"));
        return out;
    }

    /** First non-blank value of the UPPER_SNAKE_CASE env var, then the dot.separated Spring property. Allowlisted keys only. */
    private String lookup(String envKey, String propertyKey) {
        for (String key : new String[] {envKey, propertyKey}) {
            String value = env.getProperty(key);
            if (value != null && !value.isBlank()) return value.trim();
        }
        return null;
    }

    private String stringValue(String envKey, String propertyKey, String fallback) {
        String value = lookup(envKey, propertyKey);
        return value == null ? fallback : value;
    }

    private int intValue(String envKey, String propertyKey, int fallback) {
        String value = lookup(envKey, propertyKey);
        if (value == null) return fallback;
        try { return Integer.parseInt(value); } catch (NumberFormatException invalid) { return fallback; }
    }

    private boolean boolValue(String envKey, String propertyKey, boolean fallback) {
        String value = lookup(envKey, propertyKey);
        if (value == null) return fallback;
        if (value.equalsIgnoreCase("true")) return true;
        if (value.equalsIgnoreCase("false")) return false;
        return fallback;
    }

    /** SELECT 1 bounded to one second end to end, including time spent waiting for a pooled connection. */
    private boolean pingDatabase(JdbcTemplate jdbc) {
        Future<Boolean> result;
        try {
            ConnectionCallback<Boolean> ping = connection -> {
                try (Statement statement = connection.createStatement()) {
                    statement.setQueryTimeout(1);
                    try (ResultSet rs = statement.executeQuery("SELECT 1")) { return rs.next() && rs.getInt(1) == 1; }
                }
            };
            result = probeExecutor.submit(() -> jdbc.execute(ping));
        } catch (RuntimeException rejected) {
            return false;
        }
        try {
            return Boolean.TRUE.equals(result.get(DB_PROBE_TIMEOUT_MILLIS, TimeUnit.MILLISECONDS));
        } catch (Exception unavailable) {
            result.cancel(true);
            if (unavailable instanceof InterruptedException) Thread.currentThread().interrupt();
            log.warn("Admin diagnostics database probe failed; causeType={}", unavailable.getClass().getSimpleName());
            return false;
        }
    }
}
