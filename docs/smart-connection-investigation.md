# Smart Connection investigation (branch `fix/smart-connection-binding`)

Written before the fix. Evidence level is stated per finding: **reproduced** = failing on the unmodified code in the
headless replay (`tests/helpers/connector-scene-sim.js`); **unverified** = depends on Excalidraw internals that could not
be inspected here (no `node_modules`, no network, no browser session).

## Environment limits of this investigation
- The Excalidraw package (`0.18.0-c0ad61c`, a dev build) was not available, so its native bound-arrow code could not be read
  or run. The replay models it from knowledge of stable 0.18 `updateBoundElements` / `updateBoundPoint`.
- The real editor was not driven by a browser. `SketchiziCanvas.jsx`'s scene-change hook is replayed headlessly with the
  real `reconcileConnectors` / `applyReconcile`.

## Failure 1: Rectangle -> Rectangle, moving either rectangle detaches an end
**Reproduce (replay):** two rectangles A, B joined by a 2-point arrow bound at A.right-mid and B.left-mid, arrow listed in
both `boundElements`. Move only B down 150. Result before the fix: `startBinding` becomes `null` and the start point sits
at A's *centre* (60,40) instead of A's border (120,40).

**Root cause (two cooperating parts):**
1. `makeBinding()` stores `focus: 0, gap: 0`. Excalidraw's own update (`updateBoundPoint`) treats `gap === 0` as "point at the
   focus point", and `focus === 0` is the shape **centre**. For a 2-point arrow it re-points **both** ends whenever
   either bound shape moves, including the end on the shape that did *not* move. *(unverified for the pinned build)*
2. `reconcileConnectors()` classifies "endpoint deviates from its anchor while its shape did not change this pass" as
   *the user dragged the endpoint away* and unbinds that end (`getBindingChanges(current, which, null)`). It cannot tell
   a user edit from a native re-point, so the stationary end is unbound and left inside the shape.

**Functions:** `reconcileConnectors` (the `shapeChanged ? glue : unbind` branch), `makeBinding`.
Lines are unaffected (Excalidraw does not move them natively), which matches the "arrows only" shape of the report.

## Failure 2: Rectangle -> Text
**Reproduce (replay):** same scene with a text element as the target. Result before the fix: the rectangle end is unbound
exactly as in failure 1, and the text end is left at the text's centre (450,183) instead of its left edge (400,182).

**Root cause:** `isConnectableShape()` rejects `text`. Therefore text is never a snap target (`resolveSmartBinding`), a
native binding to text is never adopted (`reconcileConnectors` skips non-connectable shapes), and nothing ever re-glues the
text end. Failure 1 applies on top.

## Additional defect found: lost `boundElements` updates (reproduced)
`reconcileConnectors` collected per-connector `boundElements` patches with `Map.set(shapeId, ...)`, each computed from the
*original* list. Two connectors re-pointed at the same clone in one pass (duplicate / paste with two arrows) overwrite each
other: clone `A2.boundElements` listed only `c2` while `c1` and `c2` both bind to it. `getBindingChanges` has the same
single-connector view for unbind.

## Hypotheses checked and not confirmed
- *Slow drag accumulating sub-threshold drift then false-unbinding:* replay of 60 x 0.2px steps stays bound (the shape
  changes in the same pass in which deviation crosses 0.5px).
- *Stale coordinates:* the hook reconciles the `onChange` snapshot but applies patches to `getSceneElementsIncludingDeleted()`.
  They are the same scene in normal flow; hardened anyway by reconciling the API scene.
- *Re-entrancy / infinite loop:* the replay settles in <= 2 passes; reconcile is idempotent.
- `ArrowVertexEditor.writePoints` already unbinds only the dragged end.

## Why the existing tests did not catch it
`tests/connector-binding.test.js` unit-tests reconcile with a single moving shape whose connector is already at its
anchor, never models Excalidraw's own re-pointing, has no text cases, uses one connector per shape in the duplicate test,
and its "editor" tests are regex checks on source text. None executes the hook loop.

## Smallest safe strategy
1. Treat the binding as the source of truth: re-glue the endpoint unless the connector is **selected** (a user cannot edit
   an endpoint otherwise) *and* that endpoint actually moved since the previous pass *and* its shape did not change.
2. Make text (without `containerId`) a connectable target, hit-testable from inside.
3. Accumulate `boundElements` patches per shape and add a consistency pass (arrow <-> `boundElements`), idempotent.
4. Reconcile from the live API scene; pass selected ids from the hook.
