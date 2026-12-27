"""Draws the app icons: a white 羽 (feathers) on flat black. No gradients, no glow.

Run:  python3 tools/make_icons.py
Needs Pillow (pip install pillow). Writes PNG files into web/icons/.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "icons"
FONT_CANDIDATES = [
    "/System/Library/Fonts/ヒラギノ角ゴシック W6.ttc",
    "/System/Library/Fonts/ヒラギノ角ゴシック W5.ttc",
    "/System/Library/Fonts/ヒラギノ角ゴシック W3.ttc",
]
KANJI = "羽"
BLACK = (0, 0, 0)
WHITE = (255, 255, 255)
OVERSAMPLE = 4  # draw large, then shrink, so edges come out smooth


def load_font(size: int) -> ImageFont.FreeTypeFont:
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    raise SystemExit("No Japanese font found; edit FONT_CANDIDATES.")


def make_icon(size: int, glyph_scale: float) -> Image.Image:
    """glyph_scale: height of the kanji as a share of the icon."""
    big = size * OVERSAMPLE
    img = Image.new("RGB", (big, big), BLACK)
    draw = ImageDraw.Draw(img)
    font = load_font(round(big * glyph_scale))
    # centre the visible ink of the character, not its text box
    left, top, right, bottom = draw.textbbox((0, 0), KANJI, font=font)
    draw.text(((big - (right - left)) / 2 - left, (big - (bottom - top)) / 2 - top), KANJI, font=font, fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    targets = {
        "icon-192.png": (192, 0.60),
        "icon-512.png": (512, 0.60),
        "apple-touch-icon.png": (180, 0.60),
        "icon-maskable-512.png": (512, 0.46),  # smaller: Android may crop the edges
    }
    for name, (size, scale) in targets.items():
        make_icon(size, scale).save(OUT / name)
        print("wrote", OUT / name)


if __name__ == "__main__":
    main()
