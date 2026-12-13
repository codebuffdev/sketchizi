package dev.sketchizi.auth;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletRequest;

import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfFilter;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.filter.OncePerRequestFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import java.io.IOException;
import java.net.URI;
import java.util.Locale;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration(value = "authSecurityConfig")
public class SecurityConfig {
    /**
     * The XSRF-TOKEN cookie. When the frontend origin differs from this service's public origin the browser only
     * stores/sends the cookie cross-site as {@code SameSite=None; Secure}; otherwise Lax is kept. The frontend does
     * not depend on the cookie alone: GET /api/auth/csrf returns the token in the JSON body for the X-XSRF-TOKEN header.
     * Override with CSRF_COOKIE_SAMESITE=auto|none|lax|strict.
     */
    @Bean
    CookieCsrfTokenRepository csrfTokenRepository(
            @Value("${COOKIE_SECURE:true}") boolean secure,
            @Value("${app.security.csrf-cookie-same-site:auto}") String sameSiteSetting,
            @Value("${app.frontend-origin:https://sketchizi.pages.dev}") String frontendOrigin,
            @Value("${PUBLIC_BASE_URL:}") String publicBaseUrl) {
        CookieCsrfTokenRepository repo = CookieCsrfTokenRepository.withHttpOnlyFalse();
        repo.setCookiePath("/");
        String sameSite = resolveCsrfSameSite(sameSiteSetting, frontendOrigin, publicBaseUrl, secure);
        repo.setCookieCustomizer(cookie -> cookie.sameSite(sameSite).secure(secure));
        return repo;
    }

    /** SameSite=None is only valid together with Secure, so it falls back to Lax on plain HTTP. */
    static String resolveCsrfSameSite(String setting, String frontendOrigin, String publicBaseUrl, boolean secure) {
        String value = setting == null ? "" : setting.trim().toLowerCase(Locale.ROOT);
        switch (value) {
            case "none": return secure ? "None" : "Lax";
            case "strict": return "Strict";
            case "lax": return "Lax";
            default: return secure && isCrossOrigin(frontendOrigin, publicBaseUrl) ? "None" : "Lax";
        }
    }

    private static boolean isCrossOrigin(String frontendOrigin, String publicBaseUrl) {
        String frontend = originOf(frontendOrigin);
        String backend = originOf(publicBaseUrl);
        return frontend != null && backend != null && !frontend.equals(backend);
    }

    private static String originOf(String url) {
        if (url == null || url.isBlank()) return null;
        try {
            URI uri = URI.create(url.trim());
            if (uri.getScheme() == null || uri.getHost() == null) return null;
            int port = uri.getPort();
            return uri.getScheme().toLowerCase(Locale.ROOT) + "://" + uri.getHost().toLowerCase(Locale.ROOT) + (port == -1 ? "" : ":" + port);
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }

    /**
     * Spring Security 6 defers CSRF token creation until something reads it, so the first mutating request
     * after a restart or cookie wipe could arrive with no token. Reading it here materializes the token and its
     * cookie on every response instead.
     */
    static final class CsrfCookieFilter extends OncePerRequestFilter {
        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            Object token = request.getAttribute(CsrfToken.class.getName());
            if (token instanceof CsrfToken csrfToken) csrfToken.getToken();
            chain.doFilter(request, response);
        }
    }

    /**
     * Cross-origin frontends (e.g. a Pages preview calling the API directly) must be able to send and read the
     * CSRF header. Only FRONTEND_ORIGIN is allowed, with credentials, so the session cookie keeps working.
     */
    @Bean
    CorsConfigurationSource corsConfigurationSource(
            @Value("${app.frontend-origin:https://sketchizi.pages.dev}") String frontendOrigin,
            @Value("${app.mode:cloud}") String appMode) {
        CorsConfiguration config = new CorsConfiguration();
        if ("local".equalsIgnoreCase(appMode)) {
            config.setAllowedOriginPatterns(List.of(
                frontendOrigin.replaceAll("/+$", ""),
                "https://sketchizi.pages.dev",
                "http://localhost:*",
                "http://127.0.0.1:*"
            ));
            config.setAllowPrivateNetwork(true);
        } else {
            config.setAllowedOrigins(List.of(frontendOrigin.replaceAll("/+$", "")));
        }
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Content-Type", "Accept", "Authorization", "If-Match", "X-XSRF-TOKEN", "X-CSRF-TOKEN", "X-Sketchizi-DB-Config"));
        config.setExposedHeaders(List.of("X-XSRF-TOKEN", "X-CSRF-TOKEN"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }

    @Bean
    @Order(2)
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            CookieCsrfTokenRepository csrfRepository,
            JdbcTemplate jdbc,
            ObjectMapper mapper,
            ClientRegistrationRepository clientRegistrationRepository,
            @Value("${app.frontend-origin:https://sketchizi.pages.dev}") String frontendOrigin,
            @Value("${app.auth.github-enabled:false}") boolean githubEnabled,
            @Value("${app.mode:cloud}") String appMode) throws Exception {

        OidcUserService oidcUserService = new OidcUserService();
        DefaultOAuth2UserService oauth2UserService = new DefaultOAuth2UserService();
        DefaultOAuth2AuthorizationRequestResolver defaultAuthorizationResolver =
                new DefaultOAuth2AuthorizationRequestResolver(clientRegistrationRepository, "/oauth2/authorization");
        OAuth2AuthorizationRequestResolver authorizationResolver = new OAuth2AuthorizationRequestResolver() {
            @Override public org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest resolve(HttpServletRequest request) {
                if (!githubEnabled && request.getRequestURI().endsWith("/oauth2/authorization/github")) return null;
                return defaultAuthorizationResolver.resolve(request);
            }
            @Override public org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest resolve(HttpServletRequest request, String clientRegistrationId) {
                if (!githubEnabled && "github".equals(clientRegistrationId)) return null;
                return defaultAuthorizationResolver.resolve(request, clientRegistrationId);
            }
        };

        boolean localMode = "local".equalsIgnoreCase(appMode);
        // Only the BYODB-aware prefixes may use the header to skip sign-in / CSRF. A global matcher would let
        // any request carrying the header bypass authorization on every other endpoint (admin, AI, ...).
        org.springframework.security.web.util.matcher.RequestMatcher customByodbMatcher = req -> {
            String header = req.getHeader("X-Sketchizi-DB-Config");
            if (header == null || header.isBlank()) return false;
            String path = req.getRequestURI();
            return path != null && (path.equals("/api/workspace") || path.startsWith("/api/workspace/")
                    || path.startsWith("/api/byodb/") || path.equals("/api/health/db"));
        };
        http.cors(Customizer.withDefaults()).csrf(
                        csrf -> {
                            csrf.csrfTokenRepository(csrfRepository)
                                .csrfTokenRequestHandler(new CsrfTokenRequestAttributeHandler())
                                .ignoringRequestMatchers("/api/byodb/**", "/api/health/**")
                                .ignoringRequestMatchers(customByodbMatcher);
                            if (localMode) {
                                csrf.ignoringRequestMatchers("/api/workspace/**");
                            }
                        })
                .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class)
                .authorizeHttpRequests(
                        auth -> {
                            auth.requestMatchers("/api/health/db", "/api/byodb/**").permitAll();
                            auth.requestMatchers(customByodbMatcher).permitAll();
                            if (localMode) {
                                auth.requestMatchers("/api/workspace/**").permitAll();
                            }
                            auth.requestMatchers(HttpMethod.GET, "/api/reviews", "/api/reviews/summary").permitAll()
                                .requestMatchers(HttpMethod.POST, "/api/team-applications").permitAll()
                                .requestMatchers(
                                        "/auth/login/google",
                                        "/auth/login/github",
                                        "/api/github/callback",
                                        "/oauth2/**",
                                        "/login/oauth2/**",
                                        "/actuator/health",
                                        "/error")
                                .permitAll()
                                .requestMatchers(
                                        "/health",
                                        "/collaboration",
                                        "/api/auth/me",
                                        "/api/auth/providers",
                                        "/api/auth/csrf",
                                        "/api/csrf",
                                        "/api/auth/logout",
                                        "/api/warmup")
                                .permitAll()
                                .anyRequest()
                                .authenticated();
                        })
                .oauth2Login(
                        oauth -> oauth.authorizationEndpoint(endpoint -> endpoint.authorizationRequestResolver(authorizationResolver))
                                .userInfoEndpoint(
                                        userInfo -> userInfo
                                                .oidcUserService(request -> SketchiziPrincipal.fromGoogle(oidcUserService.loadUser(request)))
                                                .userService(request -> {
                                                    OAuth2User loaded = oauth2UserService.loadUser(request);
                                                    if (!"github".equals(request.getClientRegistration().getRegistrationId())) return loaded;
                                                    return SketchiziPrincipal.fromGitHub(loaded);
                                                }))
                                .successHandler((request, response, authentication) -> {
                                    SketchiziPrincipal user = (SketchiziPrincipal) authentication.getPrincipal();
                                    SketchiziUserRecorder.recordLogin(jdbc, user);

                                    String returnTo = AuthController.safeReturnTo(
                                            (String) request.getSession()
                                                    .getAttribute(AuthController.RETURN_TO_SESSION_KEY));

                                    request.getSession().removeAttribute(AuthController.RETURN_TO_SESSION_KEY);
                                    response.setHeader("Cache-Control", "no-store");
                                    response.sendRedirect(frontendOrigin.replaceAll("/$", "") + returnTo);
                                })
                                .failureHandler(
                                        (request, response, exception) -> {
                                            response.setHeader("Cache-Control", "no-store");
                                            response.sendRedirect(frontendOrigin.replaceAll("/$", "") + "/?authError=login_failed");
                                        }
                                )
                )
                .logout(
                        logout -> logout.logoutUrl("/api/auth/logout")
                                .invalidateHttpSession(true)
                                .clearAuthentication(true)
                                .deleteCookies("SESSION", "JSESSIONID")
                                .logoutSuccessHandler(
                                        (request, response, authentication) ->
                                        {
                                            response.setStatus(204);
                                            response.setHeader("Cache-Control", "no-store");
                                        }
                                )
                )
                .exceptionHandling(
                        exceptions ->
                                exceptions.authenticationEntryPoint(
                                        (request, response, exception) ->
                                        {
                                            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                                            response.setHeader("Cache-Control", "no-store");
                                            mapper.writeValue(response.getOutputStream(), Map.of("authenticated", false, "error", "unauthorized"));
                                        }
                                )
                )
                .headers(headers -> headers.cacheControl(Customizer.withDefaults()));
        return http.build();
    }

}