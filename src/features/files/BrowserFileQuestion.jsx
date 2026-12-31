import { useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { registerFileQuestion } from "./browserFileMatch.js";

/** Mounted once. Asks what to do when a save would replace another version of the file, in this browser or on disk. */
export default function BrowserFileQuestion({ isDarkTheme }) {
  const [question, setQuestion] = useState(null); // { name, wording, answer }
  useEffect(() => registerFileQuestion((name, wording = {}) => new Promise((resolve) => {
    setQuestion({ name, wording, answer: (choice) => { setQuestion(null); resolve(choice); } });
  })), []);
  useLayoutEffect(() => (question ? closeOnEscape(() => question.answer("")) : undefined), [question]);
  if (!question) return null;
  return createPortal(
    <div className={`canvas-tab-close-backdrop${isDarkTheme ? " theme-dark" : ""}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) question.answer(""); }}>
      <section className="canvas-tab-close-dialog" role="alertdialog" aria-modal="true" aria-labelledby="browser-file-question-title" aria-describedby="browser-file-question-text">
        <button type="button" className="canvas-tab-close-dismiss" aria-label="Cancel" onClick={() => question.answer("")}>×</button>
        <h2 id="browser-file-question-title" title={question.name}>Replace {question.name}?</h2>
        <p id="browser-file-question-text">{question.wording.text || "This browser has another version of it."}</p>
        <div className="canvas-tab-close-choices">
          <button type="button" className="canvas-tab-close-choice" autoFocus={!question.wording.text} onClick={() => question.answer("replace")}>{question.wording.replace || "Replace the old one"}</button>
          <button type="button" className="canvas-tab-close-choice" autoFocus={Boolean(question.wording.text)} onClick={() => question.answer("both")}>{question.wording.both || "Keep both"}</button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
