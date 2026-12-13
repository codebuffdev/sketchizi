package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.sketchizi.workspace.WorkspaceFileModel.SplitResult;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Storyboards (tab type "frames") are stored as an ordinary excalidraw document. The backend has no tab-mode
 * enum, regex or CHECK constraint, so the mode marker in document.extensions, frame elements and frame-bound
 * elements must pass through the split/assemble pipeline and JSON storage untouched.
 */
class WorkspaceStoryboardDocumentTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final WorkspaceDocumentSplitter splitter = new WorkspaceDocumentSplitter(mapper);
    private final WorkspaceDocumentAssembler assembler = new WorkspaceDocumentAssembler(mapper);

    private ObjectNode storyboardDocument(String tabMode) {
        ObjectNode doc = mapper.createObjectNode();
        ArrayNode elements = doc.putArray("elements");
        for (int order = 1; order <= 2; order++) {
            ObjectNode frame = elements.addObject();
            frame.put("id", "frame-" + order);
            frame.put("type", "frame");
            frame.put("name", order == 1 ? "Frame 1" : "Intro ✓");
            frame.put("x", (order - 1) * 1360);
            frame.put("y", 0);
            frame.put("width", 960);
            frame.put("height", 560);
            frame.putObject("customData").put("frameOrder", order);
        }
        elements.addObject().put("id", "rect-1").put("type", "rectangle").put("frameId", "frame-1");
        doc.putObject("appState").put("viewBackgroundColor", "#ffffff");
        doc.putObject("files");
        doc.putObject("metadata");
        doc.putObject("extensions").putObject("sketchiziWorkspace").put("tabMode", tabMode);
        doc.put("format", "excalidraw");
        return doc;
    }

    @Test void framesTabModeSurvivesSplitAndAssemble() {
        for (String mode : List.of("frames", "storyboards")) {
            ObjectNode original = storyboardDocument(mode);
            SplitResult split = splitter.split(original, true);
            JsonNode rebuilt = assembler.assemble(split.document(), List.of());
            assertEquals(original, rebuilt, "document must be unchanged for tabMode=" + mode);
            assertEquals(mode, rebuilt.at("/extensions/sketchiziWorkspace/tabMode").asText());
        }
    }

    @Test void frameGeometryNamesOrderAndBindingsAreStoredVerbatim() throws Exception {
        ObjectNode original = storyboardDocument("frames");
        JsonNode stored = mapper.readTree(mapper.writeValueAsString(original));
        JsonNode intro = stored.at("/elements/1");
        assertEquals("frame", intro.get("type").asText());
        assertEquals("Intro ✓", intro.get("name").asText());
        assertEquals(1360, intro.get("x").asInt());
        assertEquals(960, intro.get("width").asInt());
        assertEquals(560, intro.get("height").asInt());
        assertEquals(2, intro.at("/customData/frameOrder").asInt());
        assertEquals("frame-1", stored.at("/elements/2/frameId").asText());
        assertTrue(stored.get("elements").size() == 3);
    }
}
