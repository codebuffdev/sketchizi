import { useEffect, useRef } from "react";
import { DEVOPS_STUDIOS } from "./devopsStudio.js";
import "@fontsource-variable/fira-code";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./devops-studio.css";

/** The switch between the studios, Docker Compose | Kubernetes | …, at the top of every studio. */
export default function StudioSwitch({ active, onSwitch, disabled = false }) {
  // On a phone the names slide; the open one must be in sight.
  const ref = useRef(null);
  useEffect(() => {
    const pressed = ref.current?.querySelector('[aria-pressed="true"]');
    if (pressed) ref.current.scrollLeft = pressed.offsetLeft - ref.current.offsetLeft - (ref.current.clientWidth - pressed.offsetWidth) / 2;
  }, [active]);
  return (
    <div ref={ref} className="devops-switch" role="group" aria-label="Diagram from a file">
      {DEVOPS_STUDIOS.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={id === active} disabled={disabled || !onSwitch} onClick={() => { if (id !== active) onSwitch(id); }}>{label}</button>
      ))}
    </div>
  );
}
