import { useEffect, useRef } from "react";
import { getCommonBounds } from "@excalidraw/excalidraw";
import { toScreenPoint } from "../../features/collaboration/cursorStore.js";

const MAX_BOXES_PER_PERSON = 20;
const GLIDE = 0.35; // how much of the way a pointer goes in one frame; positions arrive every 50 ms

/**
 * The other people's pointers and selections. React only renders who there is; where everything is gets written straight
 * to the page once a frame, so panning, zooming and twenty pointer moves a second never render the app.
 */
export function RemotePeople({ participants, selfId, cursorStore, apiRef }) {
  const cursorNodes = useRef(new Map());
  const boxNodes = useRef(new Map());
  const others = participants.filter((person) => person.participantId !== selfId && person.status === "connected");
  const boxes = others.flatMap((person) => person.selectedElementIds.slice(0, MAX_BOXES_PER_PERSON)
    .map((elementId, index) => ({ key: `${person.participantId}:${elementId}`, elementId, person, named: index === 0 })));
  const peopleRef = useRef(others);
  const boxesRef = useRef(boxes);
  peopleRef.current = others;
  boxesRef.current = boxes;

  useEffect(() => {
    let frame = 0;
    const shown = new Map(); // participantId -> the pointer as drawn, on its way to where it is
    const bounds = new Map(); // elementId -> { version, box }
    let scene = null;
    let byId = new Map();
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const api = apiRef.current;
      const appState = api?.getAppState?.();
      if (!appState) return;
      for (const person of peopleRef.current) {
        const node = cursorNodes.current.get(person.participantId);
        if (!node) continue;
        const target = cursorStore.get(person.participantId);
        if (!target) { shown.delete(person.participantId); place(node, "", "none"); continue; }
        const from = shown.get(person.participantId) || target;
        const near = Math.abs(target.x - from.x) + Math.abs(target.y - from.y) < 0.5;
        const at = near ? target : { x: from.x + (target.x - from.x) * GLIDE, y: from.y + (target.y - from.y) * GLIDE };
        shown.set(person.participantId, at);
        const { x, y } = toScreenPoint(at, appState);
        place(node, `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`, "");
      }
      if (!boxesRef.current.length) return;
      const elements = api.getSceneElements();
      if (elements !== scene) { scene = elements; byId = new Map(elements.map((element) => [element.id, element])); }
      const zoom = Number(appState.zoom?.value) || 1;
      for (const { key, elementId } of boxesRef.current) {
        const node = boxNodes.current.get(key);
        const element = byId.get(elementId);
        if (!node) continue;
        if (!element) { place(node, "", "none"); continue; }
        let known = bounds.get(elementId);
        if (known?.version !== element.version) {
          known = { version: element.version, box: getCommonBounds([element]) };
          bounds.set(elementId, known);
        }
        const [left, top, right, bottom] = known.box;
        const { x, y } = toScreenPoint({ x: left, y: top }, appState);
        const size = `${Math.max(2, (right - left) * zoom).toFixed(1)}px ${Math.max(2, (bottom - top) * zoom).toFixed(1)}px`;
        if (node.dataset.size !== size) {
          node.dataset.size = size;
          [node.style.width, node.style.height] = size.split(" ");
        }
        place(node, `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`, "");
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [apiRef, cursorStore]);

  const keep = (nodes, key) => (node) => { if (node) nodes.current.set(key, node); else nodes.current.delete(key); };
  return (
    <>
      <div className="collaboration-selection-layer" aria-hidden="true">
        {boxes.map(({ key, person, named }) => (
          <div key={key} ref={keep(boxNodes, key)} className="collaboration-remote-selection" style={{ display: "none", "--presence-color": person.color }}>
            {named && <span>{person.displayName}</span>}
          </div>
        ))}
      </div>
      <div className="collaboration-cursor-layer" aria-hidden="true">
        {others.map((person) => (
          <div key={person.participantId} ref={keep(cursorNodes, person.participantId)} className="collaboration-remote-cursor" style={{ display: "none", "--presence-color": person.color }}>
            <svg width="18" height="22" viewBox="0 0 18 22" fill="none">
              <path d="M2 1 16 12.5 10.1 13.8 13.3 20 10.8 21 7.6 14.7 3.4 18.3 2 1Z" fill="var(--presence-color)" stroke="white" strokeWidth="1.2" />
            </svg>
            <span>{person.displayName}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function place(node, transform, display) {
  if (node.style.display !== display) node.style.display = display;
  if (transform && node.style.transform !== transform) node.style.transform = transform;
}
