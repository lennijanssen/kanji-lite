"""Draws the app icons (a glossy blue orb with the kanji 字 on a dark background).

Run:  python3 tools/make_icons.py
Needs Pillow (pip install pillow). Writes PNG files into web/icons/.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "icons"
FONT_CANDIDATES = [
    "/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc",
    "/System/Library/Fonts/ヒラギノ角ゴシック W5.ttc",
    "/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc",
]
BG = (6, 7, 10)


def load_font(size: int) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    raise SystemExit("No Japanese font found; edit FONT_CANDIDATES.")


def radial(size: int, center, radius: float, stops) -> Image.Image:
    """A radial gradient. stops = [(position 0..1, (r, g, b, a)), ...]."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = img.load()
    cx, cy = center
    for y in range(size):
        for x in range(size):
            t = min(((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 / radius, 1.0)
            for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
                if p0 <= t <= p1:
                    k = (t - p0) / (p1 - p0) if p1 > p0 else 0
                    px[x, y] = tuple(round(a + (b - a) * k) for a, b in zip(c0, c1))
                    break
    return img


def make_icon(size: int, orb_scale: float) -> Image.Image:
    s = 256  # draw small, then scale up smoothly (keeps this script fast)
    img = Image.new("RGBA", (s, s), BG + (255,))

    # soft blue glow behind the orb
    glow = radial(s, (s / 2, s / 2), s * 0.62, [(0, (53, 126, 235, 150)), (1, (53, 126, 235, 0))])
    img.alpha_composite(glow)

    # the orb: light at the top left, deep blue at the edge
    r = s * orb_scale
    orb = radial(
        s,
        (s / 2 - r * 0.28, s / 2 - r * 0.38),
        r * 1.55,
        [(0, (196, 222, 255, 255)), (0.42, (93, 155, 255, 255)), (1, (36, 96, 214, 255))],
    )
    mask = Image.new("L", (s * 4, s * 4), 0)
    ImageDraw.Draw(mask).ellipse(
        [(s / 2 - r) * 4, (s / 2 - r) * 4, (s / 2 + r) * 4, (s / 2 + r) * 4], fill=255
    )
    mask = mask.resize((s, s), Image.LANCZOS)
    img.paste(orb, (0, 0), mask)

    img = img.resize((size, size), Image.LANCZOS)

    # the kanji, with a soft shadow, drawn at full size so it stays crisp
    font = load_font(round(size * orb_scale * 1.12))
    cx = cy = size / 2
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((cx, cy + size * 0.012), "字", font=font, fill=(10, 50, 130, 150), anchor="mm")
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(size * 0.012)))
    ImageDraw.Draw(img).text((cx, cy), "字", font=font, fill=(255, 255, 255, 255), anchor="mm")
    return img.convert("RGB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    targets = {
        "icon-192.png": (192, 0.36),
        "icon-512.png": (512, 0.36),
        "apple-touch-icon.png": (180, 0.36),
        "icon-maskable-512.png": (512, 0.29),  # smaller orb: Android may crop the edges
    }
    for name, (size, scale) in targets.items():
        make_icon(size, scale).save(OUT / name)
        print("wrote", OUT / name)


if __name__ == "__main__":
    main()
