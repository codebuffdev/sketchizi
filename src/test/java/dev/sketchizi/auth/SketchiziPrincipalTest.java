package dev.sketchizi.auth;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;

class SketchiziPrincipalTest {
    @Test void githubIdentityUsesImmutableProviderIdAndDoesNotDependOnEmail() {
        var raw = new DefaultOAuth2User(
                List.of(new SimpleGrantedAuthority("ROLE_USER")),
                Map.of("id", 123456L, "login", "diagrammer", "name", "Diagram User", "avatar_url", "https://avatars.example.test/u/123"),
                "id");

        SketchiziPrincipal principal = SketchiziPrincipal.fromGitHub(raw);

        assertEquals("github", principal.getProvider());
        assertEquals("123456", principal.getProviderSubject());
        assertEquals("github:123456", principal.getSubject());
        assertEquals("Diagram User", principal.getFullName());
        assertEquals("", principal.getEmail());
        assertEquals("https://avatars.example.test/u/123", principal.getPicture());
    }

    @Test void githubPrincipalRejectsMissingStableProviderId() {
        var raw = new DefaultOAuth2User(
                List.of(new SimpleGrantedAuthority("ROLE_USER")),
                Map.of("login", "diagrammer"), "login");
        assertThrows(IllegalArgumentException.class, () -> SketchiziPrincipal.fromGitHub(raw));
    }
}
