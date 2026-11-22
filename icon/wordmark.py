# Writes docs/wordmark-light.svg and docs/wordmark-dark.svg: the icon beside "Basic Auth Gateway" in Rubik SemiBold, as outlines.
# Usage: python wordmark.py path/to/Rubik[wght].ttf   (needs fonttools and uharfbuzz)
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

TEXT = "Basic Auth Gateway"
WEIGHT = 600
SIZE = 36
TRACKING = -0.015
ICON = 64
GAP = 18
COLOURS = {"light": "#6b4fbb", "dark": "#b8a4f4"}

font_path = Path(sys.argv[1])
out = Path(__file__).resolve().parent.parent / "docs"

blob = hb.Blob.from_file_path(str(font_path))
face = hb.Face(blob)
font = hb.Font(face)
font.set_variations({"wght": WEIGHT})
upem = face.upem
scale = SIZE / upem
cap_height = TTFont(font_path)["OS/2"].sCapHeight

buf = hb.Buffer()
buf.add_str(TEXT)
buf.guess_segment_properties()
hb.shape(font, buf, {"kern": True, "liga": True})

baseline = ICON / 2 + cap_height * scale / 2
pen = SVGPathPen(None, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
x = ICON + GAP
for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
    origin_x = x + pos.x_offset * scale
    origin_y = baseline - pos.y_offset * scale
    font.draw_glyph_with_pen(info.codepoint, TransformPen(pen, (scale, 0, 0, -scale, origin_x, origin_y)))
    x += pos.x_advance * scale + TRACKING * SIZE
width = round(x - TRACKING * SIZE + 2)
text_path = pen.getCommands()

for name, colour in COLOURS.items():
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {ICON}" width="{width}" height="{ICON}" role="img" aria-label="{TEXT}">
  <rect width="64" height="64" rx="14" fill="#6b4fbb"/>
  <rect x="8" y="20" width="48" height="24" rx="7" fill="#fff"/>
  <circle cx="20" cy="32" r="4.8" fill="#6b4fbb"/>
  <circle cx="32" cy="32" r="4.8" fill="#6b4fbb"/>
  <circle cx="44" cy="32" r="4.8" fill="#6b4fbb"/>
  <path fill="{colour}" d="{text_path}"/>
</svg>
"""
    (out / f"wordmark-{name}.svg").write_text(svg)
    print(out / f"wordmark-{name}.svg", width)
