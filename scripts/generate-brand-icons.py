#!/usr/bin/env python3
"""Regenerates every Sketchizi app icon in public/ from scripts/brand/sketchizi-logo-source.png.

    python3 scripts/generate-brand-icons.py

The source logo is portrait with an opaque dark gradient background. Icons are square, so the background is extended
outward (edge pixels continued, then blurred) instead of stretching or cropping the artwork. Requires Pillow + numpy.
"""
import base64
import io
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "scripts" / "brand" / "sketchizi-logo-source.png"
PUBLIC = ROOT / "public"


def extended_square(source: Image.Image, content_ratio: float) -> Image.Image:
    """Square canvas where the logo's height is `content_ratio` of the side; the background grows seamlessly around it."""
    src = source.convert("RGB")
    w, h = src.size
    side = round(max(w, h) / content_ratio)
    left, top = (side - w) // 2, (side - h) // 2
    arr = np.array(src)
    padded = np.pad(arr, ((top, side - h - top), (left, side - w - left), (0, 0)), mode="edge")
    ext = Image.fromarray(padded)
    soft = ext.filter(ImageFilter.GaussianBlur(radius=max(8, side // 40)))
    # Feathered mask: 1 outside the original rectangle, 0 inside, so the original pixels are never touched.
    mask = Image.new("L", (side, side), 255)
    ImageDraw.Draw(mask).rectangle([left + 14, top + 14, left + w - 15, top + h - 15], fill=0)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=10))
    # `ext` already holds the untouched original in the middle, so a mask of 0 there keeps every original pixel.
    return Image.composite(soft, ext, mask)


def rounded(img: Image.Image, radius_ratio: float) -> Image.Image:
    """Rounded-corner copy with transparent corners (supersampled mask for clean edges)."""
    size = img.size[0]
    scale = 4
    mask = Image.new("L", (size * scale, size * scale), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * scale - 1, size * scale - 1], radius=int(size * scale * radius_ratio), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def png_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def svg_wrapper(img: Image.Image, label: str = "Sketchizi", size: int = 512, pixels: int | None = None) -> str:
    """`pixels` is the resolution of the embedded bitmap when it can be smaller than the nominal size."""
    pixels = pixels or size
    data = base64.b64encode(png_bytes(img.resize((pixels, pixels), Image.LANCZOS))).decode()
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 {size} {size}" '
        f'width="{size}" height="{size}" role="img" aria-label="{label}">\n  <title>{label}</title>\n'
        f'  <image width="{size}" height="{size}" xlink:href="data:image/png;base64,{data}"/>\n</svg>\n'
    )


def main() -> None:
    source = Image.open(SOURCE)
    full = extended_square(source, 0.96)          # artwork nearly fills the tile
    tight = extended_square(source, 0.98)         # tiny favicons: as large as possible
    safe = extended_square(source, 0.62)          # maskable: artwork inside the 80% safe circle

    def out(name: str, img: Image.Image) -> None:
        (PUBLIC / name).write_bytes(png_bytes(img))
        print("wrote", name, img.size)

    # "any" icons: opaque full-bleed tiles (also used as og:image / twitter:image link previews).
    for size in (48, 96, 128, 192, 256, 512, 1024):
        out(f"sketchizi-icon-{size}.png", full.resize((size, size), Image.LANCZOS))
    out("sketchizi-icon-maskable-512.png", safe.resize((512, 512), Image.LANCZOS))
    out("apple-touch-icon.png", full.resize((180, 180), Image.LANCZOS))   # iOS masks it itself, so no transparency

    # Favicons: small rounded tile so they sit well on any browser-tab colour.
    fav = {s: rounded(tight.resize((s, s), Image.LANCZOS), 0.2) for s in (16, 32, 48, 64, 128, 256)}
    out("favicon-16.png", fav[16])
    out("favicon-32.png", fav[32])
    biggest = fav[256]
    biggest.save(PUBLIC / "favicon.ico", format="ICO", sizes=[(s, s) for s in sorted(fav)], append_images=[])
    print("wrote favicon.ico", sorted(fav))

    # SVG wrappers (PNG embedded) used inside the app UI: rounded tile with transparent corners.
    tile = rounded(full.resize((1024, 1024), Image.LANCZOS), 0.2)
    (PUBLIC / "sketchizi-icon.svg").write_text(svg_wrapper(tile, size=512))
    # Shown at 38-44 px on the loading and phone screens: 192 px stays sharp at 4x and keeps the first load light.
    (PUBLIC / "sketchizi-logo.svg").write_text(svg_wrapper(tile, size=512, pixels=192))
    (PUBLIC / "diagramly-logo.svg").write_text(svg_wrapper(tile, size=512))
    (PUBLIC / "sketchizi-favicon.svg").write_text(svg_wrapper(rounded(tight.resize((256, 256), Image.LANCZOS), 0.2), size=256))
    print("wrote svg wrappers")


if __name__ == "__main__":
    main()
