package dev.sketchizi.ai.config;

import com.google.genai.Client;
import com.google.genai.types.HttpOptions;
import com.google.genai.types.HttpRetryOptions;
import org.springframework.ai.google.genai.GoogleGenAiChatModel;
import org.springframework.ai.google.genai.GoogleGenAiChatOptions;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.retry.support.RetryTemplate;

/**
 * Configures the Google GenAI model used by the existing BYOK path with a bounded
 * HTTP timeout and no SDK-level retries. Spring AI retry behavior remains separately
 * controlled by the application's RetryTemplate configuration.
 */
@Configuration(proxyBeanMethods = false)
public class GeminiChatModelConfiguration {

    @Bean
    @Primary
    @ConditionalOnMissingBean(Client.class)
    public Client sketchiziGenAiClient(
            @Value("${spring.ai.google.genai.api-key:}") String apiKey) {
        HttpOptions httpOptions = HttpOptions.builder()
                .timeout(30_000)
                .retryOptions(HttpRetryOptions.builder().attempts(1).build())
                .build();

        return Client.builder()
                .apiKey(apiKey)
                .httpOptions(httpOptions)
                .build();
    }

    @Bean
    @ConditionalOnMissingBean(GoogleGenAiChatModel.class)
    public GoogleGenAiChatModel sketchiziGoogleGenAiChatModel(
            Client genAiClient,
            RetryTemplate retryTemplate,
            @Value("${GEMINI_MODEL:gemini-3.5-flash-lite}") String model,
            @Value("${GEMINI_MAX_OUTPUT_TOKENS:2048}") int maxOutputTokens) {
        GoogleGenAiChatOptions options = GoogleGenAiChatOptions.builder()
                .model(model)
                .maxOutputTokens(Math.max(1, maxOutputTokens))
                .build();

        return GoogleGenAiChatModel.builder()
                .genAiClient(genAiClient)
                .defaultOptions(options)
                .retryTemplate(retryTemplate)
                .build();
    }
}
