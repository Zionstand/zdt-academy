#!/usr/bin/env python3
"""Build the website photos: AVIF + WebP at each width listed in scripts/images.json.

  python3 scripts/build-images.py /path/to/masters      # masters are <name>.png or .jpg
  npm run assets                                        # then bump the asset version

Needs Pillow 11.2+ (AVIF support). Output: public/assets/img/<name>-<width>.(avif|webp), plus og-default.jpg.
Quality is tuned for photos behind text: AVIF q52, WebP q76, metadata stripped.
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/assets/img"
spec = {k: v for k, v in json.loads((ROOT / "scripts/images.json").read_text()).items() if not k.startswith("_")}
src_dir = Path(sys.argv[1]) if len(sys.argv) > 1 else sys.exit(__doc__)
OUT.mkdir(parents=True, exist_ok=True)

def master(name):
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = src_dir / f"{name}{ext}"
        if p.exists():
            return ImageOps.exif_transpose(Image.open(p)).convert("RGB")
    sys.exit(f"missing master for {name} in {src_dir}")

for name, widths in spec.items():
    im = master(name)
    for w in widths:
        w = min(w, im.width)
        h = round(im.height * w / im.width)
        r = im.resize((w, h), Image.LANCZOS)
        r.save(OUT / f"{name}-{w}.avif", quality=52, speed=4)
        r.save(OUT / f"{name}-{w}.webp", quality=76, method=6)
        print(f"{name}-{w}: avif {(OUT / f'{name}-{w}.avif').stat().st_size // 1024} KB, webp {(OUT / f'{name}-{w}.webp').stat().st_size // 1024} KB")

# Social share card (1200x630): the hero photo, darkened on the left, with the academy name.
hero = master("academy-hero-evening-workspace")
card = ImageOps.fit(hero, (1200, 630), Image.LANCZOS, centering=(0.5, 0.45))
shade = Image.new("L", (1200, 630))
ImageDraw.Draw(shade).rectangle((0, 0, 1200, 630), fill=0)
for x in range(1200):
    a = int(235 * max(0.0, 1 - x / 820) + 40)
    ImageDraw.Draw(shade).line((x, 0, x, 630), fill=min(a, 245))
card = Image.composite(Image.new("RGB", card.size, (20, 20, 17)), card, shade)
d = ImageDraw.Draw(card)
d.rectangle((0, 0, 9, 630), fill=(207, 38, 52))
def font(size, bold=True):
    for p in ("/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf" if bold else "/usr/share/fonts/opentype/inter/Inter-Regular.otf",):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default(size)
d.text((72, 70), "ZIONSTAND ACADEMY", font=font(22), fill=(255, 154, 158))
d.text((72, 300), "Practical digital", font=font(76), fill=(255, 255, 255))
d.text((72, 384), "skills for work.", font=font(76), fill=(255, 255, 255))
d.text((72, 500), "Courses, mentorship, events and training", font=font(28, False), fill=(224, 222, 215))
card.save(OUT / "og-default.jpg", quality=84, optimize=True, progressive=True)
print("og-default.jpg", (OUT / "og-default.jpg").stat().st_size // 1024, "KB")
