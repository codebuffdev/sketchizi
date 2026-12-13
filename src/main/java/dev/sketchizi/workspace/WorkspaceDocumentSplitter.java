package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.TextNode;
import dev.sketchizi.workspace.WorkspaceFileModel.SplitResult;
import dev.sketchizi.workspace.WorkspaceFileModel.StoredFile;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.stereotype.Component;

/**
 * Pure logic: removes image records from document.files so they can be stored separately.
 * Never mutates its input. Records that cannot be split safely (no textual dataURL, oversized id)
 * are left inline, so reassembly always reproduces the original structure.
 */
@Component
public class WorkspaceDocumentSplitter {
    static final int MAX_FILE_ID_LENGTH = 128;
    static final int MAX_MIME_LENGTH = 100;
    private static final String BASE64_MARKER = ";base64,";

    public WorkspaceDocumentSplitter(ObjectMapper mapper) {
        // mapper kept for symmetry with the assembler and future use; canonicalisation is self-contained.
    }

    public SplitResult split(JsonNode document, boolean decodeBase64) {
        ObjectNode copy = ((ObjectNode) document).deepCopy();
        JsonNode files = copy.get("files");
        if (files == null || !files.isObject()) return new SplitResult(copy, List.of(), false);

        ObjectNode filesNode = (ObjectNode) files;
        List<StoredFile> stored = new ArrayList<>();
        List<String> moved = new ArrayList<>();
        Iterator<Map.Entry<String, JsonNode>> fields = filesNode.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> entry = fields.next();
            StoredFile file = toStoredFile(entry.getKey(), entry.getValue(), decodeBase64);
            if (file != null) {
                stored.add(file);
                moved.add(entry.getKey());
            }
        }
        filesNode.remove(moved);
        return new SplitResult(copy, stored, true);
    }

    private StoredFile toStoredFile(String fileId, JsonNode value, boolean decodeBase64) {
        if (fileId == null || fileId.isBlank() || fileId.length() > MAX_FILE_ID_LENGTH) return null;
        if (value == null || !value.isObject()) return null;
        JsonNode dataUrlNode = value.get("dataURL");
        if (dataUrlNode == null || !dataUrlNode.isTextual()) return null;
        String dataUrl = dataUrlNode.textValue();

        ObjectNode meta = ((ObjectNode) value).deepCopy();
        meta.remove("dataURL");
        String metaJson = canonical(meta);
        String sha256 = sha256Hex((metaJson + "\n" + dataUrl).getBytes(StandardCharsets.UTF_8));

        if (decodeBase64) {
            Decoded decoded = tryDecode(dataUrl);
            if (decoded != null) {
                return new StoredFile(fileId, sha256, WorkspaceFileModel.ENCODING_BASE64, decoded.mimeType(),
                    metaJson, decoded.bytes(), null, decoded.bytes().length);
            }
        }
        int storedBytes = Math.max(1, dataUrl.getBytes(StandardCharsets.UTF_8).length);
        return new StoredFile(fileId, sha256, WorkspaceFileModel.ENCODING_TEXT, null, metaJson, null, dataUrl, storedBytes);
    }

    private record Decoded(String mimeType, byte[] bytes) {}

    /** Returns decoded bytes only when re-encoding reproduces the original string exactly. */
    private Decoded tryDecode(String dataUrl) {
        if (!dataUrl.startsWith("data:")) return null;
        int marker = dataUrl.indexOf(BASE64_MARKER);
        if (marker < 6) return null;
        String mime = dataUrl.substring(5, marker);
        if (mime.isEmpty() || mime.length() > MAX_MIME_LENGTH) return null;
        String payload = dataUrl.substring(marker + BASE64_MARKER.length());
        byte[] bytes;
        try {
            bytes = Base64.getDecoder().decode(payload);
        } catch (IllegalArgumentException e) {
            return null;
        }
        if (bytes.length == 0) return null;
        if (!WorkspaceFileModel.dataUrl(mime, bytes).equals(dataUrl)) return null;
        return new Decoded(mime, bytes);
    }

    /** Deterministic JSON with recursively sorted object keys, used for hashing and storage of metadata. */
    static String canonical(JsonNode node) {
        StringBuilder out = new StringBuilder();
        appendCanonical(node, out);
        return out.toString();
    }

    private static void appendCanonical(JsonNode node, StringBuilder out) {
        if (node.isObject()) {
            TreeMap<String, JsonNode> sorted = new TreeMap<>();
            Iterator<Map.Entry<String, JsonNode>> fields = node.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                sorted.put(entry.getKey(), entry.getValue());
            }
            out.append('{');
            boolean first = true;
            for (Map.Entry<String, JsonNode> entry : sorted.entrySet()) {
                if (!first) out.append(',');
                first = false;
                out.append(TextNode.valueOf(entry.getKey()).toString()).append(':');
                appendCanonical(entry.getValue(), out);
            }
            out.append('}');
        } else if (node.isArray()) {
            out.append('[');
            for (int i = 0; i < node.size(); i++) {
                if (i > 0) out.append(',');
                appendCanonical(node.get(i), out);
            }
            out.append(']');
        } else {
            out.append(node.toString());
        }
    }

    private static String sha256Hex(byte[] input) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(input));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }
}
