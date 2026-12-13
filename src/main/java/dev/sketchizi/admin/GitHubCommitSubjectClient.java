package dev.sketchizi.admin;

import com.fasterxml.jackson.core.JsonFactory;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Reads one commit's message from the GitHub REST API. Hard 2s connect and request timeouts so the admin
 * diagnostics endpoint can never hang on it. The response is stream-parsed and abandoned as soon as
 * {@code commit.message} is read, because the full commit document can also carry large per-file diffs.
 * The token (when configured) is only ever sent to the fixed api.github.com host and is never logged.
 */
class GitHubCommitSubjectClient implements AdminDiagnosticsService.GitHubCommitLookup {
    private static final Logger log = LoggerFactory.getLogger(GitHubCommitSubjectClient.class);
    private static final Duration TIMEOUT = Duration.ofSeconds(2);
    private static final JsonFactory JSON = new JsonFactory();

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(TIMEOUT).followRedirects(HttpClient.Redirect.NEVER).build();

    @Override
    public String commitMessage(String repo, String sha, String token) {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("https://api.github.com/repos/" + repo + "/commits/" + sha))
            .timeout(TIMEOUT)
            .header("Accept", "application/vnd.github+json")
            .header("X-GitHub-Api-Version", "2022-11-28")
            .header("User-Agent", "sketchizi-backend-diagnostics")
            .GET();
        if (token != null && !token.isBlank()) request.header("Authorization", "Bearer " + token.trim());
        try {
            HttpResponse<InputStream> response = http.send(request.build(), HttpResponse.BodyHandlers.ofInputStream());
            try (InputStream body = response.body()) {
                if (response.statusCode() != 200) {
                    log.warn("GitHub commit lookup failed; status={}", response.statusCode());
                    return null;
                }
                return readCommitMessage(body);
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return null;
        } catch (Exception unavailable) {
            log.warn("GitHub commit lookup failed; causeType={}", unavailable.getClass().getSimpleName());
            return null;
        }
    }

    /** Returns the string at $.commit.message, or null. Stops reading once found. */
    static String readCommitMessage(InputStream json) throws java.io.IOException {
        try (JsonParser parser = JSON.createParser(json)) {
            if (parser.nextToken() != JsonToken.START_OBJECT) return null;
            while (parser.nextToken() == JsonToken.FIELD_NAME) {
                String field = parser.currentName();
                JsonToken value = parser.nextToken();
                if (!"commit".equals(field) || value != JsonToken.START_OBJECT) { parser.skipChildren(); continue; }
                while (parser.nextToken() == JsonToken.FIELD_NAME) {
                    String inner = parser.currentName();
                    JsonToken innerValue = parser.nextToken();
                    if ("message".equals(inner) && innerValue == JsonToken.VALUE_STRING) return parser.getText();
                    parser.skipChildren();
                }
                return null;
            }
            return null;
        }
    }
}
