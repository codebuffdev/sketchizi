import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { registerFileQuestion } from "./browserFileMatch.js";

/** Mounted once. Asks what to do when this browser already has a file with the same name. */
export default function BrowserFileQuestion({ isDarkTheme }) {
  const [question, setQuestion] = useState(null); // { name, answer }
  useEffect(() => registerFileQuestion((name) => new Promise((resolve) => {
    setQuestion({ name, answer: (choice) => { setQuestion(null); resolve(choice); } });
  })), []);
  useLayoutEffect(() => (question ? closeOnEscape(() => question.answer("")) : undefined), [question]);
  if (!question) return null;
  return createPortal(
    <div className={`canvas-tab-close-backdrop${isDarkTheme ? " theme-dark" : ""}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) question.answer(""); }}>
      <section className="canvas-tab-close-dialog" role="alertdialog" aria-modal="true" aria-labelledby="browser-file-question-title" aria-describedby="browser-file-question-text">
        <button type="button" className="canvas-tab-close-dismiss" aria-label="Cancel" onClick={() => question.answer("")}>×</button>
        <h2 id="browser-file-question-title" title={question.name}>Replace {question.name}?</h2>
        <p id="browser-file-question-text">This browser has another version of it.</p>
        <div className="canvas-tab-close-choices">
          <button type="button" className="canvas-tab-close-choice" autoFocus onClick={() => question.answer("replace")}>Replace the old one</button>
          <button type="button" className="canvas-tab-close-choice" onClick={() => question.answer("both")}>Keep both</button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
