"""Download the app's Japanese fonts from Google Fonts into web/fonts/.

Usage:  python3 tools/fetch_fonts.py

Google serves a Japanese font as about 120 small pieces, each covering a set of
characters, so a browser only fetches the pieces a page needs. This script copies
those pieces into the app (so the phone never contacts Google) and writes
web/fonts/fonts.css, which tells the browser which piece holds which characters.
It also saves each font's licence text next to it.
Run it again only to add or change a font; the result is committed with the app.
"""
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
OUT = WEB / "fonts"

# family as the app names it, the Google Fonts query, folder name, licence folder on github.com/google/fonts
FONTS = [
    ("Noto Sans JP", "Noto+Sans+JP:wght@100..900", "noto-sans-jp", "notosansjp"),
    ("Zen Old Mincho", "Zen+Old+Mincho:wght@500", "zen-old-mincho", "zenoldmincho"),
    ("Yuji Syuku", "Yuji+Syuku", "yuji-syuku", "yujisyuku"),
]
# Google decides the file format by browser; a current browser name gets the compact woff2 format.
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read()


def main() -> None:
    css_out = ["/* Written by tools/fetch_fonts.py. Fonts from Google Fonts, SIL Open Font License; see the OFL.txt files. */"]
    total = 0
    for family, query, folder, licence in FONTS:
        target = OUT / folder
        target.mkdir(parents=True, exist_ok=True)
        css = get(f"https://fonts.googleapis.com/css2?family={query}&display=swap").decode("utf-8")
        blocks = re.findall(r"@font-face\s*{([^}]*)}", css)
        if not blocks:
            sys.exit(f"No font pieces found for {family}")
        jobs = []
        for i, block in enumerate(blocks):
            url = re.search(r"url\((https://fonts\.gstatic\.com/[^)]+\.woff2)\)", block)
            rng = re.search(r"unicode-range:\s*([^;]+);", block)
            weight = re.search(r"font-weight:\s*([^;]+);", block)
            if not url or not rng or not weight:
                sys.exit(f"Unexpected piece {i} in {family}")
            name = f"{i:03d}.woff2"
            jobs.append((url.group(1), target / name))
            css_out.append(
                "@font-face{font-family:\"%s\";font-style:normal;font-weight:%s;font-display:swap;"
                "src:url(%s/%s) format(\"woff2\");unicode-range:%s}"
                % (family, weight.group(1).strip(), folder, name, rng.group(1).strip().replace(", ", ","))
            )

        def fetch(job):
            url, path = job
            if not path.exists():
                data = get(url)
                if data[:4] != b"wOF2":
                    raise ValueError(f"not a woff2 file: {url}")
                path.write_bytes(data)
            return path.stat().st_size

        with ThreadPoolExecutor(8) as pool:
            size = sum(pool.map(fetch, jobs))
        (target / "OFL.txt").write_bytes(get(f"https://raw.githubusercontent.com/google/fonts/main/ofl/{licence}/OFL.txt"))
        total += size
        print(f"{family}: {len(jobs)} pieces, {size / 1e6:.1f} MB")
    (OUT / "fonts.css").write_text("\n".join(css_out) + "\n")
    print(f"Total {total / 1e6:.1f} MB; fonts.css {(OUT / 'fonts.css').stat().st_size / 1e3:.0f} kB")


if __name__ == "__main__":
    main()
