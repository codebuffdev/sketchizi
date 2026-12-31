import { gunzipSync } from "node:zlib";

/** The JSON a request carries, also when it was sent compressed, as large drawings are. */
export const bodyOf = (request) => JSON.parse(request.headers()["x-sketchizi-encoding"] === "gzip" ? gunzipSync(request.postDataBuffer()) : request.postData());
