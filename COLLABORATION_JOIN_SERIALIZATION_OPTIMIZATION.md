# Collaboration join serialization optimization

## Scope

The `joined` response contains the complete room snapshot. Previously the handler serialized this response in `send(session, joined)` and immediately serialized the same object a second time with `writeValueAsBytes(joined)` only to calculate `snapshotPayloadBytes` for logs.

The join path now serializes the response once, measures the UTF-8 size of that serialized string, and sends the same JSON string. The response schema and protocol payload are unchanged. If serialization fails, the socket is closed with the same server-error status as the normal send path.

## Why

This removes a redundant full serialization on every successful join. It is a low-risk CPU/allocation optimization, particularly for rooms with large scenes or image data. It does not claim to eliminate browser-side rendering or network latency.

## Verification

Run `mvn test` from this project before deployment. Confirm the existing `emptyCanvasHostCreationAndGuestJoinCompleteTheProtocol` test and the full collaboration test suite pass. Compare `joinDurationMs` and `snapshotPayloadBytes` in Render logs before/after with the same room size.
