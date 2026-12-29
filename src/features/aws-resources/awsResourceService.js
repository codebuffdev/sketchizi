import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { buildIconMetadata } from "../icon-library/styling/iconSourceRegistry.js";
import { getAwsResourceDefinitionForIcon, getAwsResourceDefinitionById, getAwsResourceDefaults } from "../../awsResourceDefinitions";

function createResourceId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `aws-resource-${crypto.randomUUID()}`;
  }
  return `aws-resource-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createMetadata(definition, awsResourceId, properties) {
  return {
    definitionId: definition.id,
    awsResourceId,
    provider: definition.provider,
    service: definition.service,
    resourceType: definition.resourceType,
    iconId: definition.iconId,
    catalog: "aws-architecture",
    properties: { ...properties },
  };
}

function resourceDetails(definition, properties) {
  return definition.properties
    .filter((property) => property.key !== "name")
    .map((property) => `${property.label}: ${properties[property.key] ?? property.defaultValue ?? ""}`)
    .join("\n");
}

export function getSelectedAwsResource(selectedElements = []) {
  const element = selectedElements.find((candidate) => candidate?.customData?.awsResource);
  return element?.customData?.awsResource || null;
}

export function isIntelligentAwsResourceIcon(icon) {
  return Boolean(getAwsResourceDefinitionForIcon(icon));
}

/** Group, name and element data of an AWS icon whose properties can be edited (name, runtime, ...). */
export function awsResourceParts(icon) {
  const definition = getAwsResourceDefinitionForIcon(icon);
  if (!definition) return null;
  const awsResourceId = createResourceId();
  const resource = createMetadata(definition, awsResourceId, { ...getAwsResourceDefaults(definition), name: icon.name });
  const part = (name) => ({ diagramIcon: true, awsResource: resource, awsResourcePart: name });
  return {
    groupId: awsResourceId,
    imageData: { ...part("icon"), ...buildIconMetadata({ id: icon.id, source: "aws" }, "svg", "aws") },
    nameData: part("name"),
  };
}

export function updateAwsResource(api, awsResourceId, patch) {
  if (!api || !awsResourceId) return null;

  const elements = api.getSceneElementsIncludingDeleted();
  const resourceElement = elements.find(
    (element) => element.customData?.awsResource?.awsResourceId === awsResourceId,
  );
  if (!resourceElement) return null;

  const currentResource = resourceElement.customData.awsResource;
  const definition = getAwsResourceDefinitionById(currentResource.definitionId);
  if (!definition) return null;

  const properties = { ...currentResource.properties, ...patch };
  const nextResource = { ...currentResource, properties };

  const nextElements = elements.map((element) => {
    if (element.customData?.awsResource?.awsResourceId !== awsResourceId) return element;

    const nextCustomData = {
      ...(element.customData || {}),
      awsResource: nextResource,
    };
    let next = {
      ...element,
      customData: nextCustomData,
      version: element.version + 1,
      versionNonce: Math.floor(Math.random() * 2147483647),
      updated: Date.now(),
    };

    if (next.customData.awsResourcePart === "name" && next.type === "text") {
      next = { ...next, text: properties.name, originalText: properties.name };
    }
    if (next.customData.awsResourcePart === "details" && next.type === "text") {
      next = { ...next, text: resourceDetails(definition, properties) };
    }
    return next;
  });

  api.updateScene({
    elements: nextElements,
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });

  return nextResource;
}
