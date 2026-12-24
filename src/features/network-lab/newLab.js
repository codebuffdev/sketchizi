// The little of the Network tab that the rest of the app needs, so that everything else loads with the first such tab.

/** What a new Network tab starts with. */
export const createLab = ({ title = "Network" } = {}) => ({ schemaVersion: 1, title, devices: [], links: [] });
export const isNetworkTab = (tab) => tab?.type === "network" || tab?.mode === "network";

let describer = null;
export const setLabDescriber = (describe) => { describer = describe; };
/** A network in words, for AI Ask and Notion: `{ devices: [{ id, name, kind, text }], cables: [{ id, from, to, label }] }`. Empty until a Network tab was opened. */
export const describeLab = (lab) => (lab && describer ? describer(lab) : { devices: [], cables: [] });
