/**
 * Keeps the backend on Render's free plan awake: it sleeps after 15 minutes without a request.
 * Runs on Cloudflare Workers with a cron trigger set to every ten minutes; see README.md here.
 * The address answers without touching the database, so the database can still sleep.
 */
const WARMUP_URL = "https://sketchizi-backend.onrender.com/api/warmup";

export default {
  async scheduled() {
    // Long enough for a start from sleep, should it have slept anyway.
    const response = await fetch(WARMUP_URL, { signal: AbortSignal.timeout(150_000) });
    if (!response.ok) throw new Error(`Backend answered ${response.status}`); // shows as an error in the Worker's cron history
  },
};
