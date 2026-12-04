const SOURCE_ALIASES = new Map([
  ["eraser", "eraser"], ["essentials", "eraser"], ["eraser.io", "eraser"],
  ["aws", "aws"], ["aws-architecture", "aws"], ["kubernetes", "kubernetes"], ["k8s", "kubernetes"],
  ["networking", "networking"], ["custom", "custom"], ["uml", "uml"], ["mindmap", "mindmap"], ["system-design", "system-design"],
]);
export function normalizeIconSource(value, metadata = {}) {
  const candidate = String(value || metadata.source || metadata.catalog || "").trim().toLowerCase();
  return SOURCE_ALIASES.get(candidate) || (candidate ? "custom" : "unknown");
}
export function getIconSourceMetadata(element = {}) {
  const data = element.customData || {}, metadata = data.iconMetadata || {};
  const resource = data.awsResource || data.kubernetesResource || data.networkingResource;
  return {
    source: normalizeIconSource(metadata.source || data.iconSource || resource?.catalog || resource?.provider, metadata),
    iconId: metadata.iconId || data.iconId || resource?.iconId || null,
    format: metadata.format || null,
  };
}
