package dev.sketchizi.collaboration;

import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

@Configuration
@EnableWebSocket
public class CollaborationWebSocketConfig implements WebSocketConfigurer {
    private final CollaborationWebSocketHandler handler;
    private final List<String> allowedOrigins;

    public CollaborationWebSocketConfig(
            CollaborationWebSocketHandler handler,
            @Value("${app.collaboration.allowed-origins:https://sketchizi.pages.dev}") String allowedOrigins) {
        this.handler = handler;
        this.allowedOrigins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim).filter(value -> !value.isEmpty()).distinct().toList();
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(handler, "/collaboration").setAllowedOrigins(allowedOrigins.toArray(String[]::new));
    }

    /**
     * Keep large Excalidraw snapshots inside the same 8 MiB transport budget as 1.10.78.
     *
     * Enabled by default (matchIfMissing) so production keeps the 8 MiB buffer. MockMvc-based tests run
     * in a mock servlet environment with no Jakarta WebSocket ServerContainer, so the test profile sets
     * app.collaboration.websocket-container.enabled=false.
     */
    @Bean
    @ConditionalOnProperty(prefix = "app.collaboration.websocket-container", name = "enabled",
            havingValue = "true", matchIfMissing = true)
    public ServletServerContainerFactoryBean collaborationWebSocketContainer() {
        ServletServerContainerFactoryBean container = new ServletServerContainerFactoryBean();
        container.setMaxTextMessageBufferSize(8 * 1024 * 1024);
        container.setMaxBinaryMessageBufferSize(64 * 1024);
        container.setMaxSessionIdleTimeout(0L);
        container.setAsyncSendTimeout(10_000L);
        return container;
    }
}
