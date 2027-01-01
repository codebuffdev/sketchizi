const SIZE = 64, MIDDLE = SIZE / 2, GROUND = "#202124", TRACK = "#55585f", GOLD = "#e8b64c", GREEN = "#3fae7c";
let own = null; // { link, before } while the timer stands in for the app's icon

function draw(phase, part) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const pen = canvas.getContext("2d"), ring = (from, to, colour) => { pen.beginPath(); pen.arc(MIDDLE, MIDDLE, 25, from, to); pen.strokeStyle = colour; pen.lineWidth = 14; pen.stroke(); };
  const ended = phase === "over" || phase === "back", top = -Math.PI / 2;
  pen.beginPath(); pen.arc(MIDDLE, MIDDLE, MIDDLE, 0, Math.PI * 2); pen.fillStyle = ended ? GOLD : GROUND; pen.fill();
  if (!ended) { ring(0, Math.PI * 2, TRACK); ring(top, top + part * Math.PI * 2, phase === "break" ? GREEN : GOLD); }
  return canvas.toDataURL();
}

/** Puts a ring that fills up in place of the browser tab's icon; `null` puts the app's own icon back. */
export function showTabIcon(state) {
  if (!state) {
    if (own) { own.link.replaceWith(...own.before); own = null; }
    return;
  }
  if (!own) {
    const before = [...document.head.querySelectorAll("link[rel='icon'], link[rel='shortcut icon']")], link = document.createElement("link");
    link.rel = "icon";
    link.type = "image/png";
    if (before.length) before[0].before(link); else document.head.append(link);
    before.forEach((node) => node.remove());
    own = { link, before };
  }
  own.link.href = draw(state.phase, state.part);
}
