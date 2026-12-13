package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;

public final class WorkspaceDtos {
    private WorkspaceDtos() {}

    public record ProjectRequest(@NotBlank @Size(max = 120) String name, @Size(max = 1000) String description) {}
    public record ProjectResponse(UUID id, String name, String description, Instant createdAt, Instant updatedAt, long diagramCount) {}
    public record DiagramRequest(UUID projectId, @NotBlank @Size(max = 120) String name, @NotBlank String format, JsonNode document) {}
    public record DiagramResponse(UUID id, UUID projectId, String name, String format, JsonNode document,
        long revision, int serializedBytes, Instant createdAt, Instant updatedAt, Instant lastOpenedAt) {}
    /** Every field is optional so metadata-only PATCHes (e.g. lastOpenedAt) do not need to resend the name. */
    public record DiagramMetadataRequest(@Size(max = 120) String name, UUID projectId, Instant lastOpenedAt) {
        public DiagramMetadataRequest(String name, UUID projectId) { this(name, projectId, null); }
    }
    public record SaveResponse(UUID id, long revision, int serializedBytes, Instant updatedAt) {}
}
