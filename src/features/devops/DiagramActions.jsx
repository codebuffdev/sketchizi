import { useState } from "react";
import StudioMenu from "./StudioMenu.jsx";

const NEW_TAB = "tab";

/**
 * Turns the text into a diagram: a list to choose where it goes, a new tab or one of the open ones, and one button that
 * names that place and does it. `tabs` are the open tabs that can take a diagram (`{ id, name, active, updates }`);
 * `updates` when a tab already holds one that would be replaced. `newTabWords` is what the button says for a new tab.
 * `onCreate` gets "tab" or the id of the chosen tab.
 */
export default function DiagramActions({ prefix = "", secondary = `${prefix}-secondary`, primary = `${prefix}-primary`, tabs = [], blankStart = false, newTabWords = blankStart ? "Open as diagram" : "Open in new tab", verb = "Open in", disabled = false, onCreate }) {
  const [chosen, setChosen] = useState(NEW_TAB);
  const tab = tabs.find((item) => item.id === chosen); // none any more when it was closed: a new tab then
  const about = (item) => (item.updates ? `Replace the Kubernetes diagram on “${item.name}”` : `Put the diagram on “${item.name}”, beside what is already there`);
  const items = [
    { id: NEW_TAB, name: "New tab", checked: !tab, title: "Your open tabs stay as they are" },
    ...tabs.map((item) => ({ id: item.id, name: item.name, checked: item === tab, note: item.updates ? "Update" : item.active ? "Open now" : "", title: about(item) })),
  ];
  return (
    <>
      {tabs.length > 0 && <StudioMenu items={items} label="Add the diagram to" className={`${secondary} devops-add-here`} disabled={disabled} onPick={setChosen} title="Choose where the diagram goes">Add to tab</StudioMenu>}
      <button type="button" className={`${primary} devops-open-diagram`} disabled={disabled} onClick={() => onCreate(tab ? tab.id : NEW_TAB)}
        title={tab ? about(tab) : blankStart ? "Open the diagram on a canvas" : "Open the diagram in a new tab; your other tabs stay as they are"}>
        {tab ? <>{tab.updates ? "Update" : verb} <span>{tab.name}</span></> : newTabWords}
      </button>
    </>
  );
}
