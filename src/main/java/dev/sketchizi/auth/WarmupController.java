package dev.sketchizi.auth;

import java.util.Map;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * A side-effect-free endpoint used to wake a sleeping Render instance.
 * It intentionally does not access the database, create a session, or invoke AI.
 */
@RestController
public class WarmupController {
    @GetMapping("/api/warmup")
    public ResponseEntity<Map<String, Boolean>> warmup() {
        return ResponseEntity.ok()
            .cacheControl(CacheControl.noStore())
            .body(Map.of("ready", true));
    }
}
