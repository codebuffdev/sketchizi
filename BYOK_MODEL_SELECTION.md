# BYOK Gemini model selection

The BYOK chat request accepts both `apiKey` and `model`. The API key is used only for a request-scoped Google GenAI client and is not persisted. The model ID is validated against the chat-model allow-list in `AiRequestValidator` before request reservation.

Supported chat model IDs currently exposed by the UI:

- `gemini-3.8-flash`
- `gemini-3.7-flash`
- `gemini-3.6-flash`
- `gemini-3.5-flash`
- `gemini-3.5-flash-lite` (default)
- `gemini-3.1-pro-preview`

Availability depends on the user's Google AI Studio API key and account. If Google rejects a model as unavailable, Sketchizi returns a dedicated `provider_model_unavailable` category with guidance to select another model. The built-in provider continues using the existing configured model path.
