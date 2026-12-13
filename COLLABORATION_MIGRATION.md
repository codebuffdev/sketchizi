# Collaboration migration notes (Sketchizi 1.10.78 protocol)

## Scope boundary

This change adds collaboration to the existing unified Spring Boot backend. It does not edit the React/Excalidraw frontend or alter its current build, font, canvas persistence, themes, navigation, AI UI, reviews UI, or auth client. The provided frontend archive remains byte-for-byte unchanged in the delivered source tree (it is not copied into this backend ZIP).

## Preserved WebSocket contract

- Endpoint: `/collaboration`; health endpoint: `GET /health`.
- Text JSON messages: `join`, `joined`, `update`, `leave`, `terminate`, `presence:update`, `presence`, `presence:remove`, `permission:request`, `permission:decision`, `permission:revoke`, `permission:result`, `permission:update`, `permission:rejected`, `authorship:update`, `chat:send`, `chat:message`, `chat:error`, `host-disconnected`, `host-reconnected`, `session-ended`, and `error`.
- The backend retains the 20–64 character room-ID pattern, maximum 8 MiB transport message size, 10,000 element limit, 500-file limit, the current file data URL limit, deterministic version/versionNonce merge behavior, authorship metadata, presence shape, 60-second host recovery window, 8-message-per-10-second chat limit, 4,000-character chat limit, and 500-message chat history.
- New rooms require a room-bound, five-minute HMAC host assertion issued by the existing `/api/auth/collaboration-host-token` route. The same `COLLAB_HOST_TOKEN_SECRET` must be configured for issuance and verification.
- Guests can join an already-live room without signing in. Edit permission requests, host decisions/revocation, everyone chat, host-private chat, leave, and terminate retain their existing message shapes.
- Guest sockets retain the existing client reconnect behavior: a new socket using the same public participant ID replaces the previous socket. Host takeover/recovery is stricter: a valid host assertion for the same authenticated host subject is required to replace the host socket. A public `clientId` alone never grants host rights. Fully authenticating guest resume requires an additive frontend protocol change and is not included here.

## Known limits that must stay explicit

- Room state is in memory, like the current Node service. A process restart ends or disrupts active collaboration sessions. The host can recreate/recover a session only through the existing room lifecycle and valid host token.
- Run one backend instance. Horizontal scaling is not safe without shared room state and cross-instance message routing.
- The existing guest protocol uses a public client ID and does not include a server-issued guest resume credential. To preserve the current reconnect behavior, a new guest socket with the same ID replaces the previous socket and can inherit that ID's room permission. The host is protected separately by the signed, room-bound host assertion. Fully authenticating guest resume requires an additive frontend protocol change; this migration deliberately does not modify the frontend.
- The frontend itself rejects an outbound JSON payload whose JavaScript string length exceeds 8 MiB. A backend rewrite cannot bypass that client-side guard; large-scene tests must include the exact unchanged frontend and embedded-file payloads.

## Known failure cases translated to checks

- Missing/invalid room ID and malformed JSON return a structured `error` with a `code` and `phase`.
- Missing/wrong/expired host assertion fails closed for creation and host recovery.
- Invalid initial snapshots do not publish an empty half-created room.
- Invalid file batches are validated before scene elements are mutated.
- Empty snapshots are valid; empty canvas creation/join is tested.
- Join acknowledgement is sent only after room membership, permissions, presence, snapshot, and authorized chat history have been prepared. Concurrent joins wait for the first host join to finish initializing the room instead of racing into a half-initialized room.
- Read-only edits are rejected. Host approval enables edits; revoke returns a participant to viewer access.
- Host termination notifies and closes room participants. Unexpected host disconnect starts a 60-second recovery window.
- Guest intentional leave removes presence/permissions/requests; unexpected disconnect preserves disconnected presence for recovery.
- `/health` is public and side-effect free. The WebSocket handshake is allowed anonymously; host authorization occurs at the room-protocol boundary.

## Deployment sequence (do not skip)

1. Deploy this backend to a separate Render service first. Reuse the existing database and secret values; do not reset the database or rotate signing secrets during this cutover.
2. Check `GET /actuator/health`, `GET /health`, and `GET /api/warmup`.
3. Ensure `COLLAB_ALLOWED_ORIGINS` includes the exact frontend origin and ensure `COLLAB_HOST_TOKEN_SECRET` is identical to the value used by the auth token issuer.
4. Build/deploy a test frontend with `VITE_COLLAB_WS_URL=wss://YOUR-UNIFIED-SERVICE.onrender.com/collaboration`.
5. Test using two independent browser profiles: host creation, guest join, edit synchronization, file/image synchronization, permissions, chat, refresh/reconnect, host recovery, leave, host termination, and malformed/oversized input behavior.
6. Switch the production Pages `VITE_COLLAB_WS_URL` only after the test frontend passes the complete checklist. Do not modify frontend source files for the endpoint switch.
7. Keep the old Node collaboration service and the previous Pages build configuration available for immediate rollback.
8. After cutover, review Render logs for handshake acceptance/rejection, host authorization failures, joins, room lifecycle, and close codes. Do not log raw host tokens or HMAC secrets.

## Verification status

- **Unchanged frontend:** the collaboration migration does not modify the frontend source or frontend archive.
- **Focused existing frontend tests:** the preceding candidate's report records 63 passing tests across collaboration creation/endpoint/host-auth, chat protocol, and synchronization/diagnostics.
- **User-run Maven test feedback:** the first `mvn -B -ntp test` run reported 58 tests, 8 failures, and 12 skipped tests. All 8 failures stemmed from `sanitizePresence()` calling `PRESENCE_ACTIVITIES.contains(null)` when the frontend omitted or sent a null `presence.activity`; Java's immutable `Set.of(...)` rejects null lookups with `NullPointerException`.
- **Fix in this revision:** null/unsupported activity values now fall back to a previously valid activity or `idle`. A regression test covers absent, explicit-null, and unsupported activity values. The Maven suite has **not** been rerun against this revised archive in the preparation environment because Maven is not installed and external downloads cannot resolve here. Do not treat this fix as test-passing until the suite is rerun.
- **Auth integration tests:** the supplied log shows 12 `AuthSecurityIntegrationTest` cases skipped because Testcontainers could not find a Docker environment. Run those tests on a machine/CI runner with Docker.
- **Live deployment:** not tested. A two-browser WebSocket smoke test is required before cutover.

Run `mvn -B -ntp test` and `mvn -B -ntp package` from the project root. Confirm that collaboration tests pass and investigate any new failure before deployment. Do not point the production frontend at the new WebSocket endpoint until the Maven commands pass and the live smoke-test checklist above succeeds.
