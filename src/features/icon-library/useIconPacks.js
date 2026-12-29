import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { kubernetesIcons } from "../../kubernetesArchitectureLibrary";
import { umlIcons } from "../../umlLibrary";
import { mindMapIcons } from "../../mindMapLibrary";
import { logger } from "../../logging/logger";
import { PALETTE_PRIMITIVES } from "../system-design/primitives.js";
import { sketchIcons } from "./sketch/sketchIconCatalog.js";
import { indexByKey, refreshStoredIcon } from "./catalog/iconCatalog.js";
import { buildPacks, eraserPack } from "./packs/iconPacks.js";
import { loadAllIconArt } from "./iconArt.js";
import { loadIconPacks } from "./packs/loadIconPacks.js";

const systemDesignIcons = PALETTE_PRIMITIVES.map((primitive) => ({
  id: primitive.kind,
  kind: primitive.kind,
  name: primitive.label,
  subtitle: primitive.subtitle,
  category: "System Design",
  sdCategory: primitive.category,
  source: "system-design",
  tags: [primitive.category, primitive.shortLabel, primitive.defaultProtocol],
  searchAliases: primitive.aliases || [],
  // The panel draws these itself; the empty picture keeps saved and recent entries in the shared shape.
  src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3C/svg%3E",
}));

const NO_ICONS = [];
const AZURE_AHEAD = 40;

/** The packs of the icon library. Nothing is downloaded or built until the library is opened for the first time. */
export function useIconPacks({ open, eraserCatalog, networkingIcons, favorites, recentIcons }) {
  const [started, setStarted] = useState(open);
  const [stored, setStored] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => { if (open) setStarted(true); }, [open]);
  const load = useCallback(() => {
    setFailed(false);
    return loadIconPacks().then(setStored).catch((error) => {
      logger.warn("Icon packs could not be loaded", { category: "ui", operation: "icon-packs", errorMessage: error?.message });
      setFailed(true);
    });
  }, []);
  useEffect(() => { if (started && !stored) load(); }, [started, stored, load]);

  const packs = useMemo(() => (started ? buildPacks({
    ...(stored || {}),
    kubernetes: kubernetesIcons,
    // Not before the stored packs: alone, the few extra icons of these packs would be shown and downloaded first.
    eraser: stored || failed ? eraserCatalog || NO_ICONS : NO_ICONS,
    uml: umlIcons,
    mindmaps: mindMapIcons,
    networking: networkingIcons,
    sketch: sketchIcons,
    systemDesign: systemDesignIcons,
  }) : {}), [started, stored, failed, eraserCatalog, networkingIcons]);

  // Once the library is open and shown, the rest is loaded while nothing else is happening.
  const azureRef = useRef(NO_ICONS);
  azureRef.current = packs.azure || NO_ICONS;
  useEffect(() => {
    if (!stored || !open || navigator.connection?.saveData) return undefined;
    const timer = setTimeout(() => {
      loadAllIconArt().then(() => azureRef.current.slice(0, AZURE_AHEAD).forEach((icon) => { new Image().src = icon.src; }));
    }, 600);
    return () => clearTimeout(timer);
  }, [stored, open]);

  // Saved and recent entries are stored copies: show today's version of the icon, or the copy when it is gone.
  const byKey = useMemo(() => (started ? indexByKey([
    (eraserCatalog || NO_ICONS).filter((icon) => !eraserPack(icon.iconName || icon.id) && !icon.id.startsWith("gcp-")).map((icon) => ({ ...icon, dark: true })),
    ...Object.values(packs),
  ]) : new Map()), [started, packs, eraserCatalog]);
  const saved = useMemo(() => (favorites || NO_ICONS).map((icon) => refreshStoredIcon(icon, byKey)), [favorites, byKey]);
  const recent = useMemo(() => (recentIcons || NO_ICONS).map((icon) => refreshStoredIcon(icon, byKey)), [recentIcons, byKey]);

  return { packs, saved, recent, loading: started && !stored && !failed, failed, retry: load };
}
