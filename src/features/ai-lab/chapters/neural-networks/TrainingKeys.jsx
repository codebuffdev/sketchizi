import NetIcon from "../../../network-lab/NetworkIcons.jsx";

/** Play, one step and start again. The network is the same one in the Network and the Training section. */
export default function TrainingKeys({ training }) {
  const { playing, picture, error } = training;
  return (
    <div className="ai-keys">
      <button type="button" className="nl-btn is-main" disabled={picture.done} onClick={playing ? training.pause : training.play}><NetIcon name={playing ? "pause" : "play"} size={14} />{playing ? "Pause" : "Play"}</button>
      <button type="button" className="nl-btn" disabled={picture.done} onClick={training.step}>One step</button>
      <button type="button" className="nl-btn" disabled={!picture.step && !playing} onClick={training.reset}>Reset</button>
      <span className="ai-steps">step {picture.step}</span>
      {error && <p className="nl-error" role="alert">{error}</p>}
      {!error && picture.done && !picture.broken && <p className="nl-hint">This is as far as the lab trains. Press Reset to start again.</p>}
    </div>
  );
}
