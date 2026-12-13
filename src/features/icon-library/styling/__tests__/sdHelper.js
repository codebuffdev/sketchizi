import { metaPatch } from "../../../system-design/sceneModel.js";
// sanitizeMeta is module-private; metaPatch is the public entry that runs it.
export const sanitizeMeta = (meta) => metaPatch({ customData: {} }, meta).customData.sketchiziSystemDesign.meta;
