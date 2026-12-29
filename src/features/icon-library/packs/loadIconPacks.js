// The stored packs are downloaded when the icon library is opened for the first time, not with the app.
import { basicIcons, logoIcons } from "./iconPacks.js";

let loading = null;
export function loadIconPacks() {
  loading ||= Promise.all([import("./basicPack.json"), import("./logoPack.json"), import("./themeIcons.json"), import("../../../awsArchitectureLibrary.js")])
    .then(([basic, logos, dark, aws]) => ({ basic: basicIcons(basic.default), logos: logoIcons(logos.default), darkFiles: dark.default, aws: aws.awsIcons }))
    .catch((error) => { loading = null; throw error; });
  return loading;
}
