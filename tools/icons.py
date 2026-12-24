"""Render the app's bee symbol as opaque PWA launcher icons."""
from pathlib import Path
from PIL import Image, ImageDraw

paper, dark, gold = "#ffda73", "#28261f", "#ffcc48"
base = Image.new("RGB", (1440, 1440), paper)
d = ImageDraw.Draw(base)
d.ellipse((430, 260, 760, 681), fill="white", outline=dark, width=64)
d.ellipse((691, 263, 1021, 680), fill="white", outline=dark, width=64)
d.line((175, 816, 352, 816), fill=dark, width=80)
d.rounded_rectangle((240, 500, 1200, 1100), radius=300, fill=gold, outline=dark, width=76)
for x in [534, 750]:
    d.arc((x-32, 294, x+570, 1320), 145, 215, fill=dark, width=114)
d.ellipse((932, 702, 1050, 820), fill=dark)
for n in (192, 512):
    base.rotate(18, fillcolor=paper).resize((n,n), Image.Resampling.LANCZOS).save(
        Path(__file__).resolve().parents[1] / "web" / f"icon-{n}.png")

