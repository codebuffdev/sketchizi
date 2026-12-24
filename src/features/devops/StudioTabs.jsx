/** The views at the top of a studio's left side: `tabs` is `[{ id, label, count, tone }]`, `tone` colours the count. */
export default function StudioTabs({ label, tabs, active, disabled = false, onSelect }) {
  return (
    <div className="devops-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button type="button" role="tab" key={tab.id} id={tab.domId} aria-selected={active === tab.id} disabled={disabled && active !== tab.id} onClick={() => onSelect(tab.id)}>
          {tab.label}{tab.count != null && <span className={tab.tone ? `is-${tab.tone}` : ""}>{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
