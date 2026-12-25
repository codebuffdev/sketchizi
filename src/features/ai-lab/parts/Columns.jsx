/** The three parts of a section. The experiment comes first in the page, so on a phone it is on top. */
export default function Columns({ settings, stage, side, lit }) {
  return (
    <>
      <div className={`ai-card ai-stage${lit === "stage" ? " is-lit" : ""}`} role="group" aria-label="Experiment">{stage}</div>
      <div className={`ai-card ai-settings${lit === "settings" ? " is-lit" : ""}`} role="group" aria-label="Settings">{settings}</div>
      {side}
    </>
  );
}
export const Code = ({ children }) => <pre className="ai-code nl-mono" tabIndex={0} aria-label="Code">{children}</pre>;
export const Numbers = ({ lines }) => <pre className="ai-numbers nl-mono" tabIndex={0} aria-label="Numbers">{lines.join("\n")}</pre>;
