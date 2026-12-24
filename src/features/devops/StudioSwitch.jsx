import { DEVOPS_STUDIOS } from "./devopsStudio.js";
import StudioGlyph from "./StudioGlyph.jsx";
import StudioMenu from "./StudioMenu.jsx";
import "@fontsource-variable/fira-code";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./devops-studio.css";

/** The name of the open studio, at the top of it. The other studios are in its list, out of the way until asked for. */
export default function StudioSwitch({ active, onSwitch, disabled = false }) {
  const name = DEVOPS_STUDIOS.find(([id]) => id === active)[1];
  const others = DEVOPS_STUDIOS.filter(([id]) => id !== active).map(([id, label, file]) => ({ id, name: label, note: file, icon: <StudioGlyph studio={id} /> }));
  return (
    <StudioMenu items={others} label="Diagram from another file" className="devops-switch" disabled={disabled || !onSwitch} onPick={onSwitch} title="Make a diagram from another kind of file">
      <StudioGlyph studio={active} /><span>{name}</span>
    </StudioMenu>
  );
}
