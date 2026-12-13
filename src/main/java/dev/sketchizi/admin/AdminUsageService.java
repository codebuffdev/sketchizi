package dev.sketchizi.admin;

import dev.sketchizi.auth.role.UserRoleService;
import dev.sketchizi.workspace.WorkspaceService;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Builds the payload for the admin "Usage & Quotas" dashboard (GET /api/admin/usage).
 *
 * <p>Account identity: AI and workspace rows key accounts by the account subject (Google: bare subject, other
 * providers: {@code provider:subject}); {@code sketchizi_users} stores provider and provider_subject separately,
 * so the join key is rebuilt in SQL. Roles are resolved exactly like {@link UserRoleService}: configured admin
 * (Google subject or email), else {@code role}/{@code plan} = 'pro', else free. The email match cannot check
 * email_verified here because that flag is not stored; Google emails are verified in practice.
 *
 * <p>Numbers that the backend does not track are omitted (the UI renders "—"), never reported as 0:
 * quota rejections are not persisted, and GitHub repository usage is not counted server-side.
 */
@Service
public class AdminUsageService {
    public static final int MAX_ACCOUNTS = 200;
    static final int MAX_SERIES_DAYS = 90;
    private static final Map<String, Duration> RANGES = Map.of("24h", Duration.ofHours(24), "7d", Duration.ofDays(7), "30d", Duration.ofDays(30));
    public static final String DEFAULT_RANGE = "7d";

    private final NamedParameterJdbcTemplate jdbc;
    private final UserRoleService roles;
    private final int proDiagramLimit;
    private final int accountQuestionLimit;
    private final int windowHours;
    private final int maxConcurrent;

    @Autowired
    public AdminUsageService(JdbcTemplate jdbc, UserRoleService roles,
            @Value("${app.entitlements.pro-diagram-limit:50}") int proDiagramLimit,
            @Value("${app.limits.account-question-limit:10}") int accountQuestionLimit,
            @Value("${app.limits.account-window-hours:12}") int windowHours,
            @Value("${app.limits.max-concurrent-requests:2}") int maxConcurrent) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
        this.roles = roles;
        // Same clamping as WorkspaceService / AiUsageRepository so the dashboard shows the caps that are enforced.
        this.proDiagramLimit = Math.max(WorkspaceService.MAX_DIAGRAMS_PER_USER, proDiagramLimit);
        this.accountQuestionLimit = Math.max(1, accountQuestionLimit);
        this.windowHours = Math.max(1, windowHours);
        this.maxConcurrent = Math.max(1, maxConcurrent);
    }

    /** Unknown or missing ranges fall back to 7d, matching the client's default. */
    public static String normalizeRange(String range) {
        String value = range == null ? "" : range.trim().toLowerCase(Locale.ROOT);
        return RANGES.containsKey(value) ? value : DEFAULT_RANGE;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> report(String requestedRange) {
        return report(requestedRange, Instant.now());
    }

    Map<String, Object> report(String requestedRange, Instant nowInstant) {
        String range = normalizeRange(requestedRange);
        OffsetDateTime now = nowInstant.atOffset(ZoneOffset.UTC);
        OffsetDateTime rangeStart = now.minus(RANGES.get(range));
        OffsetDateTime windowStart = now.minusHours(windowHours);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("generatedAt", now.toInstant().toString());
        body.put("range", range);
        body.put("totals", totals());
        body.put("ai", ai(now, rangeStart));
        body.put("accounts", accounts(now, windowStart));
        return body;
    }

    private MapSqlParameterSource baseParams() {
        return new MapSqlParameterSource()
            .addValue("admins", roles.adminSubjects().toArray(new String[0]))
            .addValue("adminEmails", roles.adminEmails().toArray(new String[0]));
    }

    /** SQL fragment: accounts with their join key and effective role. Parameters: :admins, :adminEmails. */
    private static final String ACCOUNTS_CTE = """
        acct AS (
            SELECT u.id, u.email, u.display_name, u.last_seen_at,
                   CASE WHEN u.provider = 'google' THEN u.provider_subject ELSE u.provider || ':' || u.provider_subject END AS subject,
                   CASE WHEN u.provider = 'google' AND (u.provider_subject = ANY(CAST(:admins AS text[])) OR lower(u.email) = ANY(CAST(:adminEmails AS text[]))) THEN 'admin'
                        WHEN lower(u.role) = 'pro' OR lower(u.plan) = 'pro' THEN 'pro'
                        ELSE 'free' END AS eff_role
              FROM sketchizi_users u
        )""";

    private Map<String, Object> totals() {
        Map<String, Object> out = new LinkedHashMap<>();
        Map<String, Long> byRole = new LinkedHashMap<>();
        byRole.put("free", 0L);
        byRole.put("pro", 0L);
        byRole.put("admin", 0L);
        long[] accounts = {0L};
        jdbc.query("WITH " + ACCOUNTS_CTE + " SELECT eff_role, COUNT(*) AS n FROM acct GROUP BY eff_role", baseParams(), rs -> {
            long n = rs.getLong("n");
            byRole.merge(rs.getString("eff_role"), n, Long::sum);
            accounts[0] += n;
        });
        out.put("accounts", accounts[0]);
        jdbc.query("SELECT COUNT(*) AS projects, COALESCE(SUM(serialized_bytes), 0) AS bytes FROM sketchizi_ai.workspace_diagrams", rs -> {
            out.put("projects", rs.getLong("projects"));
            out.put("storageBytes", rs.getLong("bytes"));
        });
        out.putIfAbsent("projects", 0L);
        out.putIfAbsent("storageBytes", 0L);
        out.put("byRole", byRole);
        return out;
    }

    private Map<String, Object> ai(OffsetDateTime now, OffsetDateTime rangeStart) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("windowHours", windowHours);
        out.put("accountQuestionLimit", accountQuestionLimit);
        out.put("maxConcurrent", maxConcurrent);

        // Answered questions of any provider (built-in and BYOK) completed inside the range, bucketed by UTC day.
        TreeMap<LocalDate, Long> perDay = new TreeMap<>();
        jdbc.query("""
            SELECT (completed_at AT TIME ZONE 'UTC')::date AS day, COUNT(*) AS n
              FROM sketchizi_ai.ai_requests
             WHERE status = 'succeeded' AND completed_at >= :start
             GROUP BY 1
            """, new MapSqlParameterSource("start", rangeStart), rs -> {
            perDay.put(rs.getObject("day", LocalDate.class), rs.getLong("n"));
        });
        long total = perDay.values().stream().mapToLong(Long::longValue).sum();
        out.put("questionsInRange", total);

        // One point per day with zero-filled gaps so the chart has a continuous axis.
        List<Map<String, Object>> series = new ArrayList<>();
        LocalDate last = now.toLocalDate();
        LocalDate first = rangeStart.toLocalDate();
        if (first.isBefore(last.minusDays(MAX_SERIES_DAYS - 1L))) first = last.minusDays(MAX_SERIES_DAYS - 1L);
        for (LocalDate day = first; !day.isAfter(last); day = day.plusDays(1)) {
            Map<String, Object> point = new LinkedHashMap<>();
            point.put("date", day.toString());
            point.put("questions", perDay.getOrDefault(day, 0L));
            series.add(point);
        }
        out.put("series", series);
        return out;
    }

    private List<Map<String, Object>> accounts(OffsetDateTime now, OffsetDateTime windowStart) {
        MapSqlParameterSource params = baseParams()
            .addValue("windowStart", windowStart)
            .addValue("now", now)
            .addValue("freeLimit", WorkspaceService.MAX_DIAGRAMS_PER_USER)
            .addValue("proLimit", proDiagramLimit)
            .addValue("aiLimit", accountQuestionLimit)
            .addValue("max", MAX_ACCOUNTS);
        // "Highest usage first": rank by the worst of diagram and AI-window pressure against the limits that are
        // enforced, so the truncated page keeps the accounts closest to a cap. Admins are uncapped and rank last.
        String sql = "WITH " + ACCOUNTS_CTE + """
            ,
            dg AS (
                SELECT owner_subject, COUNT(*) AS n, COALESCE(SUM(serialized_bytes), 0) AS bytes
                  FROM sketchizi_ai.workspace_diagrams GROUP BY owner_subject
            ),
            ai AS (
                SELECT account_id, COUNT(*) AS n
                  FROM sketchizi_ai.ai_requests
                 WHERE provider = 'builtin'
                   AND ((status = 'succeeded' AND completed_at >= :windowStart) OR (status = 'pending' AND lease_expires_at > :now))
                 GROUP BY account_id
            )
            SELECT a.id, a.email, a.display_name, a.eff_role, a.last_seen_at,
                   COALESCE(dg.n, 0) AS projects, COALESCE(dg.bytes, 0) AS storage_bytes, COALESCE(ai.n, 0) AS ai_questions,
                   CASE WHEN a.eff_role = 'admin' THEN 0
                        ELSE GREATEST(COALESCE(dg.n, 0)::float8 / CASE WHEN a.eff_role = 'pro' THEN CAST(:proLimit AS int) ELSE CAST(:freeLimit AS int) END,
                                      COALESCE(ai.n, 0)::float8 / CAST(:aiLimit AS int)) END AS pressure
              FROM acct a
              LEFT JOIN dg ON dg.owner_subject = a.subject
              LEFT JOIN ai ON ai.account_id = a.subject
             ORDER BY pressure DESC, COALESCE(ai.n, 0) DESC, COALESCE(dg.bytes, 0) DESC, a.last_seen_at DESC, a.id
             LIMIT :max
            """;
        return jdbc.query(sql, params, (rs, row) -> {
            String role = rs.getString("eff_role");
            Map<String, Object> account = new LinkedHashMap<>();
            account.put("id", String.valueOf(rs.getLong("id")));
            account.put("email", rs.getString("email") == null ? "" : rs.getString("email"));
            String name = rs.getString("display_name");
            if (name != null && !name.isBlank()) account.put("name", name);
            account.put("role", role);
            account.put("projects", rs.getLong("projects"));
            account.put("storageBytes", rs.getLong("storage_bytes"));
            account.put("aiQuestions", rs.getLong("ai_questions"));
            var seen = rs.getObject("last_seen_at", OffsetDateTime.class);
            if (seen != null) account.put("lastActiveAt", seen.toInstant().toString());
            // Explicit overrides only where the enforced backend cap differs from the client's role default.
            if ("free".equals(role)) account.put("projectLimit", WorkspaceService.MAX_DIAGRAMS_PER_USER);
            else if ("pro".equals(role)) account.put("projectLimit", proDiagramLimit);
            return account;
        });
    }
}
