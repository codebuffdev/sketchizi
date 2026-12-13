package dev.sketchizi.workspace;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Chapter activity history: a bounded list of edit sessions
 * {id, dateKey, startedAt, endedAt, durationMinutes, summary, elementDelta}.
 * Incoming entries are merged by session id, so concurrent tabs/devices never erase older history.
 * The creation entry (id "created") is pinned and never trimmed.
 */
public final class WorkspaceActivityHistory {
    public static final int MAX_ENTRIES = 50;
    public static final String CREATED_ID = "created";
    public static final String FIELD = "activityHistory";
    private static final Pattern DATE_KEY = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
    private static final int MAX_MINUTES = 24 * 60;

    private WorkspaceActivityHistory() {}

    public static ArrayNode seed(ObjectMapper mapper, String title, Instant createdAt) {
        ArrayNode array = mapper.createArrayNode();
        ObjectNode entry = mapper.createObjectNode();
        entry.put("id", CREATED_ID);
        entry.put("dateKey", createdAt.toString().substring(0, 10));
        entry.put("startedAt", createdAt.toString());
        entry.put("endedAt", createdAt.toString());
        entry.put("durationMinutes", 0);
        entry.put("summary", "Created chapter \"" + title + "\"");
        entry.put("elementDelta", 0);
        array.add(entry);
        return array;
    }

    /** Returns a validated copy of an untrusted node; invalid entries are dropped. */
    public static List<ObjectNode> sanitize(ObjectMapper mapper, JsonNode raw) {
        List<ObjectNode> out = new ArrayList<>();
        if (raw == null || !raw.isArray()) return out;
        for (JsonNode node : raw) {
            if (out.size() >= MAX_ENTRIES * 2) break;
            if (node == null || !node.isObject()) continue;
            String id = text(node, "id");
            Instant started = instant(node, "startedAt");
            Instant ended = instant(node, "endedAt");
            if (id == null || id.isBlank() || id.length() > 120 || started == null || ended == null) continue;
            if (ended.isBefore(started)) ended = started;
            ObjectNode entry = mapper.createObjectNode();
            entry.put("id", id);
            String dateKey = text(node, "dateKey");
            entry.put("dateKey", dateKey != null && DATE_KEY.matcher(dateKey).matches() ? dateKey : started.toString().substring(0, 10));
            entry.put("startedAt", started.toString());
            entry.put("endedAt", ended.toString());
            entry.put("durationMinutes", clamp(node.path("durationMinutes").asInt(0), 0, MAX_MINUTES));
            String summary = text(node, "summary");
            entry.put("summary", summary == null ? "" : summary.substring(0, Math.min(200, summary.length())));
            entry.put("elementDelta", clamp(node.path("elementDelta").asInt(0), -100000, 100000));
            out.add(entry);
        }
        return out;
    }

    /** Merge by session id (latest endedAt wins the scalar fields; the earliest start is kept), then bound. */
    public static ArrayNode merge(ObjectMapper mapper, JsonNode existing, JsonNode incoming) {
        Map<String, ObjectNode> byId = new LinkedHashMap<>();
        for (ObjectNode entry : sanitize(mapper, existing)) byId.put(entry.get("id").asText(), entry);
        for (ObjectNode entry : sanitize(mapper, incoming)) {
            String id = entry.get("id").asText();
            ObjectNode current = byId.get(id);
            if (current == null) { byId.put(id, entry); continue; }
            if (id.equals(CREATED_ID)) continue; // immutable
            Instant currentEnd = Instant.parse(current.get("endedAt").asText());
            Instant incomingEnd = Instant.parse(entry.get("endedAt").asText());
            ObjectNode winner = incomingEnd.isBefore(currentEnd) ? current : entry;
            Instant start = min(Instant.parse(current.get("startedAt").asText()), Instant.parse(entry.get("startedAt").asText()));
            ObjectNode merged = winner.deepCopy();
            merged.put("startedAt", start.toString());
            merged.put("dateKey", winner.get("dateKey").asText());
            byId.put(id, merged);
        }
        List<ObjectNode> pinned = new ArrayList<>();
        List<ObjectNode> rest = new ArrayList<>();
        for (ObjectNode entry : byId.values()) (entry.get("id").asText().equals(CREATED_ID) ? pinned : rest).add(entry);
        rest.sort(Comparator.comparing((ObjectNode e) -> e.get("startedAt").asText()).reversed());
        List<ObjectNode> kept = new ArrayList<>(rest.subList(0, Math.min(MAX_ENTRIES, rest.size())));
        kept.sort(Comparator.comparing((ObjectNode e) -> e.get("startedAt").asText()));
        ArrayNode result = mapper.createArrayNode();
        pinned.forEach(result::add);
        kept.forEach(result::add);
        return result;
    }

    private static Instant min(Instant a, Instant b) { return a.isBefore(b) ? a : b; }
    private static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }
    private static String text(JsonNode node, String field) {
        JsonNode v = node.get(field);
        return v != null && v.isTextual() ? v.asText() : null;
    }
    private static Instant instant(JsonNode node, String field) {
        String v = text(node, field);
        if (v == null) return null;
        try { return Instant.parse(v); } catch (Exception e) { return null; }
    }
}
