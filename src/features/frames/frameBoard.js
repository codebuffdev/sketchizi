import { getBoardFrames, getCurrentFrameIndex } from "./frameModel.js";
import { hasSlideSteps } from "./slideParts.js";

export const EMPTY_BOARD = Object.freeze({ frames: [], index: -1, signature: "" });

/**
 * Snapshot of the board: ordered frames + the frame that owns the viewport.
 * While a camera move is in flight `lock` pins the index to the target so the
 * counter reads the destination, not whichever frame the camera is passing.
 */
export function readBoard(api, lock) {
  const frames = getBoardFrames(api.getSceneElements());
  let index = getCurrentFrameIndex(frames, api.getAppState());
  if (lock?.id && Date.now() < lock.until) {
    const locked = frames.findIndex((frame) => frame.id === lock.id);
    if (locked >= 0) index = locked;
  }
  const signature = `${index}|${frames
    .map((f) => `${f.id}:${f.name || ""}:${Math.round(f.x)},${Math.round(f.y)},${Math.round(f.width)},${Math.round(f.height)}:${hasSlideSteps(f) ? 1 : 0}`)
    .join(";")}`;
  return { frames, index, signature };
}
