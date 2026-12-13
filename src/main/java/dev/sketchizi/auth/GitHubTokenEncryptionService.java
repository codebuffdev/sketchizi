package dev.sketchizi.auth;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Encrypts GitHub OAuth tokens before they are persisted.
 *
 * Configure app.github.token-encryption-key with Base64-encoded, cryptographically
 * random 32-byte key material. The encrypted value contains the 12-byte nonce
 * followed by the AES-GCM ciphertext and authentication tag, Base64-encoded.
 */
public final class GitHubTokenEncryptionService {
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int KEY_BYTES = 32;
    private static final int NONCE_BYTES = 12;
    private static final int TAG_BITS = 128;

    private final SecretKeySpec key;
    private final SecureRandom secureRandom = new SecureRandom();

    public GitHubTokenEncryptionService(String configuredKey) {
        if (configuredKey == null || configuredKey.isBlank()) {
            this.key = null;
            return;
        }

        final byte[] decoded;
        try {
            decoded = Base64.getDecoder().decode(configuredKey.trim());
        } catch (IllegalArgumentException exception) {
            throw new IllegalStateException(
                    "GitHub token encryption key must be Base64-encoded 32-byte key material.", exception);
        }

        if (decoded.length != KEY_BYTES) {
            Arrays.fill(decoded, (byte) 0);
            throw new IllegalStateException(
                    "GitHub token encryption key must decode to exactly 32 bytes.");
        }
        this.key = new SecretKeySpec(decoded, "AES");
        Arrays.fill(decoded, (byte) 0);
    }

    public boolean isConfigured() {
        return key != null;
    }

    public String encrypt(String plaintext) {
        requireConfigured();
        if (plaintext == null) {
            throw new IllegalArgumentException("GitHub token must not be null.");
        }

        try {
            byte[] nonce = new byte[NONCE_BYTES];
            secureRandom.nextBytes(nonce);
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, nonce));
            byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            byte[] combined = new byte[nonce.length + ciphertext.length];
            System.arraycopy(nonce, 0, combined, 0, nonce.length);
            System.arraycopy(ciphertext, 0, combined, nonce.length, ciphertext.length);
            return Base64.getEncoder().encodeToString(combined);
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Could not encrypt GitHub token.", exception);
        }
    }

    public String decrypt(String encryptedValue) {
        requireConfigured();
        if (encryptedValue == null) {
            throw new IllegalArgumentException("Encrypted GitHub token must not be null.");
        }

        try {
            byte[] combined = Base64.getDecoder().decode(encryptedValue);
            if (combined.length < NONCE_BYTES + (TAG_BITS / 8)) {
                throw new IllegalStateException("Encrypted GitHub token has an invalid format.");
            }

            byte[] nonce = Arrays.copyOfRange(combined, 0, NONCE_BYTES);
            byte[] ciphertext = Arrays.copyOfRange(combined, NONCE_BYTES, combined.length);
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, nonce));
            return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException exception) {
            throw new IllegalStateException("Could not decrypt GitHub token.", exception);
        }
    }

    private void requireConfigured() {
        if (!isConfigured()) {
            throw new IllegalStateException(
                    "GitHub token encryption is not configured. Set GITHUB_TOKEN_ENCRYPTION_KEY.");
        }
    }
}
