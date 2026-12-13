# Collaboration room recovery correctness

## Scope

This patch is limited to backend collaboration room lifecycle/recovery. It does not change frontend, authentication, AI, canvas, persistence, or the collaboration wire protocol.

## Changes

- Every host recovery schedule receives a monotonically increasing generation.
- A reconnect invalidates the prior generation and cancels its scheduled task.
- Recovery expiry verifies the generation, expected deadline, room registry identity, and current host socket state while holding the room monitor before terminating a room.
- Room termination invalidates any outstanding recovery generation and clears recovery state.
- Added regression tests covering a joinee disconnect while the host remains connected, and host reconnection followed by continued room activity.

## Verification

The source changes and test additions were inspected, but automated Maven tests were **not run** in the build environment because Maven and a Maven wrapper are unavailable. Run `mvn test` in the project environment before deploying.
