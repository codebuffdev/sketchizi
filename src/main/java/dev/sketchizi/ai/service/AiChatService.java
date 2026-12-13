package dev.sketchizi.ai.service;

import dev.sketchizi.ai.dto.ChatRequest;
import dev.sketchizi.ai.dto.ChatResponse;
import dev.sketchizi.ai.dto.RequestStatusResponse;
import dev.sketchizi.ai.dto.UsageResponse;
import dev.sketchizi.ai.persistence.AiUsageRepository;
import dev.sketchizi.ai.persistence.AiUsageRepository.Reservation;
import dev.sketchizi.ai.persistence.AiUsageRepository.StoredRequest;
import dev.sketchizi.ai.service.AiRequestValidator.ValidatedChatRequest;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class AiChatService {
    private static final Logger log = LoggerFactory.getLogger(AiChatService.class);
    private final AiRequestValidator validator;
    private final AiUsageRepository repository;
    private final AiUsageService usageService;
    private final GeminiGenerationService generationService;
    private final ChatResultCache resultCache;

    public AiChatService(AiRequestValidator validator, AiUsageRepository repository, AiUsageService usageService,
            GeminiGenerationService generationService, ChatResultCache resultCache) {
        this.validator = validator;
        this.repository = repository;
        this.usageService = usageService;
        this.generationService = generationService;
        this.resultCache = resultCache;
    }

    public ChatOutcome ask(String accountId, ChatRequest input) { return ask(accountId, input, false); }

    public ChatOutcome ask(String accountId, ChatRequest input, boolean admin) {
        ValidatedChatRequest request = validator.validate(input);
        log.info("AI chat request received; requestId={} provider={}", request.requestId(), request.provider());
        Reservation reservation = admin ? repository.reserve(request, accountId, true) : repository.reserve(request, accountId);
        if (!reservation.newlyReserved()) {
            if (reservation.status().equals("pending")) {
                log.info("AI request remains pending; requestId={} provider={}", request.requestId(), request.provider());
                return ChatOutcome.processing(request.requestId());
            }
            if (reservation.status().equals("succeeded")) {
                ChatResponse cached = resultCache.get(request.requestId());
                if (cached != null) return ChatOutcome.completed(cached);
                log.warn("AI request is durably successful but its answer is not retained in this process; requestId={} provider={}", request.requestId(), request.provider());
                throw AiApiException.conflict("completed_result_not_retained", "This request already succeeded. Its response is no longer in the short-lived retry cache, so it was not generated or charged again.");
            }
            if ("reservation_expired".equals(reservation.errorCode())) {
                throw AiApiException.conflict("reservation_lost", "This request reservation expired before its outcome could be recorded. Check its status before choosing whether to generate again.");
            }
            throw AiApiException.conflict("request_already_failed", "This request already failed. Submit a new question attempt to retry generation.");
        }

        log.info("AI request reserved; requestId={} provider={}", request.requestId(), request.provider());
        String answer;
        try {
            log.info("AI provider generation started; requestId={} provider={}", request.requestId(), request.provider());
            answer = generationService.generate(request);
        } catch (GeminiGenerationService.ProviderFailure failure) {
            String failureCode = failure.code();
            String storedCode = switch (failureCode) {
                case "provider_timeout" -> "provider_timeout";
                case "empty_generation" -> "empty_generation";
                case "provider_rate_limited" -> "provider_rate_limited";
                case "provider_quota_exhausted" -> "provider_quota_exhausted";
                case "provider_billing_required" -> "provider_billing_required";
                case "provider_auth_failed" -> "provider_auth_failed";
                case "provider_model_unavailable" -> "provider_model_unavailable";
                case "context_too_large" -> "context_too_large";
                default -> "provider_error";
            };
            repository.markFailed(request.requestId(), accountId, storedCode);
            log.warn("AI provider request failed; requestId={} provider={} model={} category={}",
                request.requestId(), request.provider(), request.provider().equals("builtin") ? "openai/gpt-oss-120b" : request.model(), failureCode);
            if (failureCode.equals("provider_quota_exhausted")) {
                throw AiApiException.providerUnavailable("provider_quota_exhausted",
                    request.provider().equals("byok")
                        ? "You've reached the Gemini API usage limit for this key. Check your Google AI Studio usage and quota details, or try again when your allowance resets. No successful-question allowance was consumed."
                        : "The configured AI provider has reached its usage quota. Please try again later or contact support. No successful-question allowance was consumed.");
            }
            if (failureCode.equals("provider_billing_required")) {
                throw AiApiException.providerUnavailable("provider_billing_required",
                    request.provider().equals("byok")
                        ? "Gemini requires billing to be enabled for this request. Check the billing and API settings for your Google project. No successful-question allowance was consumed."
                        : "The configured AI provider requires a billing configuration update. Please contact support. No successful-question allowance was consumed.");
            }
            if (failureCode.equals("provider_rate_limited")) {
                throw AiApiException.rateLimited("provider_rate_limited",
                    "Gemini is receiving too many requests right now. Please wait a little and try again. No successful-question allowance was consumed.");
            }
            if (failureCode.equals("provider_model_unavailable")) {
                throw AiApiException.providerUnavailable("provider_model_unavailable",
                    "The selected Gemini model is unavailable for this API key. Choose another model in BYOK settings or check which models your Google AI Studio key can access. No successful-question allowance was consumed.");
            }
            if (failureCode.equals("provider_auth_failed")) {
                if (request.provider().equals("byok")) {
                    throw AiApiException.providerUnavailable("provider_auth_failed",
                        "Gemini rejected the API key supplied for this request. Check that the key is valid, active, and permitted to use the Gemini API, then update your BYOK key. No successful-question allowance was consumed.");
                }
                throw AiApiException.providerUnavailable("provider_configuration_error",
                    "The built-in AI provider rejected its configured credentials. The service administrator needs to check the provider configuration. No successful-question allowance was consumed.");
            }
            if (failureCode.equals("context_too_large")) {
                throw AiApiException.badRequest("context_too_large",
                    "This diagram and conversation contain too much information for one AI request. Try asking about a smaller part of the diagram. No successful-question allowance was consumed.");
            }
            throw AiApiException.providerUnavailable(
                failureCode.equals("provider_timeout") ? "provider_timeout" : "provider_unavailable",
                failureCode.equals("provider_timeout") ? "The AI provider did not respond before the configured timeout. No successful-question allowance was consumed." :
                    "The AI provider could not complete this request. Please try again shortly. No successful-question allowance was consumed.");
        } catch (RuntimeException failure) {
            repository.markFailed(request.requestId(), accountId, "internal_failure");
            log.warn("AI generation failed before a successful response was recorded; requestId={} provider={}", request.requestId(), request.provider());
            throw AiApiException.providerUnavailable("generation_failed", "The AI request could not be completed. No successful-question allowance was consumed.");
        }

        if (!repository.markSucceeded(request.requestId(), accountId)) {
            log.warn("AI generation completed after its reservation was no longer active; requestId={}", request.requestId());
            throw AiApiException.conflict("reservation_lost", "The request reservation expired before success could be recorded. Check usage before submitting another question.");
        }

        // Publish the answer to the local retry cache immediately after the durable
        // success commit. A duplicate POST/status poll should not see a transient
        // succeeded-without-answer state while the separate usage lookup is running.
        ChatResponse response = new ChatResponse(request.requestId(), "succeeded", answer, null);
        resultCache.put(response);

        UsageResponse usage = null;
        if (request.provider().equals("builtin")) {
            try { usage = admin ? usageService.usage(accountId, request.conversationId(), true) : usageService.usage(accountId, request.conversationId()); }
            catch (RuntimeException ignored) { log.warn("AI answer was recorded but refreshed usage could not be loaded; requestId={}", request.requestId()); }
        }
        response = new ChatResponse(request.requestId(), "succeeded", answer, usage);
        resultCache.put(response);
        log.info("AI request completed successfully; requestId={} provider={}", request.requestId(), request.provider());
        return ChatOutcome.completed(response);
    }

    public RequestStatusResponse requestStatus(String accountId, UUID requestId) {
        StoredRequest stored = repository.getRequest(requestId, accountId)
            .orElseThrow(() -> AiApiException.notFound("request_not_found", "That AI request was not found for this account."));
        ChatResponse cached = resultCache.get(requestId);
        if (cached != null) return new RequestStatusResponse(requestId, stored.status(), cached.answer(), cached.usage(), stored.errorCode());
        return new RequestStatusResponse(requestId, stored.status(), null, null, stored.errorCode());
    }

    public record ChatOutcome(int httpStatus, ChatResponse response, UUID requestId, String status) {
        public static ChatOutcome completed(ChatResponse response) { return new ChatOutcome(200, response, response.requestId(), "succeeded"); }
        public static ChatOutcome processing(UUID requestId) { return new ChatOutcome(202, null, requestId, "processing"); }
    }
}
