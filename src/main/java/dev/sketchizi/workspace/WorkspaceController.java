package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import dev.sketchizi.auth.SketchiziPrincipal;
import dev.sketchizi.auth.role.AuthenticatedUser;
import dev.sketchizi.workspace.WorkspaceDtos.DiagramMetadataRequest;
import dev.sketchizi.workspace.WorkspaceDtos.DiagramRequest;
import dev.sketchizi.workspace.WorkspaceDtos.ProjectRequest;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/workspace")
public class WorkspaceController {
    private final WorkspaceService service;
    private final String appMode;
    public WorkspaceController(WorkspaceService service) {
        this(service, "cloud");
    }

    @Autowired
    public WorkspaceController(WorkspaceService service, @Value("${app.mode:cloud}") String appMode) {
        this.service = service;
        this.appMode = appMode;
    }

    @GetMapping("/limits")
    public ResponseEntity<WorkspaceService.WorkspaceLimits> limits(@AuthenticationPrincipal SketchiziPrincipal user) {
        return noStore(ResponseEntity.ok(service.getLimits(subject(user), AuthenticatedUser.from(user))));
    }
    @GetMapping("/projects")
    public ResponseEntity<List<WorkspaceDtos.ProjectResponse>> projects(@AuthenticationPrincipal SketchiziPrincipal user) {
        return noStore(ResponseEntity.ok(service.listProjects(subject(user))));
    }
    @PostMapping("/projects")
    public ResponseEntity<WorkspaceDtos.ProjectResponse> createProject(@AuthenticationPrincipal SketchiziPrincipal user, @Valid @RequestBody ProjectRequest request) {
        return noStore(ResponseEntity.status(HttpStatus.CREATED).body(service.createProject(subject(user), request)));
    }
    @GetMapping("/projects/{projectId}")
    public ResponseEntity<WorkspaceDtos.ProjectResponse> getProject(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID projectId) {
        return noStore(ResponseEntity.ok(service.getProject(subject(user), projectId)));
    }
    @PatchMapping("/projects/{projectId}")
    public ResponseEntity<WorkspaceDtos.ProjectResponse> updateProject(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID projectId, @Valid @RequestBody ProjectRequest request) {
        return noStore(ResponseEntity.ok(service.renameProject(subject(user), projectId, request)));
    }
    @DeleteMapping("/projects/{projectId}")
    public ResponseEntity<Void> deleteProject(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID projectId) {
        service.deleteProject(subject(user), projectId);
        return noStore(ResponseEntity.noContent().build());
    }
    @GetMapping("/projects/{projectId}/diagrams")
    public ResponseEntity<List<WorkspaceDtos.DiagramResponse>> diagrams(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID projectId) {
        return noStore(ResponseEntity.ok(service.listDiagrams(subject(user), projectId)));
    }
    @PostMapping("/diagrams")
    public ResponseEntity<WorkspaceDtos.DiagramResponse> createDiagram(@AuthenticationPrincipal SketchiziPrincipal user, @Valid @RequestBody DiagramRequest request) {
        return noStore(ResponseEntity.status(HttpStatus.CREATED).body(service.createDiagram(subject(user), AuthenticatedUser.from(user), request)));
    }
    @GetMapping("/diagrams/{diagramId}")
    public ResponseEntity<WorkspaceDtos.DiagramResponse> getDiagram(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID diagramId) {
        return noStore(ResponseEntity.ok(service.getDiagram(subject(user), diagramId, true)));
    }
    @PutMapping("/diagrams/{diagramId}")
    public ResponseEntity<WorkspaceDtos.SaveResponse> saveDiagram(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID diagramId,
            @RequestHeader(value = "If-Match", required = false) String ifMatch, @RequestBody JsonNode document) {
        return noStore(ResponseEntity.ok(service.saveDiagram(subject(user), AuthenticatedUser.from(user), diagramId, parseRevision(ifMatch), document)));
    }
    @PatchMapping("/diagrams/{diagramId}")
    public ResponseEntity<WorkspaceDtos.DiagramResponse> updateDiagram(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID diagramId, @Valid @RequestBody DiagramMetadataRequest request) {
        return noStore(ResponseEntity.ok(service.updateMetadata(subject(user), diagramId, request)));
    }
    @PostMapping("/diagrams/{diagramId}/duplicate")
    public ResponseEntity<WorkspaceDtos.DiagramResponse> duplicateDiagram(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID diagramId) {
        return noStore(ResponseEntity.status(HttpStatus.CREATED).body(service.duplicateDiagram(subject(user), AuthenticatedUser.from(user), diagramId)));
    }
    @DeleteMapping("/diagrams/{diagramId}")
    public ResponseEntity<Void> deleteDiagram(@AuthenticationPrincipal SketchiziPrincipal user, @PathVariable UUID diagramId) {
        service.deleteDiagram(subject(user), diagramId);
        return noStore(ResponseEntity.noContent().build());
    }

    @ExceptionHandler(WorkspaceService.WorkspaceHttpException.class)
    public ResponseEntity<Map<String, Object>> handleWorkspace(WorkspaceService.WorkspaceHttpException exception) {
        Map<String, Object> body = new java.util.LinkedHashMap<>(exception.details());
        body.put("error", exception.getMessage());
        body.put("code", exception.code());
        return ResponseEntity.status(exception.status().value()).cacheControl(CacheControl.noStore().cachePrivate()).header("Pragma", "no-cache").body(body);
    }
    /**
     * The service raises ResponseStatusException for not-found and the controller for unauthenticated calls.
     * Kept local so workspace errors keep their workspace-specific code and no-store headers.
     */
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> handleStatus(ResponseStatusException exception) {
        int status = exception.getStatusCode().value();
        String code = switch (status) {
            case 401 -> "unauthorized";
            case 404 -> "not_found";
            default -> "workspace_request_failed";
        };
        String message = exception.getReason() == null || exception.getReason().isBlank()
            ? "The workspace request could not be completed." : exception.getReason();
        return error(status, code, message);
    }
    /**
     * An unreachable / misconfigured BYODB target should surface as a clear 502 with a code and hint, not a generic 500.
     * Exceptions from getConnection arrive wrapped (CannotCreateTransactionException etc.), so the cause chain is inspected.
     */
    @ExceptionHandler({ ByodbErrors.ByodbConnectionException.class, org.springframework.dao.DataAccessResourceFailureException.class,
            org.springframework.transaction.CannotCreateTransactionException.class })
    public ResponseEntity<Map<String, Object>> handleByodbConnectivity(RuntimeException exception) {
        if (!ByodbErrors.isConnectivityFailure(exception)) throw exception;
        ByodbErrors.Info info = ByodbErrors.classify(exception);
        return ResponseEntity.status(info.status().value()).cacheControl(CacheControl.noStore().cachePrivate())
            .header("Pragma", "no-cache").body(info.body());
    }
    @ExceptionHandler(WorkspaceService.WorkspaceConflictException.class)
    public ResponseEntity<Map<String, Object>> handleConflict(WorkspaceService.WorkspaceConflictException exception) {
        return error(409, exception.code(), exception.getMessage());
    }

    private long parseRevision(String header) {
        if (header == null || header.isBlank()) throw new WorkspaceService.WorkspaceHttpException(HttpStatus.BAD_REQUEST, "if_match_required", "If-Match must contain the current numeric diagram revision.");
        String value = header.trim().replace("\"", "");
        try {
            long revision = Long.parseLong(value);
            if (revision < 1) throw new NumberFormatException();
            return revision;
        } catch (NumberFormatException exception) {
            throw new WorkspaceService.WorkspaceHttpException(HttpStatus.BAD_REQUEST, "invalid_revision", "If-Match must contain a positive numeric diagram revision.");
        }
    }
    private String subject(SketchiziPrincipal user) {
        if (user != null && user.getSubject() != null && !user.getSubject().isBlank()) return user.getSubject();
        if ("local".equalsIgnoreCase(appMode) || ByodbRoutingDataSource.isCustomActive()) return "local-dev-user";
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in is required.");
    }
    private <T> ResponseEntity<T> noStore(ResponseEntity<T> response) {
        return ResponseEntity.status(response.getStatusCode()).headers(headers -> {
            headers.addAll(response.getHeaders());
            headers.setCacheControl(CacheControl.noStore().cachePrivate());
            headers.setPragma("no-cache");
        }).body(response.getBody());
    }
    private ResponseEntity<Map<String, Object>> error(int status, String code, String message) {
        return ResponseEntity.status(status).cacheControl(CacheControl.noStore().cachePrivate()).header("Pragma", "no-cache")
            .body(Map.of("error", message, "code", code));
    }
}
