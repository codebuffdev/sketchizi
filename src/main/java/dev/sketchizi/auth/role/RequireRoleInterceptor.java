package dev.sketchizi.auth.role;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.sketchizi.ai.security.AiAccountPrincipal;
import dev.sketchizi.auth.SketchiziPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Map;
import org.springframework.core.annotation.AnnotatedElementUtils;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

@Component
public class RequireRoleInterceptor implements HandlerInterceptor {
    private final UserRoleService roles;
    private final ObjectMapper mapper;

    public RequireRoleInterceptor(UserRoleService roles, ObjectMapper mapper) {
        this.roles = roles;
        this.mapper = mapper;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        if (!(handler instanceof HandlerMethod method)) return true;
        RequireRole required = AnnotatedElementUtils.findMergedAnnotation(method.getMethod(), RequireRole.class);
        if (required == null) required = AnnotatedElementUtils.findMergedAnnotation(method.getBeanType(), RequireRole.class);
        if (required == null) return true;

        AuthenticatedUser user = currentUser(SecurityContextHolder.getContext().getAuthentication());
        if (user == null) {
            write(response, 401, Map.of("authenticated", false, "error", "unauthorized"));
            return false;
        }
        UserRole current = roles.resolve(user);
        if (current.atLeast(required.value())) return true;
        write(response, 403, RoleErrors.body(required.value(), current));
        return false;
    }

    static AuthenticatedUser currentUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) return null;
        Object principal = authentication.getPrincipal();
        if (principal instanceof SketchiziPrincipal p) return AuthenticatedUser.from(p);
        if (principal instanceof AiAccountPrincipal p) return AuthenticatedUser.fromAccountSubject(p.accountId(), p.email());
        return null;
    }

    private void write(HttpServletResponse response, int status, Map<String, ?> body) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setHeader("Cache-Control", "no-store");
        mapper.writeValue(response.getOutputStream(), body);
    }
}
