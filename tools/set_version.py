"""Stamp a version number into the app.

Usage:  python3 tools/set_version.py 11

The number goes into three places that must agree:
  - web/index.html: the app-version tag (shown on the home screen, and what the app
    compares against to notice that a newer version is online)
  - web/index.html: "?v=" on the style sheet and scripts, so the phone can never mix
    files from two versions
  - web/sw.js: the name of the offline copy, so the old copy is thrown away
Run it before committing a change that should reach the phone.
"""
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"


def main() -> None:
    if len(sys.argv) != 2 or not sys.argv[1].isdigit():
        sys.exit(__doc__)
    version = sys.argv[1]

    index = WEB / "index.html"
    html = index.read_text()
    html, n_meta = re.subn(r'(<meta name="app-version" content=")[^"]*(")', rf"\g<1>{version}\g<2>", html)
    html, n_assets = re.subn(r'((?:href="styles\.css|src="js/[a-z]+\.js)(?:\?v=\d+)?)"',
                             lambda m: m.group(1).split("?")[0] + f'?v={version}"', html)
    index.write_text(html)

    sw = WEB / "sw.js"
    code, n_sw = re.subn(r"var CACHE = 'kanji-lite-v\d+';", f"var CACHE = 'kanji-lite-v{version}';", sw.read_text())
    sw.write_text(code)

    if n_meta != 1 or n_assets != 10 or n_sw != 1:
        sys.exit(f"Unexpected number of replacements: tag {n_meta}, files {n_assets}, offline copy {n_sw}")
    print(f"Version set to {version}")


if __name__ == "__main__":
    main()
