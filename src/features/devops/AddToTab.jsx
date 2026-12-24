import StudioMenu from "./StudioMenu.jsx";

/**
 * Puts a diagram on one of the open tabs. `tabs` are the tabs that can take one (`{ id, name, active, updates }`, the open
 * one first); `updates` when the tab already holds a diagram that would be replaced. One tab is one button, more are a
 * list to choose from. `onPick(id)` gets the chosen tab.
 */
export default function AddToTab({ tabs = [], className = "", disabled = false, onPick }) {
  if (!tabs.length) return null;
  const about = (tab) => (tab.updates ? `Replace the Kubernetes diagram on “${tab.name}”` : `Put the diagram on “${tab.name}”, beside what is already there`);
  if (tabs.length === 1) {
    const [tab] = tabs;
    return <button type="button" className={`${className} devops-add-here`} disabled={disabled} onClick={() => onPick(tab.id)} title={about(tab)}>{tab.updates ? "Update" : "Add to"} <span>{tab.name}</span></button>;
  }

  const items = tabs.map((tab) => ({ id: tab.id, name: tab.name, note: tab.updates ? "Update" : tab.active ? "Open now" : "", title: about(tab) }));
  return <StudioMenu items={items} label="Add the diagram to" className={`${className} devops-add-here`} disabled={disabled} onPick={onPick} title="Put the diagram on one of your open tabs">Add to tab</StudioMenu>;
}
