package dev.sketchizi.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Base64;
import org.junit.jupiter.api.Test;

class GitHubTokenEncryptionServiceTest {
    private static final String KEY = Base64.getEncoder().encodeToString(new byte[32]);

    @Test void encryptsAndDecryptsTokensWithoutStoringPlaintext() {
        GitHubTokenEncryptionService service = new GitHubTokenEncryptionService(KEY);
        String token = "gho_example-secret-token";
        String encrypted = service.encrypt(token);
        assertTrue(service.isConfigured());
        assertFalse(encrypted.contains(token));
        assertEquals(token, service.decrypt(encrypted));
        assertFalse(encrypted.equals(service.encrypt(token)), "AES-GCM should use a fresh nonce per encryption");
    }

    @Test void rejectsKeysThatAreNotExactlyThirtyTwoBytes() {
        String shortKey = Base64.getEncoder().encodeToString(new byte[16]);
        assertThrows(IllegalStateException.class, () -> new GitHubTokenEncryptionService(shortKey));
    }

    @Test void remainsDisabledWhenKeyIsMissing() {
        GitHubTokenEncryptionService service = new GitHubTokenEncryptionService("");
        assertFalse(service.isConfigured());
        assertThrows(IllegalStateException.class, () -> service.encrypt("token"));
    }
}
