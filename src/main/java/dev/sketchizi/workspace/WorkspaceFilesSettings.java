package dev.sketchizi.workspace;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Feature flags for the Stage 1 image split. Defaults keep the previous inline-image behaviour. */
@Component
public class WorkspaceFilesSettings {
    private final boolean splitWrites;
    private final boolean decodedStorage;

    public WorkspaceFilesSettings(
            @Value("${app.workspace.files.split-writes:false}") boolean splitWrites,
            @Value("${app.workspace.files.decoded-storage:false}") boolean decodedStorage) {
        this.splitWrites = splitWrites;
        this.decodedStorage = decodedStorage;
    }

    /** When true, new saves strip images from the document and store them in workspace_diagram_files. */
    public boolean splitWrites() { return splitWrites; }

    /** When true, strictly formed base64 data URLs are stored as decoded bytes (about 25% smaller). */
    public boolean decodedStorage() { return decodedStorage; }
}
