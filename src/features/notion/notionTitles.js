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

/** "Today, 12:08 PM" / "Yesterday, 3:40 PM" / "Dec 3, 9:15 AM" (year only when it is not this year). */
export function whenLabel(value, now = new Date()) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `Today, ${time}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  const date = d.toLocaleDateString([], d.getFullYear() === now.getFullYear() ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
  return `${date}, ${time}`;
}

/** Last characters of a Notion page's id, to tell apart linked pages that share a title. */
export function pageRefOf(url) {
  try {
    const last = new URL(String(url)).pathname.split("/").filter(Boolean).pop() || "";
    const id = last.replace(/[^0-9a-f]/gi, "");
    return id.length >= 4 ? id.slice(-4).toLowerCase() : "";
  } catch { return ""; }
}
