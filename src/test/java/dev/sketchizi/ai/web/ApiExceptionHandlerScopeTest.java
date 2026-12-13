package dev.sketchizi.ai.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import dev.sketchizi.ai.security.AiAccountPrincipal;
import dev.sketchizi.ai.service.AiChatService;
import dev.sketchizi.ai.service.AiUsageService;
import dev.sketchizi.workspace.WorkspaceController;
import dev.sketchizi.workspace.WorkspaceService;
import java.util.UUID;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;
import org.springframework.web.server.ResponseStatusException;

/**
 * Regression tests: the AI exception advice must only apply to AI controllers. Standalone MockMvc honours
 * the advice's {@code assignableTypes} selector, so these fail if the advice is ever made global again.
 */
class ApiExceptionHandlerScopeTest {
    private static final String AI_MESSAGE = "The AI service could not complete this request.";
    private static final UUID CONVERSATION = UUID.randomUUID();

    private AiUsageService usageService;
    private MockMvc mvc;

    /** Resolves {@code @AuthenticationPrincipal} parameters: an AI principal for AI types, null (unauthenticated) otherwise. */
    private static final HandlerMethodArgumentResolver PRINCIPAL_RESOLVER = new HandlerMethodArgumentResolver() {
        @Override public boolean supportsParameter(MethodParameter parameter) {
            return parameter.hasParameterAnnotation(AuthenticationPrincipal.class);
        }
        @Override public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer container,
                NativeWebRequest request, WebDataBinderFactory binderFactory) {
            return parameter.getParameterType() == AiAccountPrincipal.class ? new AiAccountPrincipal("account-1") : null;
        }
    };

    /** A non-AI controller with no local handlers, so only advice scope decides what happens to its exceptions. */
    @RestController
    @RequestMapping("/test/non-ai")
    static class PlainController {
        @GetMapping("/unauthorized") String unauthorized() { throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in is required."); }
        @GetMapping("/forbidden") String forbidden() { throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not allowed."); }
        @GetMapping("/not-found") String notFound() { throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Missing."); }
        @GetMapping("/bad-request") String badRequest() { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bad input."); }
    }

    @BeforeEach
    void setUp() {
        usageService = mock(AiUsageService.class);
        AiChatService chatService = mock(AiChatService.class);
        WorkspaceService workspaceService = mock(WorkspaceService.class);
        mvc = MockMvcBuilders
            .standaloneSetup(new AiController(usageService, chatService), new WorkspaceController(workspaceService), new PlainController())
            .setControllerAdvice(new ApiExceptionHandler())
            .setCustomArgumentResolvers(PRINCIPAL_RESOLVER)
            .build();
    }

    @Test
    void adviceIsExplicitlyScopedToAiControllers() {
        org.springframework.web.bind.annotation.RestControllerAdvice advice =
            ApiExceptionHandler.class.getAnnotation(org.springframework.web.bind.annotation.RestControllerAdvice.class);
        assertThat(advice).isNotNull();
        assertThat(advice.assignableTypes()).containsExactly(AiController.class);
    }

    @Test
    void workspaceControllerWithoutPrincipalReturns401NotAiServerError() throws Exception {
        mvc.perform(get("/api/workspace/projects"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("unauthorized"))
            .andExpect(jsonPath("$.error").value("Sign in is required."))
            .andExpect(content().string(Matchers.not(Matchers.containsString(AI_MESSAGE))));
    }

    @Test
    void responseStatusExceptionOutsideAiControllersKeepsItsStatus() throws Exception {
        // PlainController has no local handler, so before the fix these were all mapped to 500 by the global AI advice.
        // Without the AI advice, Spring's ResponseStatusExceptionResolver applies the exception's own status.
        mvc.perform(get("/test/non-ai/unauthorized")).andExpect(status().isUnauthorized())
            .andExpect(content().string(Matchers.not(Matchers.containsString(AI_MESSAGE))));
        mvc.perform(get("/test/non-ai/forbidden")).andExpect(status().isForbidden());
        mvc.perform(get("/test/non-ai/not-found")).andExpect(status().isNotFound());
        mvc.perform(get("/test/non-ai/bad-request")).andExpect(status().isBadRequest());
    }

    @Test
    void unexpectedFailureInAiControllerReturnsScopedAiError() throws Exception {
        when(usageService.usage(anyString(), any(UUID.class), anyBoolean())).thenThrow(new IllegalStateException("boom"));

        mvc.perform(get("/api/v1/ai/usage").param("conversationId", CONVERSATION.toString()))
            .andExpect(status().isInternalServerError())
            .andExpect(jsonPath("$.code").value("internal_error"))
            .andExpect(jsonPath("$.error").value(AI_MESSAGE));
    }

    @Test
    void responseStatusExceptionInAiControllerKeepsItsStatus() throws Exception {
        when(usageService.usage(anyString(), any(UUID.class), anyBoolean()))
            .thenThrow(new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Slow down."));

        mvc.perform(get("/api/v1/ai/usage").param("conversationId", CONVERSATION.toString()))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.error").value("Slow down."))
            .andExpect(content().string(Matchers.not(Matchers.containsString(AI_MESSAGE))));
    }

    @Test
    void serverSideResponseStatusExceptionInAiControllerReturnsGenericAiError() throws Exception {
        when(usageService.usage(anyString(), any(UUID.class), anyBoolean()))
            .thenThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "provider detail that must not leak"));

        mvc.perform(get("/api/v1/ai/usage").param("conversationId", CONVERSATION.toString()))
            .andExpect(status().isInternalServerError())
            .andExpect(jsonPath("$.error").value(AI_MESSAGE))
            .andExpect(content().string(Matchers.not(Matchers.containsString("provider detail"))));
    }
}
