import { useEffect, useMemo, useRef, useState } from "react";
import { registerServiceWorker } from "../../pwa/registerServiceWorker.js";
import { fetchEraserCatalog, loadStoredEraserCatalog, storeEraserCatalog } from "../../eraserLibrary";
import { logger } from "../../logging/logger";
import { networkingResourceDefinitions } from "../../networkingResourceDefinitions.js";
import { catalogKey } from "./catalog/iconCatalog.js";
import { networkingIconSvg } from "../networking/networkingIconArtwork.js";

const storedList = (key) => {
  try { const saved = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(saved) ? saved : []; }
  catch { return []; }
};

/** What the icon library keeps between openings: the search, saved and recent icons, and the downloaded Eraser list. */
export function useIconCatalog() {
  const networkingIcons = useMemo(() => networkingResourceDefinitions.map((definition) => ({ id: definition.iconId, name: definition.displayName, subtitle: "Networking resource · editable metadata", category: "Networking", source: "networking", src: `data:image/svg+xml,${encodeURIComponent(networkingIconSvg(definition.resourceType))}` })), []);
  const [search, setSearch] = useState("");
  const [eraserCatalog, setEraserCatalog] = useState([]);
  const [favorites, setFavorites] = useState(() => storedList("diagram-app-favorites"));
  const [recentIcons, setRecentIcons] = useState(() => storedList("diagram-app-recent-icons"));
  const searchRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem("diagram-app-favorites", JSON.stringify(favorites)); } catch {}
  }, [favorites]);
  useEffect(() => {
    try { localStorage.setItem("diagram-app-recent-icons", JSON.stringify(recentIcons)); } catch {}
  }, [recentIcons]);

  useEffect(() => {
    registerServiceWorker({ log: (error) => logger.warn("Service worker registration failed", { category: "ui", operation: "service-worker", errorMessage: error?.message }) });
    const stored = loadStoredEraserCatalog();
    if (stored.length) setEraserCatalog(stored);
    const controller = new AbortController();
    fetchEraserCatalog(controller.signal).then((icons) => {
      if (controller.signal.aborted) return;
      setEraserCatalog(icons);
      storeEraserCatalog(icons);
    }).catch((error) => {
      if (controller.signal.aborted || error?.name === "AbortError") return;
      logger.warn("Eraser catalog load failed", { category: "api", operation: "eraser-catalog", errorMessage: error?.message });
    });
    return () => controller.abort();
  }, []);

  const isFavorite = (icon) => favorites.some((item) => catalogKey(item) === catalogKey(icon));
  const toggleFavorite = (icon) => setFavorites((current) => {
    const key = catalogKey(icon);
    return current.some((item) => catalogKey(item) === key) ? current.filter((item) => catalogKey(item) !== key) : [icon, ...current];
  });
  const markRecentlyUsed = (icon) => setRecentIcons((current) => {
    const key = catalogKey(icon);
    return [icon, ...current.filter((item) => catalogKey(item) !== key)].slice(0, 18);
  });

  return { search, setSearch, searchRef, eraserCatalog, networkingIcons, favorites, recentIcons, isFavorite, toggleFavorite, markRecentlyUsed };
}
