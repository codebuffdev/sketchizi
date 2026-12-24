/**
 * The buttons that turn the YAML into a diagram, saying where it will go: a tab of its own, or the canvas that is open.
 * `canvas` is that canvas (`{ name, updates }`), null when the open tab is not for drawing; `updates` when it already
 * holds a diagram that would be replaced. `blankStart` is the welcome screen, where there is only an empty canvas.
 */
export default function DiagramActions({ prefix, canvas, blankStart = false, disabled = false, onCreate }) {
  return (
    <>
      {canvas && !blankStart && (
        <button type="button" className={`${prefix}-secondary devops-add-here`} disabled={disabled} onClick={() => onCreate("canvas")}
          title={canvas.updates ? `Replace the Kubernetes diagram on “${canvas.name}”` : `Put the diagram on “${canvas.name}”, beside what is already there`}>
          {canvas.updates ? "Update" : "Add to"} <span>{canvas.name}</span>
        </button>
      )}
      <button type="button" className={`${prefix}-primary`} disabled={disabled} onClick={() => onCreate("tab")}
        title={blankStart ? "Open the diagram on a canvas" : "Open the diagram in a new tab; your other tabs stay as they are"}>
        {blankStart ? "Open as diagram" : "Open in new tab"}
      </button>
    </>
  );
}
