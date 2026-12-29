import { registerServiceWorker } from './pwa/registerServiceWorker.js';
import { logger } from "./logging/logger";
const CATALOG_URL = '/api/eraser-catalog';
const ICON_CACHE_NAME = 'sketchizi-eraser-icons-v4';
const CATALOG_STORAGE_KEY = 'sketchizi:eraser-catalog:v4';

export const eraserIconUrl = (name) => `/api/eraser-icon?name=${encodeURIComponent(name)}`;

function readableName(filename) {
  const base = filename.replace(/\.svg$/i, '').replace(/_48_(Light|Dark)$/i, '');
  return base.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function toIcons(names) {
  return [...new Set(names || [])]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
    .map((filename) => ({
      id: filename.replace(/\.svg$/i, ''),
      name: readableName(filename),
      subtitle: 'Eraser',
      category: 'Eraser Icons',
      src: eraserIconUrl(filename.endsWith('.svg') ? filename : `${filename}.svg`),
      source: 'eraser',
      iconName: filename.replace(/\.svg$/i, ''),
    }));
}

export function loadStoredEraserCatalog() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CATALOG_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    return toIcons(parsed.map((item) => item?.iconName || item?.id).filter(Boolean));
  } catch {
    logger.warn("Stored Eraser catalog could not be read", { category: "api", operation: "eraser-catalog-cache" });
    return [];
  }
}

export function storeEraserCatalog(icons) {
  try {
    localStorage.setItem(
      CATALOG_STORAGE_KEY,
      JSON.stringify(
        icons.map((icon) => ({
          id: icon.id,
          name: icon.name,
          iconName: icon.iconName || icon.id,
        })),
      ),
    );
  } catch (error) {
    logger.warn("Eraser catalog could not be persisted", { category: "persistence", operation: "eraser-catalog-cache", errorMessage: error?.message });
    // localStorage can be unavailable or full; catalog can still work in memory.
  }
}

export async function fetchEraserCatalog(signal) {
  const response = await fetch(CATALOG_URL, {
    signal,
    cache: 'no-store',
    headers: { accept: 'application/json' },
  });

  if (!response.ok) {
    let message = `Eraser catalog failed (${response.status})`;
    try {
      const payload = await response.json();
      if (payload?.error) message = payload.error;
    } catch {
      // Keep the HTTP error above.
    }
    throw new Error(message);
  }

  const payload = await response.json();
  const names = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.names)
      ? payload.names
      : Array.isArray(payload.items)
        ? payload.items.map((item) => item?.name).filter(Boolean)
        : [];

  const icons = toIcons(names);
  if (!icons.length) throw new Error('Eraser catalog returned no icons.');
  return icons;
}

export function registerEraserServiceWorker() {
  registerServiceWorker();
}
