// What a room that is not a plain drawing carries besides shapes (see pageRoom.js). Small, because it is always loaded.
export const PAGE_PART_TYPE = "sketchizi-page-part";
export const PAGE_MARK_ID = "sketchizi-page"; // says what kind of tab the room is

export const isPagePart = (element) => element?.type === PAGE_PART_TYPE && typeof element.id === "string";
/** "markdown", "thinking", "network", "system-design", or "" for a plain canvas. */
export const roomKind = (elements) => (elements || []).find((element) => element?.id === PAGE_MARK_ID && isPagePart(element))?.value?.kind || "";
export const systemDesignMark = () => ({ id: PAGE_MARK_ID, type: PAGE_PART_TYPE, version: 1, versionNonce: 1, isDeleted: false, value: { kind: "system-design" } });

const FIELD = { markdown: "markdownDoc", thinking: "thinkingBoard", network: "networkLab" };
/** The content of a tab, and the change of a tab that puts it back. */
export const contentOfTab = (tab, kind) => tab?.[FIELD[kind]] || null;
export const patchOfTab = (kind, content) => ({ [FIELD[kind]]: content });
