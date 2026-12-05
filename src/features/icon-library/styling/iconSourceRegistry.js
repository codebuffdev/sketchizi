// One place that knows how the different icon libraries describe themselves.
// It only NORMALISES and READS source information; it never rewrites the
// source-specific metadata that AWS / Kubernetes / Networking already store.

import { DEFAULT_ICON_STYLE } from "./iconStylePresets.js";

export const ICON_SOURCES = Object.freeze(["aws", "eraser", "kubernetes", "networking", "uml", "mindmap", "system-design", "custom", "other"]);

const ALIASES = new Map([
  ["aws", "aws"], ["aws-architecture", "aws"], ["aws architecture", "aws"], ["amazon", "aws"],
  ["eraser", "eraser"], ["eraser icons", "eraser"], ["essentials", "eraser"], ["essential", "eraser"],
  ["kubernetes", "kubernetes"], ["k8s", "kubernetes"],
  ["networking", "networking"],
  ["uml", "uml"], ["mindmap", "mindmap"], ["mind-map", "mindmap"],
  ["system-design", "system-design"], ["systemdesign", "system-design"],
  ["custom", "custom"], ["import", "custom"], ["upload", "custom"],
]);

export function normalizeSourceName(raw) {
  const key = String(raw ?? "").trim().toLowerCase();
  if (!key) return null;
  return ALIASES.get(key) || null;
}

function sourceFromIconId(iconId) {
  const id = String(iconId || "").toLowerCase();
  if (id.startsWith("aws") ) return "aws";
  if (id.startsWith("k8s") || id.startsWith("kubernetes")) return "kubernetes";
  if (id.startsWith("networking") || id.startsWith("net-")) return "networking";
  if (id.startsWith("uml")) return "uml";
  if (id.startsWith("mind")) return "mindmap";
  return null;
}

/**
 * Canonical source for an element's customData. Order of trust:
 * explicit iconMetadata > resource objects > legacy iconSource/iconCategory > icon id prefix.
 */
export function resolveIconSource(customData) {
  const data = customData && typeof customData === "object" ? customData : {};
  const explicit = normalizeSourceName(data.iconMetadata?.source);
  if (explicit) return explicit;
  if (data.awsResource) return "aws";
  if (data.kubernetesResource || data.kubernetesPracticeResource || data.kubernetesManifestResource) return "kubernetes";
  if (data.networkingResource) return "networking";
  const legacy = normalizeSourceName(data.iconSource) || normalizeSourceName(data.iconCategory);
  if (legacy) return legacy;
  const byId = sourceFromIconId(data.iconId);
  if (byId) return byId;
  if (data.iconId || data.diagramIcon) return "other";
  return null;
}

/** The ONE library category whose icons support colour customisation (the "Essential" / Eraser library). */
export const ESSENTIAL_SOURCE = "eraser";

/**
 * Strict category check used as the single source of truth for styling eligibility.
 * It reads category METADATA only, in this order of trust:
 *   1. iconMetadata.source (written at insertion);
 *   2. resource objects (AWS / Kubernetes / Networking cards are never Essential);
 *   3. legacy iconSource / iconCategory fields (documents saved before iconMetadata existed).
 * Unlike resolveIconSource it deliberately does NOT fall back to icon-id prefixes, filenames or
 * artwork inspection, and anything unrecognised is NOT Essential (fail closed).
 */
export function isEssentialIconData(customData) {
  const data = customData && typeof customData === "object" ? customData : {};
  if (data.iconMetadata && typeof data.iconMetadata === "object" && data.iconMetadata.source != null) {
    return normalizeSourceName(data.iconMetadata.source) === ESSENTIAL_SOURCE;
  }
  if (data.awsResource || data.kubernetesResource || data.kubernetesPracticeResource || data.kubernetesManifestResource || data.networkingResource) return false;
  if (data.editableTemplate || data.sketchiziSystemDesign) return false;
  const legacy = normalizeSourceName(data.iconSource) || normalizeSourceName(data.iconCategory);
  return legacy === ESSENTIAL_SOURCE;
}

/** Catalog icon object -> canonical source name. */
export function sourceForCatalogIcon(icon) {
  return normalizeSourceName(icon?.source)
    || normalizeSourceName(icon?.category)
    || sourceFromIconId(icon?.id)
    || "other";
}

/**
 * Additive canonical metadata for a newly inserted icon. It is spread INTO the
 * existing customData; it never replaces iconId / iconName / iconCategory / ...
 */
export function buildIconMetadata(icon, format, sourceOverride = null) {
  return {
    iconMetadata: {
      schemaVersion: 1,
      source: sourceOverride || sourceForCatalogIcon(icon),
      iconId: icon?.id ?? null,
      format: format || "svg",
    },
    iconStyle: { ...DEFAULT_ICON_STYLE },
  };
}
