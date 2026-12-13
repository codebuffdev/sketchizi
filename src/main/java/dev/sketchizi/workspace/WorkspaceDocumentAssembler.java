package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.sketchizi.workspace.WorkspaceFileModel.FileRow;
import java.util.List;
import org.springframework.stereotype.Component;

/** Pure logic: puts stored image records back into document.files. Never mutates its input. */
@Component
public class WorkspaceDocumentAssembler {
    private final ObjectMapper mapper;

    public WorkspaceDocumentAssembler(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    public JsonNode assemble(JsonNode stripped, List<FileRow> rows) {
        if (rows.isEmpty() || stripped == null || !stripped.isObject()) return stripped;
        ObjectNode copy = ((ObjectNode) stripped).deepCopy();
        JsonNode existing = copy.get("files");
        ObjectNode files = existing != null && existing.isObject() ? (ObjectNode) existing : copy.putObject("files");
        for (FileRow row : rows) {
            JsonNode parsed;
            try {
                parsed = mapper.readTree(row.metaJson());
            } catch (Exception e) {
                throw new IllegalStateException("Stored workspace file metadata is invalid: " + row.fileId(), e);
            }
            if (parsed == null || !parsed.isObject()) {
                throw new IllegalStateException("Stored workspace file metadata is not an object: " + row.fileId());
            }
            ObjectNode record = (ObjectNode) parsed;
            record.put("dataURL", WorkspaceFileModel.dataUrl(row));
            files.set(row.fileId(), record);
        }
        return copy;
    }
}
