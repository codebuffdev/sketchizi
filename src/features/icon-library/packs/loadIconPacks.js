// The stored packs are downloaded when the icon library is opened for the first time, not with the app.
import { loadFirstIconArt, registerIconArt } from "../iconArt.js";
import { basicIcons, gcpIcons, logoIcons } from "./iconPacks.js";

let loading = null;
// Without it, icons are shown from their single files.
const loadArt = () => import("virtual:icon-art").then((art) => { registerIconArt(art.default); loadFirstIconArt(); }).catch(() => registerIconArt([]));
export function loadIconPacks() {
  loading ||= Promise.all([import("./basicPack.json"), import("./logoPack.json"), import("./themeIcons.json"), import("./gcpPack.json"), import("../../../awsArchitectureLibrary.js"), loadArt()])
    .then(([basic, logos, dark, gcp, aws]) => ({ basic: basicIcons(basic.default), logos: logoIcons(logos.default), darkFiles: dark.default, gcp: gcpIcons(gcp.default), aws: aws.awsIcons }))
    .catch((error) => { loading = null; throw error; });
  return loading;
}
