import { useState } from "react";
import { Choice, Fold } from "../../network-lab/NetworkFields.jsx";

function Question({ question, given, again, onAgain, onAnswer, onShow }) {
  const open = !given || again;
  return (
    <div className={`ai-question${open ? "" : given.correct ? " is-right" : " is-wrong"}`}>
      <p className="ai-ask">{question.ask}</p>
      <div className="ai-options" role="group" aria-label={question.ask}>
        {question.options.map((option, index) => {
          const chosen = !open && given.choice === index, right = !open && index === question.correct;
          return <button key={option} type="button" disabled={!open} className={`${chosen ? "is-chosen" : ""}${right ? " is-answer" : ""}`} onClick={() => onAnswer(index)}>{option}{right && <b> ✓<span className="ai-only-read"> right answer</span></b>}{chosen && !right && <b> ✗<span className="ai-only-read"> your answer</span></b>}</button>;
        })}
      </div>
      <div role="status">{!open && <p className="ai-why"><strong>{given.correct ? "Right. " : "Not quite. "}</strong>{question.why}</p>}</div>
      {!open && <div className="nl-row">{question.show && <button type="button" className="nl-btn" onClick={() => onShow(question)}>Show me</button>}{!given.correct && <button type="button" className="nl-btn" onClick={onAgain}>Try again</button>}</div>}
    </div>
  );
}

/** The right column: predictions, the explanation at three depths, challenges and notes. */
export default function SidePanel({ chapter, section, work, depth, explain, onDepth, onAnswer, onShow, onSection, onChallenge, onNotes, isLit }) {
  const [again, setAgain] = useState(null);
  const given = (id) => work.answers.find((item) => item.id === id), solved = (id) => work.challenges.find((item) => item.id === id);
  const questions = chapter.questions.filter((item) => item.section === section), wrong = chapter.questions.filter((item) => given(item.id) && !given(item.id).correct);
  const challenge = chapter.challenges.find((item) => item.section === section), rest = chapter.challenges.filter((item) => item !== challenge), done = challenge && solved(challenge.id);
  return (
    <aside className={`ai-card ai-side${isLit ? " is-lit" : ""}`} aria-label="Explanation">
      {questions.length > 0 && <section className="nl-section"><header><h3>Predict first</h3></header>{questions.map((question) => <Question key={question.id} question={question} given={given(question.id)} again={again === question.id} onAgain={() => setAgain(question.id)} onAnswer={(choice) => { setAgain(null); onAnswer(question.id, choice); }} onShow={onShow} />)}</section>}
      <section className="nl-section ai-explain">
        <header><h3>What is going on</h3></header>
        <Choice label="Depth of the explanation" value={depth} options={[["plain", "Plain words"], ["numbers", "Numbers"], ["code", "Code"]]} onChange={onDepth} />
        {explain[depth]}
      </section>
      <section className="nl-section">
        <header><h3>Challenges</h3><small>{chapter.challenges.filter((item) => solved(item.id)?.done).length} of {chapter.challenges.length} solved</small></header>
        {challenge && <div className={`ai-challenge${done?.done ? " is-done" : ""}`}><strong>{done?.done ? "✓ " : ""}{challenge.title}</strong><p>{challenge.say}</p><p role="status" className="ai-solved">{done?.done ? `Solved.${done.best === null ? "" : ` Your best: ${done.best} weights and biases.`}` : ""}</p><button type="button" className="nl-btn" onClick={() => onChallenge(challenge)}>{done?.done ? "Do it again" : "Set it up"}</button></div>}
        <ul className="ai-links">{rest.map((item) => <li key={item.id}><button type="button" className="nl-link" onClick={() => onSection(item.section)}>{solved(item.id)?.done ? "✓ " : ""}{item.title}<small> in {chapter.sections.find(({ id }) => id === item.section).title}</small></button></li>)}</ul>
      </section>
      {wrong.length > 0 && <Fold title="To try again" note={`${wrong.length} ${wrong.length === 1 ? "prediction" : "predictions"}`}><ul className="ai-links">{wrong.map((item) => <li key={item.id}><button type="button" className="nl-link" onClick={() => { onSection(item.section); setAgain(item.id); }}>{item.ask}</button></li>)}</ul></Fold>}
      <section className="nl-section"><header><h3><label htmlFor="ai-notes">My notes</label></h3></header><textarea id="ai-notes" rows={5} maxLength={50000} value={work.notes} placeholder="What did you find out?" onChange={(event) => onNotes(event.target.value)} /><p className="nl-hint">Saved with this tab.</p></section>
    </aside>
  );
}
