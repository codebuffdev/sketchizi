// The Pages tab is gone. Its files are opened as a normal canvas: every page becomes a frame, side by side in page
// order, with its drawings in place and ready to present.
//
// A page was a frame marked `sketchiziPage` with a paper rectangle under it. Only the open page was at 0,0; the others
// were parked thousands of pixels away, some at the same spot, so where a page lies in the file means nothing.
//
// The result depends only on the file: two devices opening the same one get the same elements, versions included, and
// the cloud merge sees no difference between them.

const GAP = 160;
const UNTITLED = /^\s*(?:untitled(?: page)?|page \d+)?\s*$/i;

const isPage = (element) => Boolean(element) && element.type === "frame" && !element.isDeleted && Boolean(element.customData?.sketchiziPage);
const isPaper = (element) => Boolean(element?.customData?.sketchiziPagePaper);
const size = (value) => Math.abs(Number(value) || 0);

const changed = (element, patch) => ({
  ...element, ...patch,
  version: (Number(element.version) || 0) + 1,
  versionNonce: ((Number(element.versionNonce) || 0) ^ 0x2545f491) & 0x7fffffff,
});

const liesOn = (element, page) => {
  const x = Number(element.x) || 0; const y = Number(element.y) || 0;
  return x >= page.x - 1 && y >= page.y - 1 && x + size(element.width) <= page.x + size(page.width) + 1 && y + size(element.height) <= page.y + size(page.height) + 1;
};

/** Element id -> its page: by frame, then by what the element is bound to, then by lying on the page. */
function findPages(elements, pages) {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const pageById = new Map(pages.map((page) => [page.id, page]));
  const known = new Map(pages.map((page) => [page.id, page]));
  const pageOf = (element, trail = new Set()) => {
    if (known.has(element.id)) return known.get(element.id);
    if (trail.has(element.id)) return null;
    trail.add(element.id);
    const holder = byId.get(element.frameId) || byId.get(element.containerId);
    const page = holder && !holder.isDeleted ? pageById.get(holder.id) || pageOf(holder, trail) : pages.find((item) => liesOn(element, item)) || null;
    known.set(element.id, page);
    return page;
  };
  return pageOf;
}

/** The titles the pages were shown with; an untitled one is numbered, so that slides can be told apart. */
function pageName(page, index) {
  const shown = [page.customData.chapterTitle, page.name].find((name) => typeof name === "string" && !UNTITLED.test(name));
  return shown ? shown.trim() : `Page ${index + 1}`;
}

/** The elements with pages turned into frames; the same array when there are none. */
export function elementsWithoutPages(elements) {
  if (!Array.isArray(elements)) return elements;
  const pages = elements.filter(isPage).sort((a, b) => (a.customData.pageOrder ?? 0) - (b.customData.pageOrder ?? 0) || (a.id < b.id ? -1 : 1));
  if (!pages.length) return elements;

  const content = elements.filter((element) => element && !element.isDeleted && !isPage(element) && !isPaper(element));
  const pageOf = findPages(content.concat(pages), pages);
  const loose = content.filter((element) => !pageOf(element));
  // A page nobody wrote on or named is what a new tab started with, not work to keep.
  const { tagline, keyNote } = pages[0].customData;
  const untouched = pages.length === 1 && loose.length === content.length && ![tagline, keyNote].some((text) => String(text ?? "").trim())
    && [pages[0].customData.chapterTitle, pages[0].name].every((name) => UNTITLED.test(name ?? ""));

  // Drawings outside every page stay where they are, with the pages in a row below them.
  const top = loose.length ? Math.ceil(Math.max(...loose.map((element) => (Number(element.y) || 0) + size(element.height)))) + GAP : 0;
  const place = new Map();
  let x = 0;
  for (const page of pages) {
    place.set(page.id, { dx: x - (Number(page.x) || 0), dy: top - (Number(page.y) || 0), x, y: top });
    x += size(page.width) + GAP;
  }

  return elements.map((element) => {
    if (!element || element.isDeleted) return element;
    if (isPaper(element) || (untouched && isPage(element))) return changed(element, { isDeleted: true });
    if (isPage(element)) {
      const { sketchiziPage: _page, activeChapterId: _open, pagesPreviousViewBackgroundColor: _color, chapterAppState: _view, frameOrder: _order, ...kept } = element.customData;
      const { x: left, y } = place.get(element.id);
      return changed(element, { x: left, y, name: pageName(element, pages.indexOf(element)), locked: false, customData: kept });
    }
    const page = pageOf(element);
    if (!page) return element;
    const { dx, dy } = place.get(page.id);
    const joins = !element.frameId && element.type !== "frame";
    if (!dx && !dy && !joins) return element;
    return changed(element, { x: (Number(element.x) || 0) + dx, y: (Number(element.y) || 0) + dy, ...(joins ? { frameId: page.id } : {}) });
  });
}

/** A document or a tab's snapshot without pages; the same object when it has none. */
export function documentWithoutPages(document) {
  const elements = elementsWithoutPages(document?.elements);
  if (!document || elements === document.elements) return document;
  // The view belonged to the open page, so it is dropped and the canvas is shown whole. The canvas had been made
  // see-through for the paper; its own colour was kept on the pages.
  const { scrollX: _x, scrollY: _y, zoom: _zoom, viewBackgroundColor: shown, ...appState } = document.appState || {};
  const kept = document.elements.find((element) => isPage(element) && element.customData.pagesPreviousViewBackgroundColor)?.customData.pagesPreviousViewBackgroundColor;
  const colour = shown && shown !== "transparent" ? shown : kept;
  // "#121212" was the dark default as seen on screen; the editor stores the colour it is made from.
  return { ...document, elements, appState: { ...appState, viewBackgroundColor: !colour || colour === "transparent" || colour === "#121212" ? "#ffffff" : colour } };
}

const isPagesType = (type) => type === "pages" || type === "page";

/** A stored tab as a canvas tab when it was a Pages tab or holds pages; the same object otherwise. */
export function tabWithoutPages(tab) {
  if (!tab || typeof tab !== "object") return tab;
  const stored = tab.snapshot;
  const chapters = [tab.chapters, stored?.chapters].find((list) => Array.isArray(list) && list.length) || [];
  // Every page was also saved on its own. The drawing itself is only missing in a tab that was never shown again.
  const source = stored && !stored.elements?.length && chapters.some((chapter) => chapter?.elements?.length)
    ? { ...stored, elements: [...new Map(chapters.flatMap((chapter) => chapter?.elements || []).map((element) => [element.id, element])).values()] } : stored;
  let snapshot = documentWithoutPages(source);
  const wasPages = isPagesType(tab.type) || isPagesType(tab.mode) || chapters.length > 0;
  if (!wasPages && snapshot === stored) return tab;
  if (snapshot) {
    const { chapters: _pages, activeChapterId: _open, ...rest } = snapshot;
    // An unchanged file stays unchanged: it is compared with what is on the canvas now.
    snapshot = { ...rest, ...(rest.fileDirty ? {} : { fileSceneSignature: null }) };
  }
  const { chapters: _own, activeChapterId: _active, ...rest } = tab;
  const canvas = !rest.type || isPagesType(rest.type) || isPagesType(rest.mode);
  return { ...rest, ...(canvas ? { type: "canvas", mode: "infinity" } : {}), ...(stored ? { snapshot } : {}) };
}
