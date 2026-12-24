/**
 * Excalidraw's convertToExcalidrawElements, with the app's own text font. Text and labels that name no font would get
 * Excalidraw's default (Excalifont), which Sketchizi no longer offers. Use this one everywhere elements are created.
 */
import { convertToExcalidrawElements as convert } from "@excalidraw/excalidraw";
import { withAppFonts } from "./fontFamilyDefaults.js";

export const convertToExcalidrawElements = (skeletons, options) => convert(withAppFonts(skeletons), options);
