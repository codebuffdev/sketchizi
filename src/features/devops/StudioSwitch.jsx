import { DEVOPS_STUDIOS } from "./devopsStudio.js";
import "@fontsource-variable/fira-code";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./devops-studio.css";

/** The Docker Compose | Kubernetes | SQL | Terraform switch at the top of every studio. */
export default function StudioSwitch({ active, onSwitch, disabled = false }) {
  return (
    <div className="devops-switch" role="group" aria-label="DevOps Studio">
      {DEVOPS_STUDIOS.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={id === active} disabled={disabled || !onSwitch} onClick={() => { if (id !== active) onSwitch(id); }}>{label}</button>
      ))}
    </div>
  );
}
