// Sends text to Sketchizi's AI service for "Check with AI". Runs only when the button is pressed, and one check counts
// as one of the user's AI questions, so a broken connection asks for the same answer again instead of a new one.
import { fetchCurrentUser } from "../auth/authClient.js";
import { aiApiRequest, aiApiRequestWithTimeout, createRequestId } from "../ai/aiApiClient.js";
import { classifyChatFailure, classifyRequestStatus } from "../ai/aiRequestLifecycle.js";
import { createContextSnapshot } from "../ai/diagramContextBuilder.js";
import { AI_QUESTION, findingsFrom } from "./aiFindings.js";

const WAIT_MS = 60_000;
const POLL_MS = 1000;
const problem = (message) => Object.assign(new Error(message), { shown: true });

/** What went wrong, short enough for the button. */
export function shortProblem(error) {
  const code = String(error?.code || "");
  if (error?.shown || code === "unreadable_answer") return error.message;
  if (error?.status === 401 || code === "authentication_required") return "Sign in to check with AI.";
  if (code === "account_quota_exceeded") return "No AI questions left for now. They come back within 12 hours.";
  if (code === "provider_rate_limited" || error?.status === 429) return "The AI is busy. Try again in a minute.";
  if (code === "provider_quota_exhausted") return "The AI has reached its limit for now. Try again later.";
  if (code === "provider_timeout" || code === "request_timeout" || code === "request_still_processing") return "The AI took too long. Try again.";
  return "The AI check did not work. Try again shortly.";
}

async function waitForAnswer(requestId) {
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => { setTimeout(resolve, POLL_MS); });
    let status;
    try { status = await aiApiRequestWithTimeout(`/requests/${encodeURIComponent(requestId)}`); } catch (error) {
      if (error.status === 401 || error.status === 404) throw error;
      continue; // looking again is free
    }
    const state = classifyRequestStatus(status);
    if (state === "succeeded_with_answer") return status;
    if (state !== "pending") throw Object.assign(new Error("The AI check failed."), { code: status.code || "generation_failed" });
  }
  throw Object.assign(new Error("Still processing."), { code: "request_still_processing" });
}

/** `{ findings, left }`: the mistakes in the pieces, and how many AI questions remain (null when unknown or unlimited). */
export async function checkWithAi(pieces) {
  if (navigator.onLine === false) throw problem("You are offline. The quick check still works.");
  const { authenticated } = await fetchCurrentUser();
  if (!authenticated) throw problem("Sign in to check with AI.");
  const { conversationId } = await aiApiRequestWithTimeout("/conversations", { method: "POST", body: {} });
  const requestId = createRequestId();
  const diagramContext = createContextSnapshot(pieces.map(({ id, text }) => ({ id, type: "text", label: text })), { noun: "text" });
  let response;
  try {
    response = await aiApiRequestWithTimeout("/chat", { method: "POST", body: { conversationId, requestId, provider: "builtin", question: AI_QUESTION, diagramContext, history: [] } }, WAIT_MS);
    if (!response.answer) response = await waitForAnswer(requestId);
  } catch (error) {
    if (error.code !== "request_timeout" && classifyChatFailure(error, true) !== "unknown") throw error;
    response = await waitForAnswer(requestId);
  }
  const { usage } = response;
  return { findings: findingsFrom(response.answer, pieces), left: usage && !usage.admin ? usage.accountRemaining : null };
}
