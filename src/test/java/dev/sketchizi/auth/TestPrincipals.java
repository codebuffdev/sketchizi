package dev.sketchizi.auth;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;

import java.time.Instant;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * Builds the same principal type production produces after login. Controllers that bind
 * {@code @AuthenticationPrincipal SketchiziPrincipal} receive null when a test authenticates with a
 * plain DefaultOidcUser (which oidcLogin() creates by default).
 */
public final class TestPrincipals {
    private TestPrincipals() {}

    public static RequestPostProcessor googleUser(String subject, String email) {
        return oidcLogin().oidcUser(googlePrincipal(subject, email, true));
    }

    /** Same as above but lets a test report email_verified=false, as Google does for unverified addresses. */
    public static RequestPostProcessor googleUser(String subject, String email, boolean emailVerified) {
        return oidcLogin().oidcUser(googlePrincipal(subject, email, emailVerified));
    }

    public static SketchiziPrincipal googlePrincipal(String subject, String email, boolean emailVerified) {
        return googlePrincipal(subject, email, subject, emailVerified);
    }

    public static SketchiziPrincipal googlePrincipal(String subject, String email, String displayName, boolean emailVerified) {
        Instant now = Instant.now();
        OidcIdToken idToken = OidcIdToken.withTokenValue("test-token")
                .subject(subject).claim("email", email).claim("name", displayName)
                .claim("email_verified", emailVerified)
                .issuedAt(now).expiresAt(now.plusSeconds(300)).build();
        DefaultOidcUser google = new DefaultOidcUser(AuthorityUtils.createAuthorityList("OIDC_USER"), idToken);
        return SketchiziPrincipal.fromGoogle(google);
    }
}
