package dev.sketchizi.collaboration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Port of the stable 1.10.78 Node synchronization core. Incoming batches are
 * fully validated before room state is mutated, so an invalid file cannot
 * leave part of a scene applied.
 */
@Component
public final class CollaborationSceneMerger {
    public static final int MAX_ELEMENTS = 10_000;
    public static final int MAX_FILES = 500;
    public static final int MAX_FILE_DATA_URL = 7 * 1024 * 1024 + 64 * 1024;

    public MergeResult merge(
            String roomId,
            Map<String, JsonNode> roomElements,
            Map<String, JsonNode> roomFiles,
            Map<String, Map<String, String>> roomAuthorship,
            JsonNode incomingElements,
            JsonNode incomingFiles,
            String authorId) {
        if (!(incomingElements instanceof ArrayNode elements) || elements.size() > MAX_ELEMENTS) {
            throw new MergeException("SCENE_UPDATE_REJECTED", null, "Invalid collaboration scene.");
        }

        // Phase 1: validate every element and file before mutating state.
        for (JsonNode element : elements) {
            if (!validElement(element)) throw new MergeException("SCENE_UPDATE_REJECTED", null, "Invalid collaboration element.");
        }
        List<FileEntry> files = parseAndValidateFiles(incomingFiles);

        // Phase 2: apply the validated elements using the same stable conflict rule.
        List<JsonNode> acceptedElements = new ArrayList<>();
        for (JsonNode element : elements) {
            String id = element.get("id").textValue();
            JsonNode current = roomElements.get(id);
            JsonNode chosen = chooseElement(current, element);
            if (chosen == current) continue;
            JsonNode stableChosen = chosen.deepCopy();
            roomElements.put(id, stableChosen);
            if (authorId != null && !authorId.isBlank()) {
                Map<String, String> existing = roomAuthorship.get(id);
                if (existing == null && !stableChosen.path("isDeleted").asBoolean(false)) {
                    Map<String, String> authorship = new LinkedHashMap<>();
                    authorship.put("createdBy", authorId);
                    authorship.put("lastModifiedBy", authorId);
                    roomAuthorship.put(id, authorship);
                } else if (existing != null) {
                    Map<String, String> authorship = new LinkedHashMap<>(existing);
                    authorship.put("lastModifiedBy", authorId);
                    roomAuthorship.put(id, authorship);
                }
            }
            acceptedElements.add(stableChosen);
        }

        List<JsonNode> acceptedFiles = new ArrayList<>();
        for (FileEntry entry : files) {
            JsonNode current = roomFiles.get(entry.id());
            // Clients can include the same image records in repeated scene updates.
            // Validate the full incoming batch above, but don't deep-copy or rebroadcast
            // an unchanged data URL: image payloads are often much larger than elements.
            if (current != null && current.equals(entry.file())) continue;
            JsonNode stableFile = entry.file().deepCopy();
            roomFiles.put(entry.id(), stableFile);
            acceptedFiles.add(stableFile);
        }

        Map<String, Map<String, String>> acceptedAuthorship = new LinkedHashMap<>();
        for (JsonNode element : acceptedElements) {
            String id = element.path("id").asText();
            Map<String, String> value = roomAuthorship.get(id);
            if (value != null) acceptedAuthorship.put(id, new LinkedHashMap<>(value));
        }
        return new MergeResult(acceptedElements, acceptedFiles, acceptedAuthorship);
    }

    public static boolean validElement(JsonNode element) {
        return element != null && element.isObject()
                && element.has("id") && element.get("id").isTextual()
                && element.get("id").textValue().length() <= 128
                && integerNumber(element.get("version"))
                && integerNumber(element.get("versionNonce"));
    }

    private static boolean integerNumber(JsonNode value) {
        if (value == null || !value.isNumber()) return false;
        double asDouble = value.doubleValue();
        if (!Double.isFinite(asDouble) || Math.rint(asDouble) != asDouble) return false;
        try {
            return value.decimalValue().stripTrailingZeros().scale() <= 0;
        } catch (ArithmeticException exception) {
            return false;
        }
    }

    private static JsonNode chooseElement(JsonNode current, JsonNode incoming) {
        if (current == null) return incoming;
        int versionOrder = incoming.get("version").decimalValue().compareTo(current.get("version").decimalValue());
        if (versionOrder > 0) return incoming;
        if (versionOrder < 0) return current;
        int nonceOrder = incoming.get("versionNonce").decimalValue().compareTo(current.get("versionNonce").decimalValue());
        if (nonceOrder == 0) return current;
        return nonceOrder > 0 ? incoming : current;
    }

    private static List<FileEntry> parseAndValidateFiles(JsonNode incomingFiles) {
        List<FileEntry> entries = new ArrayList<>();
        if (incomingFiles instanceof ObjectNode object) {
            object.fields().forEachRemaining(field -> {
                String key = field.getKey();
                JsonNode file = field.getValue();
                boolean validKey = !key.trim().isEmpty() && key.length() <= 128;
                boolean validId = file != null && file.path("id").isTextual()
                        && !file.path("id").textValue().trim().isEmpty()
                        && file.path("id").textValue().length() <= 128;
                if (file instanceof ObjectNode fileObject && !validId && validKey) {
                    ObjectNode normalized = fileObject.deepCopy();
                    normalized.put("id", key);
                    file = normalized;
                }
                entries.add(new FileEntry(key, file));
            });
        } else if (incomingFiles instanceof ArrayNode array) {
            for (JsonNode file : array) {
                String id = file != null && file.path("id").isTextual() ? file.path("id").textValue() : null;
                entries.add(new FileEntry(id, file));
            }
        }

        if (entries.size() > MAX_FILES) throw new MergeException("SCENE_UPDATE_REJECTED", null, "Too many collaboration files.");
        for (int index = 0; index < entries.size(); index++) {
            FileEntry entry = entries.get(index);
            String reason = validationIssue(entry.id(), entry.file());
            if (reason != null) {
                String code = "file-data-url-too-large".equals(reason) ? "COLLAB_FILE_DATA_TOO_LARGE" : "COLLAB_FILE_INVALID";
                String message = switch (reason) {
                    case "file-record-invalid" -> "the file record is missing or malformed";
                    case "file-id-invalid" -> "the file ID is missing or invalid";
                    case "file-mime-type-invalid" -> "the file MIME type is missing or invalid";
                    case "file-data-url-invalid" -> "the file data is missing or invalid";
                    case "file-data-url-too-large" -> "the image data exceeds the supported collaboration file-size limit; reduce the image size and try again";
                    case "file-id-key-mismatch" -> "the file ID does not match its record key; remove and re-add the affected image, then try again";
                    default -> "the file record is malformed";
                };
                throw new MergeException(code, reason, "Invalid collaboration file: " + message + ".");
            }
        }
        return entries;
    }

    private static String validationIssue(String id, JsonNode file) {
        if (file == null || !file.isObject()) return "file-record-invalid";
        JsonNode fileId = file.get("id");
        if (fileId == null || !fileId.isTextual() || fileId.textValue().isEmpty() || fileId.textValue().length() > 128) return "file-id-invalid";
        JsonNode mimeType = file.get("mimeType");
        if (mimeType == null || !mimeType.isTextual() || mimeType.textValue().trim().isEmpty()) return "file-mime-type-invalid";
        JsonNode dataUrl = file.get("dataURL");
        if (dataUrl == null || !dataUrl.isTextual() || dataUrl.textValue().isEmpty()) return "file-data-url-invalid";
        if (dataUrl.textValue().length() > MAX_FILE_DATA_URL) return "file-data-url-too-large";
        if (id == null || !fileId.textValue().equals(id)) return "file-id-key-mismatch";
        return null;
    }

    private record FileEntry(String id, JsonNode file) {}
    public record MergeResult(List<JsonNode> elements, List<JsonNode> files, Map<String, Map<String, String>> authorship) {}
    public static final class MergeException extends RuntimeException {
        private final String code;
        private final String reason;
        public MergeException(String code, String reason, String message) {
            super(message);
            this.code = code;
            this.reason = reason;
        }
        public String code() { return code; }
        public String reason() { return reason; }
    }
}
