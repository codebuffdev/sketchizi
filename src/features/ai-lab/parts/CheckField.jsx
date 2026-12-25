export default function CheckField({ label, checked, onChange }) {
  return <label className="ai-check"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />{label}</label>;
}
