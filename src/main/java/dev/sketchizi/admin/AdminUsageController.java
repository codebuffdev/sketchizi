package dev.sketchizi.admin;

import dev.sketchizi.auth.role.RequireRole;
import dev.sketchizi.auth.role.UserRole;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Admin-only usage report. The payload lists every account's email, so authorization is server-side
 * ({@link RequireRole}: anonymous -> 401, non-admin -> 403), responses are never cached, and each read is logged.
 */
@RestController
@RequireRole(UserRole.ADMIN)
public class AdminUsageController {
    private static final Logger log = LoggerFactory.getLogger(AdminUsageController.class);
    private final AdminUsageService service;

    public AdminUsageController(AdminUsageService service) { this.service = service; }

    @GetMapping("/api/admin/usage")
    public ResponseEntity<Map<String, Object>> usage(@RequestParam(name = "range", required = false) String range, Authentication authentication) {
        String normalized = AdminUsageService.normalizeRange(range);
        // Audit trail for reads of other accounts' data; the account subject only, never emails.
        log.info("Admin usage report read; admin={} range={}", authentication == null ? "unknown" : authentication.getName(), normalized);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).header("Pragma", "no-cache").body(service.report(normalized));
    }
}
