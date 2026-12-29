import { EXAMPLES } from "./networkExamples.js";
import { H, W } from "./networkGeometry.js";
import NetIcon from "./NetworkIcons.jsx";

const drawn = new Map();
/** An example as a tiny drawing: one box per machine, in the color of its kind. */
export function NetworkPreview({ example }) {
  if (!drawn.has(example.id)) {
    const { devices, links } = example.make(), at = new Map(devices.map((device) => [device.id, device]));
    const xs = devices.map((device) => device.x), ys = devices.map((device) => device.y), left = Math.min(...xs) - 4, top = Math.min(...ys) - 4;
    drawn.set(example.id, {
      box: `${left} ${top} ${Math.max(...xs) + W + 4 - left} ${Math.max(...ys) + H + 4 - top}`, devices,
      lines: links.map((link) => { const a = at.get(link.a.device), b = at.get(link.b.device); return { id: link.id, x1: a.x + W / 2, y1: a.y + H / 2, x2: b.x + W / 2, y2: b.y + H / 2 }; }),
    });
  }
  const { box, devices, lines } = drawn.get(example.id);
  return <svg className="nl-preview" viewBox={box} aria-hidden="true">{lines.map(({ id, ...line }) => <line key={id} {...line} />)}{devices.map((device) => <rect key={device.id} className={`is-${device.kind}`} x={device.x + 14} y={device.y} width={W - 28} height={H} rx="16" />)}</svg>;
}

/** Shown on an empty Network tab. Only the cards take clicks, so machines can be dropped between them. */
export default function NetworkStart({ onBlank, onOpen }) {
  const card = (key, art, title, text, onClick) => <button key={key} type="button" className="nl-start-card ob-start-card" onClick={onClick}><span className="nl-start-art">{art}</span><strong>{title}</strong><small>{text}</small></button>;
  return (
    <section className="nl-startscreen ob-start" aria-labelledby="nl-start-title">
      <h2 id="nl-start-title">What are you building?</h2>
      <div className="nl-start-cards ob-start-cards">
        {card("blank", <NetIcon name="plus" size={34} />, "Blank", "Start from an empty board", onBlank)}
        {EXAMPLES.map((example) => card(example.id, <NetworkPreview example={example} />, example.name, example.about, () => onOpen(example)))}
      </div>
      <p className="ob-start-hint">Or place a machine from the bar below and begin. These cards leave as soon as you do.</p>
    </section>
  );
}
