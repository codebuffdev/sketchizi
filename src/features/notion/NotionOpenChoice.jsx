import { useEffect, useRef, useState } from "react";
import NotionSavePanel from "./NotionSavePanel.jsx";
import { parseDrawing } from "../../fileSystem.js";
import { renderTabSvg, svgToPngBlob } from "../links/diagramPicture.js";
import { svgSize } from "../links/embedToCanvas.js";
import { notionClient } from "./notionClient.js";
import { readDrawing } from "./pngDrawing.js";

/**
 * A page that holds a canvas saved in small images opens in one of two ways: as the one canvas it was, or as a notebook
 * with the images one after another. The drawing travels in the page's first image, the map.
 */
export default function NotionOpenChoice({ title, map, isDarkTheme, onCanvas, onImages, onClose }) {
  const [way, setWay] = useState("canvas");
  const [drawing, setDrawing] = useState(null);
  const [problem, setProblem] = useState("");
  const [pictures, setPictures] = useState({ map: "", canvas: "" });
  const urls = useRef([]);
  useEffect(() => {
    const controller = new AbortController();
    const show = (blob) => { const url = URL.createObjectURL(blob); urls.current.push(url); return url; };
    (async () => {
      try {
        const blob = await notionClient.livePicture(map.blockId, controller.signal);
        if (controller.signal.aborted) return;
        setPictures((now) => ({ ...now, map: show(blob) }));
        const text = await readDrawing(new Uint8Array(await blob.arrayBuffer()));
        if (!text) throw new Error("This page holds only the images, not the drawing itself.");
        const scene = parseDrawing(text);
        if (!scene.elements.length) throw new Error("The drawing in this page is empty.");
        if (controller.signal.aborted) return;
        setDrawing(scene);
        const svg = await renderTabSvg({ snapshot: { ...scene, appState: { ...scene.appState, theme: isDarkTheme ? "dark" : "light" } } });
        const thumb = svg && await svgToPngBlob(svg, Math.min(1, 640 / Math.max(1, svgSize(svg).width)));
        if (thumb && !controller.signal.aborted) setPictures((now) => ({ ...now, canvas: show(thumb) }));
      } catch (error) {
        if (controller.signal.aborted || error?.name === "AbortError") return;
        setProblem(error?.name === "NotionApiError" || error?.constructor === Error ? error.message : "The drawing in this page could not be read.");
        setWay("images");
      }
    })();
    return () => { controller.abort(); urls.current.forEach((url) => URL.revokeObjectURL(url)); urls.current = []; };
  }, [map.blockId]); // eslint-disable-line react-hooks/exhaustive-deps -- the theme only colours the preview

  const waiting = way === "canvas" && !drawing;
  const open = () => { if (way === "images") onImages(); else if (drawing) onCanvas(drawing); };
  const card = (id, label, note, picture, disabled = false) => (
    <label className={`nsv-way${way === id ? " is-selected" : ""}${disabled ? " is-disabled" : ""}`}>
      <input type="radio" name="nsv-open-as" value={id} checked={way === id} disabled={disabled} onChange={() => setWay(id)} />
      <span className="nsv-way-picture">{picture ? <img src={picture} alt="" /> : null}</span>
      <strong>{label}</strong><small>{note}</small>
    </label>
  );
  return (
    <NotionSavePanel title={title} subtitle={`This page holds a canvas saved as ${map.count} images`} isDarkTheme={isDarkTheme} onClose={onClose} centered labelId="notion-open-as"
      footer={<>
        <button type="button" className="nsv-btn" onClick={onClose}>Cancel</button><span className="nsv-spacer" />
        {waiting && <span className="nsv-spinner" role="status" aria-label="Reading the drawing…" />}
        <button type="button" className="nsv-btn nsv-btn-primary" onClick={open} disabled={waiting}>Open</button>
      </>}>
      <div className="nsv-ways" role="radiogroup" aria-label="Open as">
        {card("canvas", "One canvas", "The whole drawing, to edit", pictures.canvas || pictures.map, Boolean(problem))}
        {card("images", `${map.count} images`, "A notebook, one after another", pictures.map)}
      </div>
      {problem && <p className="nsv-hint" role="status">{problem} It opens as images.</p>}
    </NotionSavePanel>
  );
}
