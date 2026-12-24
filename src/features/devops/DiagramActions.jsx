import AddToTab from "./AddToTab.jsx";

/**
 * The buttons that turn the text into a diagram, saying where it will go: a tab of its own, or one of the open canvas tabs
 * (see AddToTab). `onCreate` gets "tab" or the id of the chosen tab. `blankStart` is the welcome screen, where a diagram
 * opens on the empty canvas behind it.
 */
export default function DiagramActions({ prefix, tabs, blankStart = false, disabled = false, onCreate }) {
  return (
    <>
      <AddToTab tabs={tabs} className={`${prefix}-secondary`} disabled={disabled} onPick={onCreate} />
      <button type="button" className={`${prefix}-primary`} disabled={disabled} onClick={() => onCreate("tab")}
        title={blankStart ? "Open the diagram on a canvas" : "Open the diagram in a new tab; your other tabs stay as they are"}>
        {blankStart ? "Open as diagram" : "Open in new tab"}
      </button>
    </>
  );
}
