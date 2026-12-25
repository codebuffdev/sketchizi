// Small pictures of frames for the list of slides. Made one after another while the list is open, and kept until the frame changes.
import { useEffect, useState } from "react";

const WIDTH = 368; // twice the size in the list, for sharp screens
const HEIGHT = 208;
const kept = new Map(); // frame id -> { key, url }

/** What lies on the frame, also when it does not belong to it: that is what presenting shows. */
export function elementsOnFrame(elements, frame) {
  return elements.filter((element) => !element.isDeleted && (element.id === frame.id || element.frameId === frame.id
    || (element.x < frame.x + frame.width && element.x + element.width > frame.x && element.y < frame.y + frame.height && element.y + element.height > frame.y)));
}

async function draw(frame, elements, files, dark) {
  const { exportSceneToBlob } = await import("../export/sceneExport.js");
  const blob = await exportSceneToBlob({
    elements, files, exportingFrame: frame, // cut at the frame, without its outline and name
    getDimensions: (width, height) => {
      const scale = Math.min(2, WIDTH / Math.max(1, width), HEIGHT / Math.max(1, height));
      return { width: Math.max(1, width * scale), height: Math.max(1, height * scale), scale };
    },
    appState: { frameRendering: { enabled: true, clip: true, name: false, outline: false }, exportBackground: false, viewBackgroundColor: "#ffffff", exportWithDarkMode: dark },
  });
  return URL.createObjectURL(blob);
}

/** `{ [frame id]: picture url }`, filled in as they are made. */
export function useFramePictures(apiRef, frames, dark) {
  const [pictures, setPictures] = useState({});
  const ids = frames.map(({ id }) => id).join();
  useEffect(() => {
    const api = apiRef.current;
    let stopped = false;
    void (async () => {
      const scene = api?.getSceneElements?.() || [];
      for (const id of ids.split(",")) {
        const frame = scene.find((element) => element.id === id);
        if (stopped || !frame) continue;
        const elements = elementsOnFrame(scene, frame);
        const key = `${dark}:${elements.map((element) => `${element.id}.${element.version}`).join()}`;
        const old = kept.get(id);
        if (old?.key !== key) {
          // Without a picture the row still has its number and name.
          const url = await draw(frame, elements, api.getFiles?.() || {}, dark).catch(() => "");
          if (old?.url) URL.revokeObjectURL(old.url);
          kept.set(id, { key, url });
        }
        if (!stopped) setPictures((current) => ({ ...current, [id]: kept.get(id).url }));
      }
    })();
    return () => { stopped = true; };
  }, [apiRef, ids, dark]);
  return pictures;
}
