package dev.sketchizi.auth;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Records a successful login in sketchizi_users. Extracted from the OAuth success handler so the exact SQL can be
 * tested against a real database. The upsert deliberately never writes role or plan: a database grant such as Pro
 * must survive every later login (new rows get the 'free' column defaults).
 */
public final class SketchiziUserRecorder {
    private SketchiziUserRecorder() {}

    public static void recordLogin(JdbcTemplate jdbc, SketchiziPrincipal user) {
        jdbc.update("""
                INSERT INTO sketchizi_users
                    (provider, provider_subject, email, display_name,
                     picture_url, last_seen_at)
                VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (provider, provider_subject)
                DO UPDATE SET
                    email = EXCLUDED.email,
                    display_name = EXCLUDED.display_name,
                    picture_url = EXCLUDED.picture_url,
                    last_seen_at = CURRENT_TIMESTAMP
                """,
            user.getProvider(),
            user.getProviderSubject(),
            user.getEmail(),
            user.getFullName(),
            user.getPicture());
    }
}
