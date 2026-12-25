import { useId } from "react";
import { WORDS } from "../../math/corpus.js";

export default function WordSelect({ label, value, onChange }) {
  const id = useId();
  return <div className="nl-field"><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={(event) => onChange(event.target.value)}>{WORDS.map((word) => <option key={word} value={word}>{word}</option>)}</select></div>;
}
