import { PhoneCorners, PhoneRow, PhoneSheet, PhoneTiles, PhoneTools, useSheet } from "../../components/app/phone/phoneParts.jsx";
import { KINDS } from "./networkModel.js";
import { EXAMPLES } from "./networkExamples.js";
import NetIcon from "./NetworkIcons.jsx";
import { NetworkPreview } from "./NetworkStart.jsx";

/** The bars of a network on a phone: one row at the bottom edge, and sheets for everything behind it. */
export default function PhoneNetwork({ empty, starting, mode, onSelect, onCable, onTest, onPlace, onArea, onNote, onExample, tools, onUndo, onRedo, onFit }) {
  const [sheet, setSheet, close] = useSheet();
  const then = (run) => () => { close(); run(); };
  const testing = mode === "test";
  return <>
    {(!starting || onUndo || onRedo) && <PhoneCorners onUndo={onUndo} onRedo={onRedo} onFit={starting ? null : onFit} />}
    <PhoneTools label="Network tools" tools={[
      { id: "select", label: "Select", icon: "select", on: mode === "select", run: onSelect },
      { id: "cable", label: "Cable", icon: <NetIcon name="cable" size={23} />, on: mode === "cable", disabled: empty, run: onCable },
      { id: "add", label: "Add", icon: "plus", gold: empty, on: mode === "area" || undefined, sheet: true, run: () => setSheet("add") },
      { id: "test", label: testing ? "Stop" : "Test", name: testing ? "Stop" : "Test connection", icon: testing ? "stop" : "play", gold: !empty && !testing, on: testing, disabled: empty, run: onTest },
      { id: "more", label: "More", name: "More tools", icon: "dots", sheet: true, run: () => setSheet("more") },
    ]} />
    {sheet === "add" && (
      <PhoneSheet title="Add a machine" onClose={close}>
        <PhoneTiles label="Add a machine" items={Object.entries(KINDS).map(([kind, { label }]) => ({ id: kind, label, icon: <NetIcon name={kind} size={28} /> }))} onPick={(item) => { close(); onPlace(item.id); }} />
        <h3>To explain it</h3>
        <PhoneTiles label="To explain it" items={[{ id: "area", label: "Area", icon: "frame" }, { id: "note", label: "Note", icon: "sticky-note" }]} onPick={(item) => { close(); (item.id === "area" ? onArea : onNote)(); }} />
      </PhoneSheet>
    )}
    {sheet === "more" && (
      <PhoneSheet title="More" onClose={close}>
        {tools.map((tool, index) => (tool
          ? <PhoneRow key={tool.name} art={<NetIcon name={tool.icon} size={22} />} label={tool.name} hint={tool.on === undefined ? tool.count || undefined : tool.on ? "On" : "Off"} aria-pressed={tool.on} disabled={tool.disabled} onClick={then(tool.run)} />
          : <hr key={index} />))}
        <hr />
        <PhoneRow icon="templates" label="Examples" onClick={() => setSheet("examples")} />
      </PhoneSheet>
    )}
    {sheet === "examples" && (
      <PhoneSheet title="Examples" onClose={close}>
        {!empty && <p className="ph-note">An example takes the place of what is here. Undo brings it back.</p>}
        <div className="ph-kinds">{EXAMPLES.map((example) => <button key={example.id} type="button" className="ph-kind-card" onClick={then(() => onExample(example))}><span className="nl-start-art"><NetworkPreview example={example} /></span><span><strong>{example.name}</strong><small>{example.about}</small></span></button>)}</div>
      </PhoneSheet>
    )}
  </>;
}
