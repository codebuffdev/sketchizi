package dev.sketchizi.auth.role;

import dev.sketchizi.auth.SketchiziPrincipal;
import java.util.Locale;

/**
 * Provider-qualified identity used for role resolution. Google subjects are the raw OIDC {@code sub};
 * GitHub identities carry the GitHub account id and are never matched against Google admin subjects.
 */
public record AuthenticatedUser(String provider, String providerSubject, String email, boolean emailVerified) {
    public AuthenticatedUser {
        provider = provider == null || provider.isBlank() ? "google" : provider.trim().toLowerCase(Locale.ROOT);
        providerSubject = providerSubject == null ? "" : providerSubject.trim();
        email = email == null ? "" : email.trim();
    }

    /** Raw Google OIDC subject, or null for non-Google identities. */
    public String getGoogleSubject() {
        return "google".equals(provider) && !providerSubject.isEmpty() ? providerSubject : null;
    }

    public String getEmail() { return email.isEmpty() ? null : email; }

    /** Email matching is only trusted for Google identities whose email was not reported as unverified. */
    boolean emailTrusted() { return "google".equals(provider) && emailVerified; }

    public static AuthenticatedUser from(SketchiziPrincipal principal) {
        if (principal == null) return null;
        Object verified = principal.getClaims().get("email_verified");
        boolean emailVerified = !(Boolean.FALSE.equals(verified) || "false".equalsIgnoreCase(String.valueOf(verified)));
        return new AuthenticatedUser(principal.getProvider(), principal.getProviderSubject(), principal.getEmail(), emailVerified);
    }

    /**
     * Rebuilds an identity from the account id used by the AI gateway assertion and by workspace rows:
     * Google subjects are stored bare, GitHub subjects as {@code github:<id>}. The gateway only forwards
     * identities it introspected from a live session, so the email is treated as verified.
     */
    public static AuthenticatedUser fromAccountSubject(String accountSubject, String email) {
        return fromAccountSubject(accountSubject, email, true);
    }

    /** Same as above but lets the caller pass the verification state when the source provides it. */
    public static AuthenticatedUser fromAccountSubject(String accountSubject, String email, boolean emailVerified) {
        String subject = accountSubject == null ? "" : accountSubject.trim();
        int colon = subject.indexOf(':');
        if (colon > 0) return new AuthenticatedUser(subject.substring(0, colon), subject.substring(colon + 1), email, emailVerified);
        return new AuthenticatedUser("google", subject, email, emailVerified);
    }
}
