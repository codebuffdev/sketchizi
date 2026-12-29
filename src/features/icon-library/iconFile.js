// Pure helpers for icons on the canvas: the stored file, the lines of the name, and finding an icon with its name again.
import { contentFileId } from "../workspace/binaryFileCache.js";

const LINE_LENGTH = 15;

/** Breaks a long name into lines between words. */
export function wrapIconName(name, length = LINE_LENGTH) {
  const lines = [];
  for (const word of String(name || "").trim().split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= length) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.join("\n");
}

/** An SVG without a size of its own (only a viewBox) is drawn small and off its place by the canvas: give it one. */
export function withSize(svg) {
  return svg.replace(/<svg\b[^>]*>/i, (tag) => {
    const sized = /\swidth\s*=\s*["'][\d.]+(px)?["']/i.test(tag) && /\sheight\s*=\s*["'][\d.]+(px)?["']/i.test(tag);
    if (sized || !/\sviewBox\s*=/i.test(tag)) return tag;
    return tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, "").replace(/^<svg/i, '<svg width="128" height="128"');
  });
}

/**
 * The stored file of an icon. Excalidraw inverts files of the exact type "image/svg+xml" on a dark canvas: right for
 * black line icons, wrong for color logos (a pink Redis). Color artwork therefore names its character set too, which
 * is the same type for every reader but keeps its colors.
 */
export function iconFile(icon, source, now = Date.now()) {
  const svg = withSize(source);
  const followsTheme = icon.dark === true;
  return {
    id: contentFileId(followsTheme ? "icon" : "icon-color", svg),
    dataURL: `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`,
    mimeType: followsTheme ? "image/svg+xml" : "image/svg+xml;charset=utf-8",
    created: now,
    lastRetrieved: now,
  };
}

/** The icon when a selection is exactly one icon with its name (they are selected together), else null. */
export function loneIconOf(selected) {
  const images = selected.filter((element) => element.type === "image");
  if (images.length !== 1 || selected.length < 2) return null;
  const rest = selected.filter((element) => element !== images[0]);
  return rest.every((element) => element.customData?.iconLabel === true && element.groupIds?.some((id) => images[0].groupIds?.includes(id))) ? images[0] : null;
}
