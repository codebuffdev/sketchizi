package dev.sketchizi.auth.role;

import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Restricts a controller method (or a whole controller) to accounts whose resolved role is at least
 * {@link #value()}. Enforced by {@link RequireRoleInterceptor}; blocked calls get HTTP 403 with
 * {@code {"code":"UPGRADE_REQUIRED"|"ADMIN_REQUIRED","requiredRole":...,"currentRole":...}}.
 */
@Documented
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.METHOD, ElementType.TYPE})
public @interface RequireRole {
    UserRole value();
}
