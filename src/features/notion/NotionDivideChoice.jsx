import { useEffect, useMemo, useState } from "react";
import { renderAreaSvg, svgToPngBlob } from "../links/diagramPicture.js";
import { mapArea } from "./canvasCuts.js";

/** "This canvas is big": one picture, or small numbered ones whose words can be read on the page. */
export default function NotionDivideChoice({ division, outside, withoutDrawing, onChoose, onAdjust }) {
  const { source, cuts, small } = division;
  const area = useMemo(() => mapArea(cuts, source.elements), [cuts, source]);
  const [picture, setPicture] = useState("");
  const { x, y, w, h } = area;
  useEffect(() => {
    let url = "", over = false;
    (async () => {
      const svg = await renderAreaSvg(source.tab, { x, y, w, h }).catch(() => "");
      const blob = svg && !over ? await svgToPngBlob(svg, Math.min(1, 560 / Math.max(w, h))) : null;
      if (blob && !over) { url = URL.createObjectURL(blob); setPicture(url); }
    })();
    return () => { over = true; if (url) URL.revokeObjectURL(url); };
  }, [source, x, y, w, h]);

  const percent = (part, all) => `${(100 * part) / all}%`;
  const card = (isSmall, label, note, marks) => (
    <label className={`nsv-way${small === isSmall ? " is-selected" : ""}`}>
      <input type="radio" name="nsv-divide" checked={small === isSmall} onChange={() => onChoose(isSmall)} />
      <span className="nsv-way-picture"><span className="nsv-way-sheet" style={{ aspectRatio: `${w} / ${h}`, ...(w / h > 1.7 ? { width: "100%" } : { height: "100%" }) }}>
        {picture && <img src={picture} alt="" />}{marks}
      </span></span>
      <strong>{label}</strong><small>{note}</small>
    </label>
  );
  return (
    <section className="nsv-field">
      <h3 className="nsv-label" id="nsv-divide-label">This canvas is big. Save it as</h3>
      <div className="nsv-ways" role="radiogroup" aria-labelledby="nsv-divide-label">
        {card(false, "One image", "Small text is hard to read")}
        {card(true, `${cuts.length} small ${cuts.length === 1 ? "image" : "images"}`,
          <>Text stays sharp{onAdjust && <> · <button type="button" className="nsv-switch" onClick={(event) => { event.preventDefault(); onAdjust(); }}>Adjust</button></>}</>,
          cuts.map((cut, i) => <i key={cut.id} style={{ left: percent(cut.x - x, w), top: percent(cut.y - y, h), width: percent(cut.w, w), height: percent(cut.h, h) }}><b>{i + 1}</b></i>))}
      </div>
      {small && outside > 0 && <p className="nsv-hint" role="status">{outside} {outside === 1 ? "thing is" : "things are"} outside the rectangles, so only on the map.</p>}
      {small && withoutDrawing && <p className="nsv-hint" role="status">This drawing is too big to travel with the page, so it opens again only as images.</p>}
    </section>
  );
}
