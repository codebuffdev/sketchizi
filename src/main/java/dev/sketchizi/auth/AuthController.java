package dev.sketchizi.auth;

import dev.sketchizi.auth.role.AuthenticatedUser;
import dev.sketchizi.auth.role.UserRole;
import dev.sketchizi.auth.role.UserRoleService;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.stereotype.Controller;
import org.springframework.web.servlet.view.RedirectView;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Controller
public class AuthController {
    private static final Logger logger = LoggerFactory.getLogger(AuthController.class);
    private final CollaborationHostTokenService hostTokenService;
    private final UserRoleService roleService;
    private final boolean githubEnabled;
    private final String frontendOrigin;

    public AuthController(CollaborationHostTokenService hostTokenService, UserRoleService roleService,
            @Value("${app.auth.github-enabled:false}") boolean githubEnabled,
            @Value("${app.frontend-origin:https://sketchizi.pages.dev}") String frontendOrigin) {
        this.hostTokenService = hostTokenService;
        this.roleService = roleService;
        this.githubEnabled = githubEnabled;
        this.frontendOrigin = frontendOrigin;
    }

    static final String RETURN_TO_SESSION_KEY = "SKETCHIZI_AUTH_RETURN_TO";

    @GetMapping("/api/auth/providers")
    public ResponseEntity<?> providers() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("google", true, "github", githubEnabled));
    }

    @GetMapping("/api/auth/me")
    public ResponseEntity<?> me(@AuthenticationPrincipal OidcUser user) {
        if (user == null) return ResponseEntity.status(401).cacheControl(CacheControl.noStore()).body(Map.of("authenticated", false));
        AuthenticatedUser identity = identityOf(user);
        UserRole role = roleService.resolve(identity);
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("id", user.getSubject());
        profile.put("email", safe(user.getEmail()));
        profile.put("name", safe(user.getFullName()));
        profile.put("picture", safe(user.getPicture()));
        // Additive: lets the AI gateway forward the verification state so admin-by-email stays consistent.
        profile.put("emailVerified", identity.emailVerified());
        // The frontend's resolveUserRole(user) reads these from the user object.
        profile.put("role", role.wire());
        profile.put("plan", role.wire());
        profile.put("isAdmin", role == UserRole.ADMIN);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("authenticated", true);
        body.put("user", profile);
        body.put("role", role.wire());
        body.put("plan", role.wire());
        body.put("isAdmin", role == UserRole.ADMIN);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }

    private static AuthenticatedUser identityOf(OidcUser user) {
        if (user instanceof SketchiziPrincipal principal) return AuthenticatedUser.from(principal);
        return new AuthenticatedUser("google", user.getSubject(), user.getEmail(), !Boolean.FALSE.equals(user.getEmailVerified()));
    }


    @PostMapping("/api/auth/collaboration-host-token")
    public ResponseEntity<?> collaborationHostToken(@AuthenticationPrincipal OidcUser user, @RequestBody Map<String, Object> body) {
        if (user == null) return ResponseEntity.status(401).cacheControl(CacheControl.noStore()).body(Map.of("error", "Sign in is required to host a collaboration."));
        Object roomValue = body.get("roomId");
        String roomId = roomValue instanceof String value ? value : "";
        if (!roomId.matches("[A-Za-z0-9_-]{20,64}")) return ResponseEntity.badRequest().cacheControl(CacheControl.noStore()).body(Map.of("error", "Invalid collaboration room."));
        String name = safe(user.getFullName()).trim();
        if (name.isBlank()) name = safe(user.getEmail()).trim();
        if (name.isBlank()) return ResponseEntity.unprocessableEntity().cacheControl(CacheControl.noStore()).body(Map.of("error", "Your account does not provide a usable display name or email address."));
        if (name.length() > 48) name = name.substring(0, 48).trim();
        try {
            String token = hostTokenService.issue(user.getSubject(), name, roomId);
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("token", token, "name", name));
        } catch (IllegalStateException exception) {
            // Log only the safe diagnostic message; never log the assertion or signing secret.
            logger.warn("Collaboration host authorization could not be issued: {}", exception.getMessage());
            return ResponseEntity.status(503).cacheControl(CacheControl.noStore()).body(Map.of("error", "Secure collaboration hosting is temporarily unavailable."));
        }
    }

    /**
     * Returns the active CSRF token in the body so clients never depend on reading the XSRF-TOKEN cookie
     * (blocked or unreadable cross-origin). getToken() forces the deferred token to be generated and bound to
     * this response (Set-Cookie) right now.
     */
    @GetMapping({"/api/auth/csrf", "/api/csrf"})
    public ResponseEntity<?> csrf(CsrfToken token) {
        String value = token.getToken();
        return ResponseEntity.ok()
                .header("Cache-Control", "no-store, no-cache, must-revalidate")
                .header("Pragma", "no-cache")
                .header(token.getHeaderName(), value)
                .body(Map.of("token", value, "headerName", token.getHeaderName(), "parameterName", token.getParameterName()));
    }

    @GetMapping("/auth/login/google")
    public RedirectView beginGoogleLogin(HttpServletRequest request) {
        return beginLogin(request, "google");
    }

    @GetMapping("/auth/login/github")
    public RedirectView beginGitHubLogin(HttpServletRequest request) {
        if (!githubEnabled) return new RedirectView(frontendOrigin.replaceAll("/$", "") + "/?authError=github_not_configured");
        return beginLogin(request, "github");
    }

    private RedirectView beginLogin(HttpServletRequest request, String provider) {
        String returnTo = safeReturnTo(request.getParameter("returnTo"));
        request.getSession(true).setAttribute(RETURN_TO_SESSION_KEY, returnTo);
        return new RedirectView("/oauth2/authorization/" + provider);
    }

    /** The standalone /workspace page was retired; the in-app Dashboard opens from this URL instead. */
    static final String DASHBOARD_RETURN_TO = "/?dashboard=1";

    private static boolean isLegacyWorkspacePath(String path) {
        return path != null && (path.equals("/workspace") || path.startsWith("/workspace/"));
    }

    static String safeReturnTo(String candidate) {
        if (candidate == null || candidate.isBlank()) return "/";
        if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.contains("\\") || candidate.contains("\r") || candidate.contains("\n")) return "/";
        try {
            URI uri = URI.create(candidate);
            if (uri.isAbsolute() || uri.getHost() != null || uri.getUserInfo() != null) return "/";
            if (isLegacyWorkspacePath(uri.getRawPath())) return DASHBOARD_RETURN_TO;
            return uri.getRawPath() + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery()) + (uri.getRawFragment() == null ? "" : "#" + uri.getRawFragment());
        } catch (IllegalArgumentException ex) { return "/"; }
    }

    private static String safe(String value) { return value == null ? "" : value; }
}
