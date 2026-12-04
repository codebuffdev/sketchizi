export async function tintTransparentMonochromePng(dataURL, color) {
  if (typeof dataURL !== "string" || !dataURL.startsWith("data:image/png")) return { ok: false, supported: false, reason: "Only PNG artwork can be tinted." };
  if (!/^#[0-9a-f]{6}$/i.test(color || "")) return { ok: false, supported: false, reason: "Choose a valid HEX color." };
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return { ok: false, supported: false, reason: "Raster tinting is unavailable in this environment." };
  try {
    const response = await fetch(dataURL), bitmap = await createImageBitmap(await response.blob());
    const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return { ok: false, supported: false, reason: "Canvas pixel access is unavailable." };
    context.drawImage(bitmap, 0, 0); bitmap.close?.();
    const image = context.getImageData(0, 0, canvas.width, canvas.height), pixels = image.data;
    const target = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16));
    let visible = 0, transparent = false, luminanceTotal = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      const alpha = pixels[index + 3];
      if (alpha < 255) transparent = true;
      if (!alpha) continue;
      visible += 1;
      if (Math.max(pixels[index], pixels[index + 1], pixels[index + 2]) - Math.min(pixels[index], pixels[index + 1], pixels[index + 2]) > 18) {
        return { ok: false, supported: false, reason: "Multicolor raster artwork is preserved unchanged." };
      }
      luminanceTotal += 0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2];
    }
    if (!visible) return { ok: false, supported: false, reason: "The PNG has no visible pixels." };
    if (!transparent) return { ok: false, supported: false, reason: "Raster tinting requires a transparent background." };
    const invert = luminanceTotal / visible > 127.5;
    for (let index = 0; index < pixels.length; index += 4) {
      if (!pixels[index + 3]) continue;
      const luminance = (0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2]) / 255;
      const strength = invert ? luminance : 1 - luminance;
      pixels[index] = Math.round(target[0] * strength);
      pixels[index + 1] = Math.round(target[1] * strength);
      pixels[index + 2] = Math.round(target[2] * strength);
    }
    context.putImageData(image, 0, 0);
    return { ok: true, supported: true, dataURL: canvas.toDataURL("image/png") };
  } catch (error) { return { ok: false, supported: false, reason: error?.message || "PNG tinting failed safely." }; }
}
