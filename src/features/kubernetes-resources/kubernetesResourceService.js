import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { buildIconMetadata } from "../icon-library/styling/iconSourceRegistry.js";
import { applyKubernetesResourcePatch, getKubernetesResourceDefinitionById, getKubernetesResourceDefinitionForIcon, getKubernetesResourceDefaults } from "../../kubernetesResourceDefinitions";

export function createKubernetesResourceId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `kubernetes-resource-${crypto.randomUUID()}`;
  }
  return `kubernetes-resource-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createMetadata(definition, kubernetesResourceId, properties) {
  return {
    definitionId: definition.id,
    kubernetesResourceId,
    provider: definition.provider,
    resourceType: definition.resourceType,
    iconId: definition.iconId,
    catalog: "kubernetes",
    properties: { ...properties },
  };
}

function resourceDetails(definition, properties) {
  return definition.properties
    .filter((property) => property.key !== "name")
    .map((property) => `${property.label}: ${properties[property.key] ?? property.defaultValue ?? ""}`)
    .join("\n");
}

export function getSelectedKubernetesResource(selectedElements = []) {
  const element = selectedElements.find((candidate) => candidate?.customData?.kubernetesResource);
  return element?.customData?.kubernetesResource || null;
}

export function isIntelligentKubernetesResourceIcon(icon) {
  return Boolean(getKubernetesResourceDefinitionForIcon(icon));
}

/** Group, name and element data of a Kubernetes icon whose properties can be edited. */
export function kubernetesResourceParts(icon) {
  const definition = getKubernetesResourceDefinitionForIcon(icon);
  if (!definition) return null;
  const kubernetesResourceId = createKubernetesResourceId();
  const resource = createMetadata(definition, kubernetesResourceId, getKubernetesResourceDefaults(definition));
  const part = (name) => ({ diagramIcon: true, kubernetesResource: resource, kubernetesResourcePart: name });
  return {
    groupId: kubernetesResourceId,
    imageData: { ...part("icon"), ...buildIconMetadata({ id: icon.id, source: "kubernetes" }, "svg", "kubernetes") },
    nameData: part("name"),
  };
}

export function updateKubernetesResource(api, kubernetesResourceId, patch) {
  if (!api || !kubernetesResourceId) return null;
  const elements = api.getSceneElementsIncludingDeleted();
  const resourceElement = elements.find((element) => element.customData?.kubernetesResource?.kubernetesResourceId === kubernetesResourceId);
  if (!resourceElement) return null;

  const currentResource = resourceElement.customData.kubernetesResource;
  const definition = getKubernetesResourceDefinitionById(currentResource.definitionId);
  if (!definition) return null;

  const nextResource = applyKubernetesResourcePatch(currentResource, patch);
  if (!nextResource) return null;
  const properties = nextResource.properties;
  const nextElements = elements.map((element) => {
    if (element.customData?.kubernetesResource?.kubernetesResourceId !== kubernetesResourceId) return element;
    let next = {
      ...element,
      customData: { ...(element.customData || {}), kubernetesResource: nextResource },
      version: element.version + 1,
      versionNonce: Math.floor(Math.random() * 2147483647),
      updated: Date.now(),
    };
    if (next.customData.kubernetesResourcePart === "name" && next.type === "text") next = { ...next, text: properties.name, originalText: properties.name };
    if (next.customData.kubernetesResourcePart === "details" && next.type === "text") next = { ...next, text: resourceDetails(definition, properties) };
    return next;
  });

  api.updateScene({ elements: nextElements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  return nextResource;
}
