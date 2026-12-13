package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.Base64;
import java.util.List;

/** Value types shared by the splitter, assembler and store. */
public final class WorkspaceFileModel {
    public static final String ENCODING_BASE64 = "base64";
    public static final String ENCODING_TEXT = "text";

    private WorkspaceFileModel() {}

    /** One image ready to be written. */
    public record StoredFile(String fileId, String contentSha256, String encoding, String mimeType,
            String metaJson, byte[] dataBytes, String dataText, int storedBytes) {}

    /** One image as read back from the database. */
    public record FileRow(String fileId, String metaJson, String encoding, String mimeType,
            byte[] dataBytes, String dataText) {}

    /**
     * Result of splitting a document. {@code applied} is false when the document has no object-valued
     * "files" member, in which case the document is returned unchanged and no rows are produced.
     */
    public record SplitResult(ObjectNode document, List<StoredFile> files, boolean applied) {}

    public static String dataUrl(String mimeType, byte[] bytes) {
        return "data:" + mimeType + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    public static String dataUrl(FileRow row) {
        if (ENCODING_BASE64.equals(row.encoding()) && row.dataBytes() != null && row.mimeType() != null) {
            return dataUrl(row.mimeType(), row.dataBytes());
        }
        if (ENCODING_TEXT.equals(row.encoding()) && row.dataText() != null) {
            return row.dataText();
        }
        throw new IllegalStateException("Stored workspace file has an inconsistent payload: " + row.fileId());
    }
}
