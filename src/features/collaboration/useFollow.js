import { useCallback, useEffect, useRef, useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { cameraForPoint, cameraForView, isComfortable, stepCamera, viewOf } from "./follow.js";

const SETTLE_MS = 300;

const moveTo = (api, camera) => api.updateScene({
  appState: { scrollX: camera.scrollX, scrollY: camera.scrollY, zoom: { value: camera.zoom } },
  captureUpdate: CaptureUpdateAction.NEVER,
});
const keyOf = (scrollX, scrollY, zoom) => [scrollX, scrollY, zoom].map((value) => value.toFixed(4)).join(",");

/**
 * Following someone in a shared room, and going to where they are once. The view only moves because its owner asked for
 * it: as soon as they pan or zoom themselves, following ends.
 */
export function useFollow({ apiRef, participants, cursorStore, isRoomOpen, openRoom, updateView }) {
  const [followedId, setFollowedId] = useState("");
  const [goingToId, setGoingToId] = useState(""); // chosen while another tab was open
  const followed = participants.find((person) => person.participantId === followedId && person.status === "connected") || null;
  const stopFollowing = useCallback(() => setFollowedId(""), []);

  const goTo = useCallback((participantId) => {
    setFollowedId("");
    setGoingToId(participantId);
    if (!isRoomOpen) openRoom();
  }, [isRoomOpen, openRoom]);
  const follow = useCallback((participantId) => {
    setGoingToId("");
    setFollowedId(participantId);
    if (!isRoomOpen) openRoom();
  }, [isRoomOpen, openRoom]);

  useEffect(() => { if (followedId && !followed) setFollowedId(""); }, [followed, followedId]);

  const activeId = isRoomOpen ? (followed ? followedId : goingToId) : "";
  const isGoingOnce = !followed;
  useEffect(() => {
    if (!activeId) return undefined;
    const end = () => { if (isGoingOnce) setGoingToId(""); else setFollowedId(""); };
    let frame = 0;
    let owner = null;
    let ownerSince = 0;
    let target = null;
    const mine = []; // the last cameras set here; anything else on the canvas is the person's own doing
    const run = () => {
      frame = requestAnimationFrame(run);
      const api = apiRef.current;
      const appState = api?.getAppState?.();
      if (!appState?.width) return;
      if (owner !== api) { owner = api; ownerSince = performance.now(); }
      if (performance.now() - ownerSince < SETTLE_MS) mine.length = 0; // a tab that just opened still puts its own view in place
      const now = keyOf(appState.scrollX, appState.scrollY, appState.zoom.value);
      if (mine.length && !mine.includes(now)) { end(); return; }
      if (!mine.length) mine.push(now);
      const point = cursorStore.get(activeId);
      const view = cursorStore.getView(activeId);
      if (isGoingOnce) {
        target ||= point ? cameraForPoint(point, appState) : view ? cameraForPoint({ x: view.x + view.width / 2, y: view.y + view.height / 2 }, appState) : null;
        if (!target) { end(); return; }
      } else if (view) target = cameraForView(view, appState);
      else if (point && !isComfortable(point, appState)) target = cameraForPoint(point, appState); // a server that does not pass views on
      if (!target) return;
      const next = stepCamera(appState, target);
      const key = keyOf(next.scrollX, next.scrollY, next.zoom);
      if (key === now) { if (isGoingOnce) end(); return; }
      mine.push(key);
      if (mine.length > 6) mine.shift();
      moveTo(api, next);
    };
    frame = requestAnimationFrame(run);
    return () => cancelAnimationFrame(frame);
  }, [activeId, apiRef, cursorStore, isGoingOnce]);

  // What is on this screen, for whoever follows. Not while following: two people following each other would never settle.
  const latest = useRef(updateView);
  latest.current = updateView;
  const shares = isRoomOpen && !followed && participants.length > 1;
  useEffect(() => {
    if (!shares) return undefined;
    const share = () => { const appState = apiRef.current?.getAppState?.(); if (appState?.width) latest.current(viewOf(appState)); };
    share();
    const stop = apiRef.current?.onScrollChange?.(() => requestAnimationFrame(share));
    window.addEventListener("resize", share);
    return () => { stop?.(); window.removeEventListener("resize", share); };
  }, [apiRef, shares]);

  return { followed, follow, goTo, stopFollowing };
}
