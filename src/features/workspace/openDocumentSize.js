import { createCloudDocument, measureCloudPayloadBytes } from "./cloudDocument.js";

/** Bytes a tab takes when it is saved, and how many of them are its images. */
export function measureOpenDocument(api, metadata, tab) {
  const document = createCloudDocument({ api, metadata: metadata || {}, allowEmpty: true, tab });
  return { total: measureCloudPayloadBytes(document), pictures: Object.values(document.files).reduce((sum, file) => sum + (file?.dataURL?.length || 0), 0) };
}
