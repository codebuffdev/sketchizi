import { BLUEPRINTS } from "./blueprints.js";
import BlueprintPreview from "./BlueprintPreview.jsx";

/** `cards`: from 768px up, where the start screens of all tabs look the same (one-bar.css). Shown on an empty System Design tab. Only the cards take clicks, so drawing on the canvas behind works as usual. */
export default function StartScreen({ cards = false, onBlank, onLoadBlueprint }) {
  const card = (key, preview, title, text, onClick) => (
    <button key={key} type="button" className={`sd-start-card${cards ? " ob-start-card" : ""}`} onClick={onClick}>
      <span className="sd-start-art">{preview}</span>
      <strong>{title}</strong>
      <small>{text}</small>
    </button>
  );
  return (
    <section className={`sd-start${cards ? " ob-start" : ""}`} aria-labelledby="sd-start-title">
      <h2 id="sd-start-title">What are you designing?</h2>
      <div className={`sd-start-cards${cards ? " ob-start-cards" : ""}`}>
        {card("blank", <svg width="28" height="28" viewBox="0 0 28 28" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M14 2v24M2 14h24" /></svg>,
          "Blank", "Start from an empty board", onBlank)}
        {BLUEPRINTS.map((blueprint) => card(blueprint.id, <BlueprintPreview blueprint={blueprint} />, blueprint.label, blueprint.description, () => onLoadBlueprint(blueprint.id)))}
      </div>
      {cards && <p className="ob-start-hint">Or pick a tool and begin. These cards leave as soon as you do.</p>}
    </section>
  );
}
