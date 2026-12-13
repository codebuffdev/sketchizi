// Pure content for the Local Sidecar quick start and the in-panel Docker Run Guide (no React, importable by node tests).
export const SIDECAR_IMAGE = "ghcr.io/codebuffdev/sketchizi-sidecar:latest";
export const POSTGRES_IMAGE = "postgres:16-alpine";
export const DOCKER_NETWORK = "sketchizi-net";
export const SHELLS = Object.freeze({ BASH: "bash", POWERSHELL: "powershell" });
export const SHELL_LABELS = Object.freeze({
  [SHELLS.BASH]: "Bash / Linux / macOS",
  [SHELLS.POWERSHELL]: "Windows PowerShell",
});

export const SHELL_SHORT_LABELS = Object.freeze({
  [SHELLS.BASH]: "Mac / Linux",
  [SHELLS.POWERSHELL]: "Windows",
});

const continuation = (shell) => (shell === SHELLS.POWERSHELL ? " `" : " \\");

/** Joins a command and its arguments into one multi-line command using the shell's line continuation. */
function multiline(shell, parts) {
  const cont = continuation(shell);
  return parts.map((part, i) => (i < parts.length - 1 ? `${part}${cont}` : part)).join("\n");
}

export function buildSidecarCommands(shell = SHELLS.BASH) {
  const sh = shell === SHELLS.POWERSHELL ? SHELLS.POWERSHELL : SHELLS.BASH;
  const pull = `docker pull ${SIDECAR_IMAGE}\ndocker network create ${DOCKER_NETWORK}`;
  // No -p 5432:5432: the database is reachable only from the private Docker network.
  const postgres = multiline(sh, [
    `docker run -d --name sketchizi-postgres --network ${DOCKER_NETWORK}`,
    "  -e POSTGRES_DB=sketchizi",
    "  -e POSTGRES_USER=sketchizi",
    "  -e POSTGRES_PASSWORD=LocalDev12345",
    "  -v sketchizi-pgdata:/var/lib/postgresql/data",
    `  ${POSTGRES_IMAGE}`,
  ]);
  const sidecar = multiline(sh, [
    `docker run -d --name sketchizi-sidecar --network ${DOCKER_NETWORK} -p 127.0.0.1:8090:8080`,
    "  -e SKETCHIZI_MODE=local",
    "  -e SPRING_PROFILES_ACTIVE=local",
    "  -e DATABASE_URL=jdbc:postgresql://sketchizi-postgres:5432/sketchizi",
    "  -e DATABASE_USERNAME=sketchizi",
    "  -e DATABASE_PASSWORD=LocalDev12345",
    "  -e FRONTEND_ORIGIN=https://sketchizi.pages.dev",
    "  -e PUBLIC_BASE_URL=http://localhost:8090",
    "  -e COOKIE_SECURE=false",
    "  -e GOOGLE_CLIENT_ID=local-not-used",
    "  -e GOOGLE_CLIENT_SECRET=local-not-used",
    "  -e GROQ_API_KEY=local-not-used",
    `  ${SIDECAR_IMAGE}`,
  ]);
  const verify = sh === SHELLS.POWERSHELL
    ? "Invoke-RestMethod http://localhost:8090/actuator/health"
    : "curl http://localhost:8090/actuator/health";
  return { pull, postgres, sidecar, verify };
}

/** The four quick-start steps as one copyable block. */
export function buildQuickStartText(shell = SHELLS.BASH) {
  const c = buildSidecarCommands(shell);
  return [
    "# 1. Pull the image and create a private network",
    c.pull,
    "",
    "# 2. Start Postgres 16 (no published port)",
    c.postgres,
    "",
    "# 3. Start the Sketchizi sidecar (localhost only)",
    c.sidecar,
    "",
    "# 4. Check health",
    c.verify,
  ].join("\n");
}

/** Collapses a multi-line command (with shell line continuations) into one line. */
export function flattenCommand(command) {
  return String(command || "").replace(/\s*[\\`]\n\s*/g, " ").replace(/\n+/g, " ; ").replace(/\s+/g, " ").trim();
}

/**
 * The four quick-start steps as individually copyable cards. Commands are the same ones the
 * one-click block uses, so the cards and "Copy All" can never drift apart.
 */
export function buildQuickStartSteps(shell = SHELLS.BASH) {
  const c = buildSidecarCommands(shell);
  return [
    { id: "pull", number: "01", title: "Pull image & create network", command: c.pull },
    { id: "postgres", number: "02", title: "Start Postgres 16 (private network)", command: c.postgres },
    { id: "sidecar", number: "03", title: "Start Sketchizi sidecar (:8090)", command: c.sidecar },
    { id: "verify", number: "04", title: "Verify sidecar health", command: c.verify },
  ];
}

/** Single-line preview of the whole launch sequence for the truncated command bar. */
export function buildOneLinePreview(shell = SHELLS.BASH) {
  const joiner = shell === SHELLS.POWERSHELL ? "; " : " && ";
  return buildQuickStartSteps(shell).map((step) => flattenCommand(step.command)).join(joiner);
}

export const GUIDE_SECTIONS = Object.freeze([
  { id: "prereqs", pill: "0. Prereqs", title: "0. Prerequisites" },
  { id: "pull", pill: "1. Pull", title: "1. Pull the image" },
  { id: "network", pill: "2. Network", title: "2. Create a private network" },
  { id: "postgres", pill: "3. Postgres", title: "3. Start Postgres 16" },
  { id: "sidecar", pill: "4. Sidecar", title: "4. Start the sidecar" },
  { id: "verify", pill: "5. Verify", title: "5. Verify the sidecar" },
  { id: "connect", pill: "6. Connect", title: "6. Connect from Sketchizi" },
  { id: "logs", pill: "7. Logs", title: "7. Logs, stop and restart" },
  { id: "troubleshoot", pill: "8. Fix", title: "8. Troubleshooting" },
  { id: "reset", pill: "9. Reset", title: "9. Clean reset" },
  { id: "security", pill: "Security", title: "Security notes" },
]);

export function buildGuideCommands(shell = SHELLS.BASH) {
  const c = buildSidecarCommands(shell);
  const [pullLine, networkLine] = c.pull.split("\n");
  return {
    pull: pullLine,
    network: networkLine,
    postgres: c.postgres,
    sidecar: c.sidecar,
    verify: c.verify,
    logs: [
      "docker logs -f sketchizi-sidecar",
      "docker logs -f sketchizi-postgres",
      "docker stop sketchizi-sidecar sketchizi-postgres",
      "docker start sketchizi-postgres sketchizi-sidecar",
    ].join("\n"),
    reset: [
      "docker rm -f sketchizi-sidecar sketchizi-postgres",
      "docker volume rm sketchizi-pgdata",
      `docker network rm ${DOCKER_NETWORK}`,
    ].join("\n"),
    portConflict: "-p 127.0.0.1:8091:8080   # and set PUBLIC_BASE_URL=http://localhost:8091",
  };
}

export const TROUBLESHOOTING = Object.freeze([
  {
    id: "loopback",
    title: "Failed to fetch, but curl and the health URL work (browser permission)",
    body: "Recent Chrome and Edge versions block a public https site from calling http://localhost until you allow it. The console shows: \"Permission was denied for this request to access the `loopback` address space\" (or a Local Network Access message). The sidecar and Docker are fine; the browser is blocking the request. Fix: click the icon left of the address bar, open Site settings, and turn on Apps on device (some versions call it Local network access or Loopback network access). If a permission prompt appears, choose Allow. Then reload the page and choose Test Connection again. If it still fails, choose Reset permissions, reload, and allow the prompt when it appears. Use a normal window, because Incognito often denies this permission automatically. You can also check chrome://settings/content/localNetworkAccess (edge://settings/content/localNetworkAccess in Edge). A work-managed browser may block it by policy (see chrome://policy). To avoid the permission completely, run Sketchizi locally (npm run dev) and start the sidecar with FRONTEND_ORIGIN=http://localhost:5173 (use the port Vite prints).",
  },
  {
    id: "28p01",
    title: "SQLState 28P01 (password authentication failed)",
    body: "Postgres applies POSTGRES_PASSWORD only the first time it initialises an empty volume. If sketchizi-pgdata already exists from an earlier run with a different password, the sidecar's DATABASE_PASSWORD no longer matches. Either use the original password, or do a clean reset (section 9) and start again.",
  },
  {
    id: "port",
    title: "Port 8090 is already in use",
    body: "Publish the sidecar on another host port, for example -p 127.0.0.1:8091:8080, set PUBLIC_BASE_URL to the same port, then enter http://localhost:8091 as the Local Sidecar URL. Remove the failed container first with docker rm -f sketchizi-sidecar.",
  },
  {
    id: "mixed",
    title: "Mixed content or blocked request",
    body: "Sketchizi is served over https and the sidecar is plain http://localhost. Chrome, Edge and Firefox allow this for localhost once the browser permission above is granted; Safari may block it. Open the browser console for a mixed-content message, and try Chrome or Firefox if Verify fails while curl succeeds.",
  },
  {
    id: "cors",
    title: "CORS error from the browser",
    body: "FRONTEND_ORIGIN must exactly match the origin Sketchizi is loaded from (scheme, host and port). If you run Sketchizi from another origin, recreate the sidecar with that value.",
  },
  {
    id: "dns",
    title: "Unknown host sketchizi-postgres",
    body: "Both containers must be on the sketchizi-net network. Check with docker network inspect sketchizi-net, and keep the Postgres container name exactly sketchizi-postgres.",
  },
]);

export const SECURITY_NOTES = Object.freeze([
  "The Postgres container publishes no port, so only containers on sketchizi-net can reach it.",
  "The sidecar is bound to 127.0.0.1, so other machines on your network cannot reach it.",
  "LocalDev12345 is a throwaway development password. Change it in both commands for anything beyond a local sandbox.",
  "The GOOGLE_*, GROQ_API_KEY placeholders are not used in local mode. Do not put real keys in them.",
]);
