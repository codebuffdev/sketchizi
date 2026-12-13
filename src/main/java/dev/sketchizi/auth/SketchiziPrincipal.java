package dev.sketchizi.auth;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Collections;
import java.util.Map;
import java.io.Serial;
import java.io.Serializable;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;
import org.springframework.security.oauth2.core.user.OAuth2User;

/**
 * Provider-neutral principal adapter. OidcUser is retained at the application boundary
 * because existing account features consume it; for GitHub, OIDC-only values are null.
 * The provider-qualified subject keeps GitHub identities separate from Google identities.
 */
public final class SketchiziPrincipal implements OidcUser, Serializable {
    @Serial private static final long serialVersionUID = 1L;
    private final String provider;
    private final String providerSubject;
    private final String subject;
    private final String email;
    private final String fullName;
    private final String picture;
    private final OAuth2User delegate;
    private final OidcUser oidcDelegate;
    private final Map<String, Object> claims;

    private SketchiziPrincipal(String provider, String providerSubject, String email, String fullName,
            String picture, OAuth2User delegate, OidcUser oidcDelegate) {
        this.provider = provider;
        this.providerSubject = providerSubject;
        this.subject = "google".equals(provider) ? providerSubject : provider + ":" + providerSubject;
        this.email = clean(email);
        this.fullName = clean(fullName);
        this.picture = clean(picture);
        this.delegate = delegate;
        this.oidcDelegate = oidcDelegate;
        Map<String, Object> mapped = new LinkedHashMap<>(delegate.getAttributes());
        mapped.put("sub", this.subject);
        if (!this.email.isBlank()) mapped.put("email", this.email);
        if (!this.fullName.isBlank()) mapped.put("name", this.fullName);
        if (!this.picture.isBlank()) mapped.put("picture", this.picture);
        this.claims = Collections.unmodifiableMap(mapped);
    }

    public static SketchiziPrincipal fromGoogle(OidcUser user) {
        String name = first(user.getFullName(), user.getPreferredUsername(), user.getEmail());
        return new SketchiziPrincipal("google", user.getSubject(), user.getEmail(), name, user.getPicture(), user, user);
    }

    public static SketchiziPrincipal fromGitHub(OAuth2User user) {
        Map<String, Object> attrs = user.getAttributes();
        Object id = attrs.get("id");
        if (id == null || String.valueOf(id).isBlank()) throw new IllegalArgumentException("GitHub did not return a stable account ID.");
        String login = string(attrs.get("login"));
        String name = first(string(attrs.get("name")), login);
        return new SketchiziPrincipal("github", String.valueOf(id), string(attrs.get("email")), name, string(attrs.get("avatar_url")), user, null);
    }

    public String getProvider() { return provider; }
    public String getProviderSubject() { return providerSubject; }
    public String getEmail() { return email; }
    public String getFullName() { return fullName; }
    public String getPicture() { return picture; }
    @Override public String getSubject() { return subject; }
    @Override public Map<String, Object> getClaims() { return claims; }
    @Override public OidcIdToken getIdToken() { return oidcDelegate == null ? null : oidcDelegate.getIdToken(); }
    @Override public OidcUserInfo getUserInfo() { return oidcDelegate == null ? null : oidcDelegate.getUserInfo(); }
    @Override public Map<String, Object> getAttributes() { return claims; }
    @Override public Collection<? extends GrantedAuthority> getAuthorities() { return delegate.getAuthorities(); }
    @Override public String getName() { return subject; }

    private static String string(Object value) { return value == null ? "" : String.valueOf(value); }
    private static String clean(String value) { return value == null ? "" : value; }
    private static String first(String... values) {
        for (String value : values) if (value != null && !value.isBlank()) return value.trim();
        return "";
    }
}
