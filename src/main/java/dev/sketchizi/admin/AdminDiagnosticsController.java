package dev.sketchizi.admin;

import dev.sketchizi.auth.role.RequireRole;
import dev.sketchizi.auth.role.UserRole;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin-only telemetry. Authorization is enforced server-side by {@code RequireRoleInterceptor}, which uses the
 * same ADMIN_GOOGLE_SUBJECTS / APP_WORKSPACE_ADMIN_EMAILS resolver as /api/auth/me: anonymous -> 401, non-admin -> 403.
 */
@RestController
@RequireRole(UserRole.ADMIN)
public class AdminDiagnosticsController {
    private final AdminDiagnosticsService service;

    public AdminDiagnosticsController(AdminDiagnosticsService service) { this.service = service; }

    @GetMapping("/api/admin/diagnostics")
    public ResponseEntity<Map<String, Object>> diagnostics() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).header("Pragma", "no-cache").body(service.snapshot());
    }
}
