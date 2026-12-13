# Collaboration synchronization latency diagnostics

This change adds server-side timing diagnostics only. It does not change the WebSocket message protocol or client behavior.

For accepted scene updates, the backend records incoming/accepted element and file counts, payload size, scene-merge duration, broadcast duration, total server processing duration, and recipient count. Broadcast diagnostics also record serialized payload size, serialization duration, and send-loop duration.

Normal small updates are logged at DEBUG to avoid flooding production logs while users draw. Updates taking at least 50 ms or carrying an incoming payload of at least 64 KiB are logged at INFO. To temporarily capture all updates in Render, set the logger level for `dev.sketchizi.collaboration.CollaborationWebSocketHandler` to DEBUG, reproduce a short editing session, then restore the previous level.

These metrics measure backend processing and synchronous send-loop time. They do not measure one-way network latency or when the receiving browser applies the update. Compare the `totalDurationMs`, `mergeDurationMs`, `broadcastDurationMs`, and payload sizes with the user's observed 1–2 second delay. If these values are low while the visible delay remains high, the next investigation should instrument frontend send/apply timing and network delivery rather than optimize backend merging blindly.

## Verification

Run from this project directory:

```bash
mvn -B -ntp clean test
mvn -B -ntp package
```
