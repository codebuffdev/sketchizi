// Generates a realistic heavy scene for the canvas performance harness (node, ESM). Not part of the app.
import { newElement, newFreeDrawElement, newArrowElement } from "@excalidraw/element";
import { makeBinding } from "../../src/features/canvas/connectorBinding.js";
import { writeFileSync } from "node:fs";

const [rects = 1200, strokes = 600, arrows = 300, out = "/tmp/perf/scene.json"] = process.argv.slice(2);
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const base = { strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid",
  roughness: 1, opacity: 100, roundness: null, locked: false, frameId: null };
const els = [];
const shapes = [];
const cols = 40;
for (let i = 0; i < +rects; i++) {
  const type = ["rectangle", "ellipse", "diamond"][i % 3];
  const el = newElement({ ...base, type, x: (i % cols) * 180, y: Math.floor(i / cols) * 140, width: 120, height: 80,
    roundness: type === "rectangle" ? { type: 3 } : null, backgroundColor: i % 5 === 0 ? "#a5d8ff" : "transparent" });
  els.push(el); shapes.push(el);
}
for (let i = 0; i < +strokes; i++) {
  const ox = rand() * cols * 180; const oy = rand() * (rects / cols) * 140;
  const pts = []; let x = 0; let y = 0;
  for (let k = 0; k < 160; k++) { x += 2 + rand() * 2; y += Math.sin(k / 9) * 3; pts.push([x, y]); }
  els.push(newFreeDrawElement({ ...base, type: "freedraw", x: ox, y: oy, points: pts, simulatePressure: true, pressures: [] }));
}
for (let i = 0; i < +arrows; i++) {
  const a = shapes[(i * 2) % shapes.length]; const b = shapes[(i * 2 + 1) % shapes.length];
  const sb = makeBinding({ shapeId: a.id, side: "right", normalizedOffset: { x: 1, y: 0.5 } });
  const eb = makeBinding({ shapeId: b.id, side: "left", normalizedOffset: { x: 0, y: 0.5 } });
  const sx = a.x + a.width; const sy = a.y + a.height / 2; const ex = b.x; const ey = b.y + b.height / 2;
  const arrow = newArrowElement({ ...base, type: "arrow", x: sx, y: sy, points: [[0, 0], [ex - sx, ey - sy]],
    startArrowhead: null, endArrowhead: "arrow" });
  Object.assign(arrow, { startBinding: sb, endBinding: eb });
  a.boundElements = [...(a.boundElements || []), { id: arrow.id, type: "arrow" }];
  b.boundElements = [...(b.boundElements || []), { id: arrow.id, type: "arrow" }];
  els.push(arrow);
}
writeFileSync(out, JSON.stringify(els));
console.log(`scene: ${els.length} elements -> ${out}`);
