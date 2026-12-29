const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/**
 * The views at the top of a studio's left side: `tabs` is `[{ id, label }]`. `checks` (`{ count, severity }`) stands at
 * the right and says whether something is wrong; it opens the "validation" view.
 */
export default function StudioTabs({ label, tabs, checks = null, active, disabled = false, onSelect }) {
  const tab = (id, content, extra = {}) => <button type="button" role="tab" key={id} aria-selected={active === id} disabled={disabled && active !== id} onClick={() => onSelect(id)} {...extra}>{content}</button>;
  return (
    <div className="devops-tabs" role="tablist" aria-label={label}>
      {tabs.map((item) => tab(item.id, item.label, { id: item.domId }))}
      {checks && tab("validation", <>
        <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={checks.count ? "M8 2 1.500 13.500h13zM8 6.500v3M8 11.600v.1" : "m3 8.500 3.200 3.200L13 4.800"} /></svg>
        {checks.count ? plural(checks.count, "problem") : "No problems found"}
      </>, { className: `devops-checks is-${checks.severity}`, title: "What was checked" })}
    </div>
  );
}
