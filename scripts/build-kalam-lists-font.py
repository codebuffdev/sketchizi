"""Makes src/assets/fonts/kalam/kalam-latin-400-lists.woff2 from the Kalam file of @fontsource/kalam.

Kalam's digits all have their own width ("1" is half of "8"), so the words of a numbered list began at a
different place on every line. This copy adds
  - the dot that a typed list number ends with (U+2024), which Kalam does not have, drawn as its full stop;
  - a second form of each digit, all of one width, used only in a number right before that dot.
Every other character, and every number elsewhere in a text, keeps its shape and width, so saved canvases do not move.

Run:  pip install fonttools brotli && python scripts/build-kalam-lists-font.py
"""
from pathlib import Path

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "node_modules/@fontsource/kalam/files/kalam-latin-400-normal.woff2"
TARGET = ROOT / "src/assets/fonts/kalam/kalam-latin-400-lists.woff2"
WIDTH = 580
LIST_DOT = 0x2024
MAX_DIGITS = 4

font = TTFont(SOURCE, recalcTimestamp=False)
cmap, glyphs, metrics = font.getBestCmap(), font["glyf"], font["hmtx"]


def copy(source, name, width):
    """A copy of a glyph in `width`. Most of the spare room is on its left, so "1" stays close to what follows it."""
    outline = DecomposingRecordingPen(font.getGlyphSet())
    font.getGlyphSet()[source].draw(outline)
    pen = TTGlyphPen(None)
    outline.replay(TransformPen(pen, (1, 0, 0, 1, round((width - metrics[source][0]) * 0.75), 0)))
    glyph = pen.glyph()
    glyphs[name] = glyph
    glyph.recalcBounds(glyphs)
    metrics[name] = (width, glyph.xMin)


digits = [cmap[ord(digit)] for digit in "0123456789"]
for digit in digits:
    copy(digit, f"{digit}.list", WIDTH)
full_stop = cmap[ord(".")]
copy(full_stop, "listdot", metrics[full_stop][0])
font.setGlyphOrder(glyphs.glyphOrder)
for table in font["cmap"].tables:
    if table.isUnicode():
        table.cmap[LIST_DOT] = "listdot"

old_ligatures = [
    f"sub {' '.join([first, *ligature.Component])} by {ligature.LigGlyph};"
    for lookup in font["GSUB"].table.LookupList.Lookup if lookup.LookupType == 4
    for part in lookup.SubTable for first, ligatures in part.ligatures.items() for ligature in ligatures
]
plain, wide = " ".join(digits), " ".join(f"{digit}.list" for digit in digits)
rules = "\n".join(f"sub @digit' lookup wide {'@digit ' * after}listdot;" for after in range(MAX_DIGITS))
# ccmp is on everywhere, also where a style turns ligatures off.
addOpenTypeFeaturesFromString(font, f"""
@digit = [{plain}];
lookup wide {{ sub [{plain}] by [{wide}]; }} wide;
feature ccmp {{ {rules} }} ccmp;
feature liga {{ {' '.join(old_ligatures)} }} liga;
""", tables=["GSUB"])

TARGET.parent.mkdir(parents=True, exist_ok=True)
font.flavor = "woff2"
font.save(TARGET)
print(TARGET.relative_to(ROOT), TARGET.stat().st_size, "bytes; ligatures kept:", len(old_ligatures))
