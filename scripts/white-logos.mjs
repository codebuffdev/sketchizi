// Devicon draws some logos in white, for dark pages only. In black they show on a light page, and "dark" in the list of
// logos turns them light again on a dark one.
const INK = 'fill="#1e1e1e"';
const WHITE = /fill="(#fff|#ffffff|white)"/i;
export const WHITE_LOGOS = new Set(["datatables", "icinga", "linear", "livekit", "railway", "terramate"]);

export function inkWhiteLogo(file, svg) {
  if (WHITE_LOGOS.has(file)) return svg.replace(WHITE, INK);
  if (file === "stenciljs") return svg.replace(WHITE, INK).replace(/fill="#F4F4F4"/i, 'fill="#4a4a4a"').replace(/fill="#A7A7A7"/i, 'fill="#8a8a8a"');
  // Only the letters: the white in its arrow stays.
  if (file === "grpc") return svg.replace(/<path [^>]*fill="#fff"[^>]*>/gi, (path) => (path.length > 900 ? path.replace(WHITE, INK) : path));
  return svg;
}
