// Display helpers shared by the Notion dialog, destinations and history.

/** A destination's page name; never shows "null" for a destination whose title was not recorded. */
export function pageTitleOf(item, fallback = "Notion page") {
  const title = typeof item?.notionPageTitle === "string" ? item.notionPageTitle.trim() : "";
  return title && title !== "null" && title !== "undefined" ? title : fallback;
}

/**
 * "publish_unconfirmed": Notion received the content but Sketchizi could not confirm its section. The page is very
 * likely correct, so it is shown as a warning that asks for a check, not as a red failure.
 */
export function isUnconfirmed(errorCode) {
  return errorCode === "publish_unconfirmed";
}
