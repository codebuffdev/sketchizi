package dev.sketchizi.auth.role;

import dev.sketchizi.auth.SketchiziPrincipal;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Read-only admin inspector for the effective per-role limits. Admin-only via {@link RequireRole}. */
@RestController
@RequireRole(UserRole.ADMIN)
public class AdminEntitlementsController {
    private final int proDiagramLimit;
    private final int proDocumentBytes;

    public AdminEntitlementsController(@Value("${app.entitlements.pro-diagram-limit:50}") int proDiagramLimit,
            @Value("${app.entitlements.pro-document-bytes:10485760}") int proDocumentBytes) {
        this.proDiagramLimit = proDiagramLimit;
        this.proDocumentBytes = proDocumentBytes;
    }

    @GetMapping("/api/admin/entitlements")
    public ResponseEntity<Map<String, Object>> entitlements(@AuthenticationPrincipal SketchiziPrincipal user) {
        Map<String, Object> limits = new LinkedHashMap<>();
        limits.put("free", Map.of("diagrams", dev.sketchizi.workspace.WorkspaceService.MAX_DIAGRAMS_PER_USER,
            "documentBytes", dev.sketchizi.workspace.WorkspaceService.MAX_DOCUMENT_BYTES));
        limits.put("pro", Map.of("diagrams", proDiagramLimit, "documentBytes", proDocumentBytes));
        limits.put("admin", Map.of("diagrams", "unlimited", "documentBytes", "unlimited"));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
            .body(Map.of("role", UserRole.ADMIN.wire(), "limits", limits));
    }
}
