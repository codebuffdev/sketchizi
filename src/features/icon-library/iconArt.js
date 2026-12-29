// The drawings of the stored icons, which are downloaded many at a time (see scripts/vite-icon-art-plugin.mjs).
// An icon that is in no packed file, or whose file cannot be loaded, is shown from its own path as before.

let files = [];
let places = new Map(); // path -> [file, position]
const STORED = /^\/(icon-packs|aws-icons|kubernetes-icons)\//;
let known = false; // whether the list of packed files is in
let setKnown;
const listed = new Promise((resolve) => { setKnown = resolve; });
const pictures = new Map(); // path -> object URL, made when the icon is first shown and kept for the visit

export function registerIconArt(list) {
  files = list.map(([url]) => ({ url, svgs: null, loading: null, failed: false }));
  places = new Map(list.flatMap(([, paths], file) => paths.map((path, position) => [path, [file, position]])));
  pictures.clear();
  known = true;
  setKnown();
}

function loadFile(index) {
  const file = files[index];
  file.loading ||= fetch(file.url)
    .then((response) => { if (!response.ok) throw new Error(`Icons could not be loaded (${response.status})`); return response.json(); })
    .then((svgs) => { file.svgs = svgs; file.failed = false; })
    .catch(() => { file.failed = true; file.loading = null; }); // the single files are used; the next request tries again
  return file.loading;
}

/** The address of an icon's picture, or null while its file is on the way. */
export function iconPicture(path) {
  const place = places.get(path);
  if (!place) return known || !STORED.test(path) ? path : null;
  const { svgs, failed } = files[place[0]];
  if (!svgs) return failed ? path : null;
  if (!pictures.has(path)) pictures.set(path, URL.createObjectURL(new Blob([svgs[place[1]]], { type: "image/svg+xml" })));
  return pictures.get(path);
}

/** Resolves when iconPicture has an address for this icon. */
export async function loadIconPicture(path) {
  if (STORED.test(path)) await listed;
  const place = places.get(path);
  if (place) await loadFile(place[0]);
}

/** The SVG text of an icon from its packed file, or null when it has to be fetched from its own path. */
export async function packedIconSvg(path) {
  const place = places.get(path);
  if (!place) return null;
  await loadFile(place[0]);
  return files[place[0]].svgs?.[place[1]] ?? null;
}

/** What the library shows first. */
export const loadFirstIconArt = () => (files.length ? loadFile(0) : Promise.resolve());

/** Everything else, one file after the other, so that opening a pack and searching do not wait. */
export async function loadAllIconArt() {
  for (let index = 0; index < files.length; index += 1) if (!files[index].svgs) await loadFile(index);
}
