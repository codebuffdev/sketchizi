/**
 * "Open the document in Sketchizi" links that Sketchizi writes into published Notion pages.
 *
 *   https://sketchizi.pages.dev/?notionPage=<32-hex page id>[&sketchiziTab=<tab id>]
 *
 * notionPage lets the page open in any browser, for anyone whose Notion connection can see it; sketchiziTab (local
 * documents only) lets the browser that published it open the original tab. Older links carry only sketchiziTab, and
 * the Sketchizi marker itself links to ?notionManaged=start|end&target=<id>, which only needs tidying away.
 */
const PAGE_ID = /^[0-9a-f]{32}$/;
const TAB_ID = /^[A-Za-z0-9_-]{1,200}$/;
const LINK_PARAMS = ["notionPage", "sketchiziTab", "notionManaged", "target"];

/** @returns {{ pageId: string, tabId: string }|null} null when the address carries no such link. */
export function readNotionOpenLink(href) {
  let url;
  try { url = new URL(href); } catch { return null; }
  const params = url.searchParams;
  if (!params.has("notionPage") && !params.has("sketchiziTab") && !params.has("notionManaged")) return null;
  const pageRaw = String(params.get("notionPage") || "").replace(/-/g, "").toLowerCase();
  const tabRaw = String(params.get("sketchiziTab") || "");
  return {
    pageId: PAGE_ID.test(pageRaw) ? pageRaw : "",
    tabId: TAB_ID.test(tabRaw) ? tabRaw : "",
  };
}

/** The same address without the link's parameters (for history.replaceState). */
export function stripNotionOpenLink(href) {
  const url = new URL(href);
  const hadMarker = url.searchParams.has("notionManaged");
  for (const key of LINK_PARAMS) {
    if (key === "target" && !hadMarker) continue; // ?target= is only ours next to notionManaged
    url.searchParams.delete(key);
  }
  return url.pathname + url.search + url.hash;
}

/**
 * What to do when opening the linked page failed.
 * @returns {{ action: "sign-in"|"connect"|"error", message: string }}
 */
export function notionOpenFailure(error) {
  const code = error?.code || "";
  if (code === "unauthorized" || error?.status === 401) {
    return { action: "sign-in", message: "Sign in to open this Notion page in Sketchizi. You'll come straight back to it." };
  }
  if (code === "notion_not_connected" || code === "notion_authorization_required") {
    return { action: "connect", message: "Connect your Notion workspace to open this page. You'll come straight back to it." };
  }
  if (code === "notion_page_not_accessible" || error?.status === 404 || error?.status === 403) {
    return {
      action: "error",
      message: "Your Notion connection can't see this page. Ask its owner to share it with you in Notion, then add the page to Sketchizi's connection (page ••• menu → Connections).",
    };
  }
  return { action: "error", message: error?.message || "Could not open that Notion page." };
}
