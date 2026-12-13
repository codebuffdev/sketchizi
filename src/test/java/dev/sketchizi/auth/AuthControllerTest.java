package dev.sketchizi.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import org.junit.jupiter.api.Test;

class AuthControllerTest {
    @Test void allowsRootAndInternalApplicationDestinations() {
        assertEquals("/", AuthController.safeReturnTo(null));
        assertEquals("/", AuthController.safeReturnTo("/"));
        assertEquals("/collab/room?view=1", AuthController.safeReturnTo("/collab/room?view=1"));
        assertEquals("/ai-ask", AuthController.safeReturnTo("/ai-ask"));
    }

    @Test void rejectsExternalAndMalformedDestinations() {
        assertEquals("/", AuthController.safeReturnTo("https://evil.example"));
        assertEquals("/", AuthController.safeReturnTo("//evil.example/path"));
        assertEquals("/", AuthController.safeReturnTo("\\\\evil.example"));
        assertEquals("/", AuthController.safeReturnTo("/\\\\evil.example"));
        assertEquals("/", AuthController.safeReturnTo("/safe\r\nLocation: https://evil.example"));
    }

    @Test void mapsRetiredWorkspacePageToDashboard() {
        assertEquals("/?dashboard=1", AuthController.safeReturnTo("/workspace"));
        assertEquals("/?dashboard=1", AuthController.safeReturnTo("/workspace/"));
        assertEquals("/?dashboard=1", AuthController.safeReturnTo("/workspace/anything?x=1#h"));
        assertEquals("/?dashboard=1", AuthController.safeReturnTo("/?dashboard=1"));
        // Look-alike paths and the REST API are not the retired page.
        assertEquals("/workspaces", AuthController.safeReturnTo("/workspaces"));
        assertEquals("/api/workspace/projects", AuthController.safeReturnTo("/api/workspace/projects"));
    }
}
