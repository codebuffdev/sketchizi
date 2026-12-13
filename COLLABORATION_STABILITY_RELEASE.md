# Sketchizi unified backend — collaboration stability candidate

This is a cumulative candidate built from the unified Spring Boot backend source. It is **not production-verified** until the validation steps below pass.

## Included changes

1. **Room recovery correctness**
   - Host recovery tasks carry a generation and expected deadline.
   - Expiry verifies room registry identity and current host state while synchronized on the room.
   - Host reconnect cancels the previous recovery task and clears the deadline.
   - A joinee disconnect does not start host recovery.
   - Regression tests cover joinee disconnect and host reconnect followed by room activity.

2. **Unchanged file deduplication**
   - Validate the incoming file batch before mutating state.
   - Do not deep-copy/rebroadcast file records identical to the existing room file.
   - Changed file data for an existing ID is still accepted and propagated.
   - Regression tests cover unchanged and changed file records.

3. **Join snapshot serialization**
   - Serialize the `joined` snapshot once, measure that JSON, and send the same JSON.
   - Keep the existing `joined` payload schema.

4. **WebSocket keepalive and diagnostics**
   - Protocol-level WebSocket ping frames are sent every 25 seconds.
   - Join, merge, broadcast and payload-size diagnostics remain available in server logs.

## Scope preserved

No frontend changes are included. Authentication, OAuth/session behavior, AI endpoints, database migrations, canvas/persistence code, and the collaboration wire protocol are not intentionally changed. Rooms remain in-memory, so deploy as a single backend instance unless room state is moved to shared storage in a separately designed change.

## Required verification before deployment

Run from this directory with Java 17 and Maven installed:

```bash
mvn test
mvn package
```

Then perform two-browser tests:

- Host and joinee join the same room and see the same initial scene.
- A joinee disconnects while the host remains connected; the host can continue editing.
- The host disconnects and reconnects within the recovery grace period; the original room remains active.
- The host does not reconnect; the room ends only after the configured recovery grace period.
- Text, shapes, images and permissions continue to synchronize correctly.
- A quiet WebSocket connection remains alive and a dropped connection can reconnect.

Compare Render logs for `joinDurationMs`, `snapshotPayloadBytes`, `incomingPayloadBytes`, `mergeDurationMs`, `broadcastDurationMs`, and `totalDurationMs` using similarly sized scenes before and after deployment.

## Verification status at packaging time

- Source-level review: performed.
- ZIP integrity: checked after packaging.
- Maven tests/package: **not run in this environment** (Maven is not installed and there is no Maven wrapper).
- Production deployment: **not performed**.

Do not deploy until Maven tests and the two-browser regression checks pass.
