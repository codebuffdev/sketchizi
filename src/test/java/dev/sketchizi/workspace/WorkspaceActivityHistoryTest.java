package dev.sketchizi.workspace;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class WorkspaceActivityHistoryTest {
    private final ObjectMapper mapper = new ObjectMapper();

    private JsonNode session(String id, String start, String end, int delta) throws Exception {
        return mapper.readTree("{\"id\":\"" + id + "\",\"dateKey\":\"" + start.substring(0, 10) + "\",\"startedAt\":\"" + start
            + "\",\"endedAt\":\"" + end + "\",\"durationMinutes\":5,\"summary\":\"s\",\"elementDelta\":" + delta + "}");
    }

    @Test
    void mergesBySessionIdAndKeepsOlderHistory() throws Exception {
        ArrayNode existing = WorkspaceActivityHistory.seed(mapper, "01-LLD", Instant.parse("2026-10-14T08:00:00Z"));
        existing.add(session("a", "2026-11-12T10:00:00Z", "2026-11-12T10:20:00Z", 4));
        ArrayNode incoming = mapper.createArrayNode();
        incoming.add(session("a", "2026-11-12T10:00:00Z", "2026-11-12T10:41:00Z", 6));
        incoming.add(session("b", "2026-11-29T09:00:00Z", "2026-11-29T09:10:00Z", -2));
        ArrayNode merged = WorkspaceActivityHistory.merge(mapper, existing, incoming);
        assertEquals(3, merged.size());
        assertEquals("created", merged.get(0).get("id").asText());
        assertEquals(6, merged.get(1).get("elementDelta").asInt());
        assertEquals("2026-11-12T10:41:00Z", merged.get(1).get("endedAt").asText());
    }

    @Test
    void staleIncomingNeverRegressesAndCreationIsImmutable() throws Exception {
        ArrayNode existing = WorkspaceActivityHistory.seed(mapper, "T", Instant.parse("2026-10-14T08:00:00Z"));
        existing.add(session("a", "2026-11-12T10:00:00Z", "2026-11-12T10:41:00Z", 6));
        ArrayNode incoming = mapper.createArrayNode();
        incoming.add(session("a", "2026-11-12T10:00:00Z", "2026-11-12T10:20:00Z", 4));
        incoming.add(session("created", "2026-11-29T00:00:00Z", "2026-11-29T00:00:00Z", 9));
        ArrayNode merged = WorkspaceActivityHistory.merge(mapper, existing, incoming);
        assertEquals(6, merged.get(1).get("elementDelta").asInt());
        assertEquals(0, merged.get(0).get("elementDelta").asInt());
    }

    @Test
    void boundsToFiftyAndPinsCreationEntry() throws Exception {
        ArrayNode existing = WorkspaceActivityHistory.seed(mapper, "T", Instant.parse("2026-01-01T00:00:00Z"));
        ArrayNode incoming = mapper.createArrayNode();
        for (int i = 0; i < 80; i++) {
            String day = String.format("2026-03-%02dT10:00:00Z", (i % 28) + 1);
            incoming.add(session("s" + i, day, day, 1));
        }
        ArrayNode merged = WorkspaceActivityHistory.merge(mapper, existing, incoming);
        assertEquals(51, merged.size());
        assertEquals("created", merged.get(0).get("id").asText());
    }

    @Test
    void dropsInvalidEntries() throws Exception {
        ArrayNode incoming = mapper.createArrayNode();
        incoming.add(mapper.readTree("{\"id\":\"x\",\"startedAt\":\"nope\",\"endedAt\":\"nope\"}"));
        incoming.add(mapper.readTree("{\"startedAt\":\"2026-11-29T09:00:00Z\",\"endedAt\":\"2026-11-29T09:10:00Z\"}"));
        assertTrue(WorkspaceActivityHistory.merge(mapper, null, incoming).isEmpty());
    }
}
