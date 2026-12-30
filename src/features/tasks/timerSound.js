/** Two soft notes when a Pomodoro or its break is over. Made here, so there is no sound file to load. */
let context = null;

/**
 * A browser gives sound only after a click or a key. Called when the timer starts, which is one; after a reload, with the
 * timer still running, the next click or key counts.
 */
export function readySound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    context ||= new Audio();
    if (context.state !== "suspended") return;
    const wake = () => { stop(); context.resume().catch(() => {}); };
    const stop = () => ["pointerdown", "keydown"].forEach((name) => window.removeEventListener(name, wake, true));
    ["pointerdown", "keydown"].forEach((name) => window.addEventListener(name, wake, true));
    context.resume().then(stop, () => {});
  } catch { /* no sound on this device: the message is still shown */ }
}

/** @param {boolean} rising up when work is over, down when the break is. */
export function playChime(rising = true) {
  if (context?.state !== "running") return;
  (rising ? [660, 880] : [880, 660]).forEach((pitch, index) => {
    const at = context.currentTime + index * 0.22, note = context.createOscillator(), volume = context.createGain();
    note.frequency.value = pitch;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.7);
    note.connect(volume).connect(context.destination);
    note.start(at);
    note.stop(at + 0.75);
  });
}
