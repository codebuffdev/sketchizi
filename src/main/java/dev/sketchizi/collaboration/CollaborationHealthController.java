package dev.sketchizi.collaboration;

import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Keeps the health URL used by the existing collaboration deployment checks. */
@RestController
public class CollaborationHealthController {
    private final CollaborationWebSocketHandler handler;

    public CollaborationHealthController(CollaborationWebSocketHandler handler) {
        this.handler = handler;
    }

    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(Map.of("ok", true, "service", "sketchizi-collaboration", "rooms", handler.activeRoomCount()));
    }
}
