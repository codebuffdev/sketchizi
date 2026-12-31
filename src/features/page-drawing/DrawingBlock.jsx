import { useEffect, useRef, useState } from "react";
import { getLinkHost, subscribeLinkHost } from "../links/linkBridge.js";
import { parseEmbedCaption, parseEmbedCode, parseEmbedWidth, withEmbedCaption, withEmbedWidth } from "../links/embedPayload.js";
import { elementsOnSpot, parseSpot } from "./drawingSpots.js";
import { drawingSvg, drawingVersion } from "./drawingPicture.js";
import { DRAWING_PICTURE_EVENT } from "./drawingMiniature.js";
import DrawingSettings from "./DrawingSettings.jsx";
import "./page-drawing.css";

export const isDrawingCode = (code) => Boolean(parseSpot(parseEmbedCode(code).address));

const fit = (svg, width) => { if (svg) svg.style.cssText = `display:block;width:calc(min(100%, ${parseFloat(svg.getAttribute("width")) || 600}px) * ${width / 100});height:auto;margin:0 auto`; };

/** A drawing in the text of a page: its picture, and a way back into it. */
export default function DrawingBlock({ block, ops, theme, handle }) {
  const { address } = parseEmbedCode(block.code), spot = parseSpot(address);
  const caption = parseEmbedCaption(block.code);
  const width = parseEmbedWidth(block.code);
  const pictureRef = useRef(null), holderRef = useRef(null);
  const [, refresh] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => subscribeLinkHost(() => refresh((count) => count + 1)), []);
  const drawings = getLinkHost()?.drawings;
  const scene = drawings?.scene() || { elements: [], files: {} };
  const own = elementsOnSpot(scene.elements, spot);
  const pictures = own.filter((element) => element.fileId && scene.files?.[element.fileId]).length; // an image can arrive later than its shape
  const version = `${theme}|${pictures}|${drawingVersion(own)}`;
  useEffect(() => {
    let current = true;
    drawingSvg(scene, spot, { dark: theme === "dark" }).then((svg) => {
      if (!current) return;
      setFailed(false);
      if (svg) { fit(svg, width); svg.setAttribute("aria-hidden", "true"); pictureRef.current?.replaceChildren(svg); }
      else pictureRef.current?.replaceChildren();
      pictureRef.current?.dispatchEvent(new Event(DRAWING_PICTURE_EVENT, { bubbles: true }));
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [version, address]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    fit(pictureRef.current?.querySelector("svg"), width);
    pictureRef.current?.dispatchEvent(new Event(DRAWING_PICTURE_EVENT, { bubbles: true }));
  }, [width]);
  const canEdit = Boolean(drawings?.canEdit);
  const open = () => { if (canEdit) drawings.open(spot); };

  return (
    <div ref={holderRef} className="mdb mdb-drawing" data-block-id={block.id} data-drawing={address} contentEditable={false} tabIndex={0} role="group"
      aria-label={`Drawing${caption ? `: ${caption}` : ""}`} onFocus={() => ops.focus(block.id)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); open(); }
        else if (event.key === "Backspace" || event.key === "Delete") { event.preventDefault(); event.stopPropagation(); ops.removeBlock(block); }
      }}>
      {handle}
      <div className="mdb-drawing-body" onDoubleClick={open}>
        <div ref={pictureRef} className="mdb-drawing-picture" />
        {!own.length && <div className="mdb-drawing-empty">{canEdit ? "Nothing drawn here yet." : "This drawing is empty."}</div>}
        {failed && own.length > 0 && <div className="mdb-drawing-empty">The drawing could not be shown.</div>}
        {canEdit && (
          <div className="mdb-drawing-actions" onDoubleClick={(event) => event.stopPropagation()}>
            {own.length > 0 && <DrawingSettings elements={own} files={scene.files} width={width} onWidth={(next) => ops.setCode(block.id, { code: withEmbedWidth(block.code, next) })} onShrink={() => drawings.shrink(spot)} />}
            <button type="button" onClick={open}>{own.length ? "Edit" : "Draw"}</button>
            <button type="button" className="is-icon" aria-label="Delete drawing" title="Delete drawing" onClick={() => ops.removeBlock(block)}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></svg>
            </button>
          </div>
        )}
      </div>
      <input className="mdb-image-caption mdb-drawing-caption" value={caption} placeholder="Add a caption" spellCheck aria-label="Drawing caption"
        onChange={(event) => ops.setCode(block.id, { code: withEmbedCaption(block.code, event.target.value) })}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Enter") { event.preventDefault(); ops.afterBlock(block); } else if (event.key === "Escape") { event.preventDefault(); holderRef.current?.focus(); }
        }} />
    </div>
  );
}
