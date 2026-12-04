import { DEFAULT_ICON_STYLE, normalizeIconStyle } from "./iconStylePresets.js";
import { getIconSourceMetadata } from "./iconSourceRegistry.js";
export function createIconMetadata({ source, iconId, format, originalFileId } = {}) {
  return { schemaVersion: 1, source: source && source !== "unknown" ? source : "custom", iconId: iconId || null, format: format || "svg", ...(originalFileId ? { originalFileId } : {}) };
}
export function getOriginalIconFileId(element) { return element?.customData?.iconMetadata?.originalFileId || element?.fileId || null; }
export function getPersistedIconStyle(element) { return normalizeIconStyle(element?.customData?.iconStyle || DEFAULT_ICON_STYLE); }
export function normalizeIconCustomData(element, originalFileId = null) {
  const customData = element?.customData || {}, source = getIconSourceMetadata(element);
  return {
    ...customData,
    diagramIcon: true,
    iconMetadata: {
      ...createIconMetadata({ source: source.source, iconId: source.iconId, format: source.format || "svg", originalFileId: originalFileId || getOriginalIconFileId(element) }),
      ...(customData.iconMetadata || {}),
    },
    iconStyle: getPersistedIconStyle(element),
  };
}
