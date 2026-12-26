# Keep the backend awake

A small Cloudflare Worker that asks the backend for `/api/warmup` every ten minutes. Nothing deploys it: it is set up once by hand.

1. Cloudflare dashboard → **Workers & Pages** → **Create** → a new Worker from the "Hello World" example. Name it `sketchizi-keep-awake` and deploy.
2. **Edit code**, replace everything with `worker.js` from this folder, **Deploy**.
3. The Worker's **Settings** → **Trigger events** → **Add** → **Cron triggers** → `*/10 * * * *`.

To stop it, delete the cron trigger.

Limits to know:

- Render gives a workspace 750 free hours a month and a service that never sleeps uses up to 744. A second free service in the same workspace would use them up, and Render then stops both until the next month.
- The database (Neon) also has free hours. The backend leaves it alone while nobody is using Sketchizi; keep it that way when adding something that runs on a timer.
