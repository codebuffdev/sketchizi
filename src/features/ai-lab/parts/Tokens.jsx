/** A row of tokens. Spaces and line ends are drawn, so that nothing is invisible. */
const drawn = (text) => text.replaceAll(" ", "␣").replaceAll("\n", "↵").replaceAll("\t", "⇥");
const MOST = 400;
export default function Tokens({ items, label, ids = true, lit = null }) {
  const shown = items.slice(0, MOST);
  return (
    <div className="ai-tokens" role="group" aria-label={label}>
      <ol>{shown.map((item, index) => <li key={index} className={`${item.known === false ? "is-unknown" : ""}${lit !== null && item.id === lit ? " is-lit" : ""}`}><b>{drawn(item.text)}</b>{ids && <small>{item.known === false ? "unknown" : item.id}</small>}</li>)}</ol>
      {items.length > MOST && <p className="nl-hint">and {items.length - MOST} more</p>}
      {!items.length && <p className="nl-hint">There is no text yet.</p>}
    </div>
  );
}
