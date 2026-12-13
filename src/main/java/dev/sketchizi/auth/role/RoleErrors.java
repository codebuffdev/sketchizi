package dev.sketchizi.auth.role;

import java.util.LinkedHashMap;
import java.util.Map;

/** Builds the structured 403 body shared by the interceptor, the guard and the workspace quotas. */
public final class RoleErrors {
    private RoleErrors() {}

    public static String codeFor(UserRole required) {
        return required == UserRole.ADMIN ? "ADMIN_REQUIRED" : "UPGRADE_REQUIRED";
    }

    public static String messageFor(UserRole required) {
        return required == UserRole.ADMIN ? "Administrator access is required." : "This feature requires the Pro plan.";
    }

    public static Map<String, Object> body(UserRole required, UserRole current) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", codeFor(required));
        body.put("error", messageFor(required));
        body.put("requiredRole", required.wire());
        body.put("currentRole", current.wire());
        return body;
    }
}
