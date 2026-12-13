package dev.sketchizi.auth.role;

import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.ResultSetExtractor;
import org.springframework.stereotype.Service;

/**
 * Single source of truth for "admin" | "pro" | "free".
 *
 * <ol>
 *   <li>Google subject in {@code ADMIN_GOOGLE_SUBJECTS} -> admin</li>
 *   <li>Email in {@code APP_WORKSPACE_ADMIN_EMAILS} (case-insensitive, Google identities only) -> admin</li>
 *   <li>{@code role} or {@code plan} = 'pro' on the user's {@code sketchizi_users} row -> pro</li>
 *   <li>otherwise -> free</li>
 * </ol>
 * Admin is decided only by configuration, never by the database, so a stored value can not escalate to admin.
 */
@Service
public class UserRoleService {
    private static final Logger log = LoggerFactory.getLogger(UserRoleService.class);

    /** Reports whether the user currently holds a paid (pro) entitlement. */
    @FunctionalInterface
    public interface PaidTierLookup { boolean hasPaidTier(AuthenticatedUser user); }

    private final Set<String> adminSubjects;
    private final Set<String> adminEmails;
    private final PaidTierLookup paidTier;

    @Autowired
    public UserRoleService(@Value("${app.admin-google-subjects:}") String adminGoogleSubjects,
            @Value("${app.workspace.admin-emails:}") String workspaceAdminEmails,
            JdbcTemplate jdbc) {
        this(adminGoogleSubjects, workspaceAdminEmails, new JdbcPaidTierLookup(jdbc));
    }

    public UserRoleService(String adminGoogleSubjects, String workspaceAdminEmails, PaidTierLookup paidTier) {
        this.adminSubjects = parse(adminGoogleSubjects, false);
        this.adminEmails = parse(workspaceAdminEmails, true);
        this.paidTier = paidTier == null ? user -> false : paidTier;
    }

    public UserRole resolve(AuthenticatedUser user) {
        if (user == null) return UserRole.FREE;
        if (isConfiguredAdmin(user)) return UserRole.ADMIN;
        return paidTier.hasPaidTier(user) ? UserRole.PRO : UserRole.FREE;
    }

    /** Canonical lowercase role: "admin", "pro" or "free". */
    public String resolveRole(AuthenticatedUser user) { return resolve(user).wire(); }

    /** The plan mirrors the role: admins report "admin", paid users "pro", everyone else "free". */
    public String resolvePlan(AuthenticatedUser user) { return resolveRole(user); }

    /** Configured admin Google subjects (immutable). Used by admin reporting to resolve roles in SQL. */
    public Set<String> adminSubjects() { return adminSubjects; }

    /** Configured admin emails, lowercase (immutable). Google identities only, same as {@link #isConfiguredAdmin}. */
    public Set<String> adminEmails() { return adminEmails; }

    /** Configuration-only admin check. Never touches the database, so it is safe on hot paths. */
    public boolean isConfiguredAdmin(AuthenticatedUser user) {
        if (user == null) return false;
        String subject = user.getGoogleSubject();
        if (subject != null && adminSubjects.contains(subject.trim())) return true;
        String email = user.getEmail();
        return user.emailTrusted() && email != null && adminEmails.contains(email.trim().toLowerCase(Locale.ROOT));
    }

    private static Set<String> parse(String csv, boolean lowercase) {
        if (csv == null) return Set.of();
        return Arrays.stream(csv.split(","))
            .map(String::trim)
            .map(value -> lowercase ? value.toLowerCase(Locale.ROOT) : value)
            .filter(value -> !value.isEmpty())
            .collect(Collectors.toUnmodifiableSet());
    }

    /** Reads role/plan from sketchizi_users. Fails closed (free) when the lookup fails; short TTL cache. */
    static final class JdbcPaidTierLookup implements PaidTierLookup {
        private static final long TTL_MILLIS = 15_000L;
        private static final int MAX_ENTRIES = 10_000;
        private record Entry(boolean paid, long expiresAt) {}

        private final JdbcTemplate jdbc;
        private final ConcurrentHashMap<String, Entry> cache = new ConcurrentHashMap<>();

        JdbcPaidTierLookup(JdbcTemplate jdbc) { this.jdbc = jdbc; }

        @Override
        public boolean hasPaidTier(AuthenticatedUser user) {
            if (user.providerSubject().isEmpty()) return false;
            String key = user.provider() + '\u0000' + user.providerSubject();
            long now = System.currentTimeMillis();
            Entry cached = cache.get(key);
            if (cached != null && cached.expiresAt() > now) return cached.paid();
            try {
                ResultSetExtractor<Boolean> extractor = rs -> rs.next() && (isPro(rs.getString(1)) || isPro(rs.getString(2)));
                boolean paid = Boolean.TRUE.equals(jdbc.query(
                    "SELECT role, plan FROM sketchizi_users WHERE provider = ? AND provider_subject = ?",
                    extractor, user.provider(), user.providerSubject()));
                if (cache.size() >= MAX_ENTRIES) cache.clear();
                cache.put(key, new Entry(paid, now + TTL_MILLIS));
                return paid;
            } catch (DataAccessException unavailable) {
                log.warn("Paid-tier lookup failed; treating account as free. causeType={}", unavailable.getClass().getSimpleName());
                return false;
            }
        }

        private static boolean isPro(String value) { return value != null && "pro".equals(value.trim().toLowerCase(Locale.ROOT)); }
    }
}
