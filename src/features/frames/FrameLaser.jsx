import { useEffect, useRef } from "react";

const TRAIL_MS = 380;
const COLOR = "239, 68, 68";

/** A red dot that follows the pointer over the slide and leaves a short fading trail. Draws nothing on the canvas itself. */
export default function FrameLaser() {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!context) return undefined;
    let raf = 0;
    let points = [];
    let dot = null;
    const resize = () => {
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.round(window.innerWidth * scale);
      canvas.height = Math.round(window.innerHeight * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      wake();
    };
    const draw = () => {
      raf = 0;
      const now = performance.now();
      points = points.filter((point) => now - point.at < TRAIL_MS);
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
      context.lineCap = "butt"; // round ends would overlap and show as beads
      for (let i = 1; i < points.length; i += 1) {
        const life = 1 - (now - points[i].at) / TRAIL_MS;
        context.strokeStyle = `rgba(${COLOR}, ${life * 0.75})`;
        context.lineWidth = 1 + life * 5;
        context.beginPath();
        context.moveTo(points[i - 1].x, points[i - 1].y);
        context.lineTo(points[i].x, points[i].y);
        context.stroke();
      }
      if (dot) {
        const glow = context.createRadialGradient(dot.x, dot.y, 2, dot.x, dot.y, 14);
        glow.addColorStop(0, `rgba(${COLOR}, 0.55)`);
        glow.addColorStop(1, `rgba(${COLOR}, 0)`);
        context.fillStyle = glow;
        context.beginPath(); context.arc(dot.x, dot.y, 14, 0, Math.PI * 2); context.fill();
        context.fillStyle = `rgb(${COLOR})`;
        context.beginPath(); context.arc(dot.x, dot.y, 5, 0, Math.PI * 2); context.fill();
      }
      if (points.length) wake(); // nothing runs while the pointer rests
    };
    function wake() { if (!raf) raf = requestAnimationFrame(draw); }
    const move = (event) => {
      dot = { x: event.clientX, y: event.clientY };
      points.push({ ...dot, at: performance.now() });
      wake();
    };
    const leave = () => { dot = null; wake(); };
    const up = (event) => { if (event.pointerType !== "mouse") leave(); };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);
  return <canvas ref={canvasRef} className="sk-frame-laser" data-testid="frame-laser" aria-hidden="true" />;
}
