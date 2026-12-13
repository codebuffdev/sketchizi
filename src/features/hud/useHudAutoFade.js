import { useEffect } from "react";
import { installHudAutoFade } from "./hudAutoFade.js";

/** Installs the auto-fade-while-drawing pointer tracker for the app's lifetime. */
export default function useHudAutoFade() {
  useEffect(() => installHudAutoFade(), []);
}
