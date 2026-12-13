package dev.sketchizi.collaboration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import jakarta.websocket.server.ServerContainer;
import java.lang.reflect.Method;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.mock.web.MockServletContext;
import org.springframework.web.socket.server.standard.ServletServerContainerFactoryBean;

/** Guards the production WebSocket transport settings that MockMvc tests switch off. */
class CollaborationWebSocketConfigTest {
    private static final String ATTRIBUTE = "jakarta.websocket.server.ServerContainer";

    @Test
    void containerBeanIsEnabledByDefaultSoProductionKeepsTheLargeSceneBuffer() throws Exception {
        Method method = CollaborationWebSocketConfig.class.getMethod("collaborationWebSocketContainer");
        ConditionalOnProperty condition = method.getAnnotation(ConditionalOnProperty.class);
        assertThat(condition).isNotNull();
        assertThat(condition.prefix()).isEqualTo("app.collaboration.websocket-container");
        assertThat(condition.name()).containsExactly("enabled");
        assertThat(condition.havingValue()).isEqualTo("true");
        assertThat(condition.matchIfMissing()).as("production default must stay enabled").isTrue();
    }

    @Test
    void containerBeanAppliesTheEightMebibyteTransportSettings() throws Exception {
        ServerContainer serverContainer = mock(ServerContainer.class);
        MockServletContext servletContext = new MockServletContext();
        servletContext.setAttribute(ATTRIBUTE, serverContainer);

        ServletServerContainerFactoryBean bean =
                new CollaborationWebSocketConfig(null, "https://app.example.test").collaborationWebSocketContainer();
        bean.setServletContext(servletContext);
        bean.afterPropertiesSet();

        verify(serverContainer).setDefaultMaxTextMessageBufferSize(8 * 1024 * 1024);
        verify(serverContainer).setDefaultMaxBinaryMessageBufferSize(64 * 1024);
        verify(serverContainer).setDefaultMaxSessionIdleTimeout(0L);
        verify(serverContainer).setAsyncSendTimeout(10_000L);
    }
}
