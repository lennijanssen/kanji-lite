"""Prepares the book word list for the app's Reading button.

Reads   data/nihongo_fun_easy.csv   (made by tools/extract_anki_deck.py)
        data/anki_deck/nihongo_fun_easy.apkg   (for the audio clips)
Writes  web/data/book.json          (words and phrases, with a kana reading for every kanji part)
        web/data/book_audio/*       (one audio clip per entry that has one)

Run from the project folder:
    python3 -I tools/build_book_data.py

web/data/ is in .gitignore: the deck is a compilation of a copyrighted textbook, so these
files stay on your own devices and are not published with the app.
"""
import csv
import json
import re
import shutil
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from extract_anki_deck import DIGRAPH, MONO  # noqa: E402  (kana -> romaji tables)

ROOT = Path(__file__).resolve().parent.parent
CSV = ROOT / "data" / "nihongo_fun_easy.csv"
APKG = ROOT / "data" / "anki_deck" / "nihongo_fun_easy.apkg"
OUT = ROOT / "web" / "data"

KANJI = re.compile(r"[\u3400-\u9fff]")
PLACEHOLDER = re.compile(r"_|(?<![A-Za-z])[AB](?![A-Za-z])")  # "___ をください", "AからBまで"


# ---------------------------------------------------------------------------------------
# Furigana. The deck gives each entry in Japanese and in romaji, but not which reading
# belongs to which kanji. We line the two up: the kana in the Japanese text must match
# the romaji letter by letter, so whatever romaji is left over belongs to the kanji.
# ---------------------------------------------------------------------------------------
KANA_VARIANTS = {
    "は": "(?:ha|wa)", "へ": "(?:he|e)", "を": "(?:o|wo)",   # particles are written differently in romaji
    "う": "(?:u|o)", "い": "(?:i|e)",                        # long vowels: ou -> oo, ei -> ee
    "ん": "(?:n|m)", "っ": "[a-z]?", "ー": "[aiueo]?",
}
ROMAJI_TO_KANA = {v: k for k, v in MONO.items() if k not in "ぢづをぁぃぅぇぉゔ"}
ROMAJI_TO_KANA.update({v: k for k, v in DIGRAPH.items() if k[1] in "ゃゅょ"})
# Long vowels the simple rule ("oo" is おう, "ee" is えい) gets wrong: (kanji, guess) -> correct.
READING_FIXES = {
    ("大", "おう"): "おお",
    ("大阪", "おうさか"): "おおさか",
    ("大盛", "おうも"): "おおも",
    ("遠", "とう"): "とお",
    ("通", "とう"): "とお",
    ("多", "おう"): "おお",
    ("十", "とう"): "とお",
    ("姉", "ねい"): "ねえ",
    ("新大阪", "しんおうさか"): "しんおおさか",
    ("明治通", "めいじどう"): "めいじどお",
}


def to_hiragana(text: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "\u30a1" <= c <= "\u30f6" else c for c in text)


def kana_regex(chunk: str) -> str:
    h, out, i = to_hiragana(chunk), [], 0
    while i < len(h):
        if h[i:i + 2] in DIGRAPH:
            out.append(re.escape(DIGRAPH[h[i:i + 2]]))
            i += 2
            continue
        out.append(KANA_VARIANTS.get(h[i]) or re.escape(MONO.get(h[i], "")))
        i += 1
    return "".join(out)


def romaji_to_kana(piece: str) -> str:
    """One romaji word (book style, e.g. 'kyooshi') -> hiragana ('きょうし')."""
    out, i, last_vowel = [], 0, ""
    while i < len(piece):
        c, nxt = piece[i], piece[i + 1:i + 2]
        if c in "aiueo" and c == last_vowel:          # second half of a long vowel
            out.append({"o": "う", "e": "い"}.get(c, ROMAJI_TO_KANA[c]))
            i, last_vowel = i + 1, ""
            continue
        if c == "n" and (not nxt or nxt not in "aiueoy"):
            out.append("ん")
            i, last_vowel = i + 1, ""
            continue
        if c == "m" and nxt and nxt in "bpm":
            out.append("ん")
            i, last_vowel = i + 1, ""
            continue
        if nxt and c == nxt and c not in "aiueon" or piece[i:i + 3] == "tch":
            out.append("っ")
            i, last_vowel = i + 1, ""
            continue
        for size in (3, 2, 1):
            kana = ROMAJI_TO_KANA.get(piece[i:i + size])
            if kana and i + size <= len(piece):
                out.append(kana)
                last_vowel = piece[i + size - 1]
                i += size
                break
        else:
            return ""  # not romaji we understand
    return "".join(out)


def align(japanese: str, romaji: str):
    """Returns the text cut into parts: plain strings, and [kanji, reading] pairs. None if it fails."""
    if not japanese or not romaji or " / " in japanese or "(" in romaji or "（" in japanese:
        return None
    # the romaji as letters only, remembering where its words start
    letters, starts = [], set()
    for ch in romaji.lower():
        if "a" <= ch <= "z":
            letters.append(ch)
        else:
            starts.add(len(letters))
    target = "".join(letters)
    starts |= {0, len(target)}

    # the Japanese as alternating parts: ("kana", text) / ("kanji", text) / ("other", text)
    parts = []
    for ch in japanese:
        if KANJI.match(ch) or ch == "々" or ch.isdigit():
            kind = "kanji"
        elif "\u3040" <= ch <= "\u30ff":
            kind = "kana"
        elif ch.isascii() and ch.isalpha():
            kind = "latin"
        else:
            kind = "other"
        if parts and parts[-1][0] == kind:
            parts[-1][1] += ch
        else:
            parts.append([kind, ch])

    best = {}

    def solve(pi: int, pos: int):
        """Best (score, readings) for parts[pi:] against target[pos:], or None."""
        key = (pi, pos)
        if key in best:
            return best[key]
        result = None
        if pi == len(parts):
            result = (0, []) if pos == len(target) else None
        else:
            kind, text = parts[pi]
            if kind == "other":
                result = solve(pi + 1, pos)
            elif kind in ("kana", "latin"):
                pattern = re.compile(kana_regex(text) if kind == "kana" else re.escape(text.lower()))
                for end in range(pos, min(len(target), pos + 4 * len(text) + 2) + 1):
                    if pattern.fullmatch(target, pos, end):
                        rest = solve(pi + 1, end)
                        if rest and (result is None or rest[0] > result[0]):
                            result = rest
            else:
                for end in range(pos + 1, min(len(target), pos + 12 * len(text)) + 1):
                    if target[end - 1] not in "aiueon":
                        continue  # a reading ends in a vowel or n
                    rest = solve(pi + 1, end)
                    if not rest:
                        continue
                    score = rest[0] + 2 * (pos in starts) + 2 * (end in starts) - 0.01 * (end - pos)
                    if result is None or score > result[0]:
                        result = (score, [(pos, end)] + rest[1])
        best[key] = result
        return result

    solved = solve(0, 0)
    if not solved:
        return None
    spans = iter(solved[1])
    segments = []
    for kind, text in parts:
        if kind != "kanji":
            if segments and isinstance(segments[-1], str):
                segments[-1] += text
            else:
                segments.append(text)
            continue
        start, end = next(spans)
        cuts = [start] + sorted(c for c in starts if start < c < end) + [end]
        reading = "".join(romaji_to_kana(target[a:b]) for a, b in zip(cuts, cuts[1:]))
        if not reading or any(not romaji_to_kana(target[a:b]) for a, b in zip(cuts, cuts[1:])):
            return None
        for (kanji, wrong), right in READING_FIXES.items():
            if text == kanji and reading.startswith(wrong):
                reading = right + reading[len(wrong):]
        segments.append([text, reading])
    return segments


def full_reading(segments) -> str:
    return "".join(to_hiragana(s) if isinstance(s, str) else s[1] for s in segments)


def unit_number(name: str) -> int:
    """'Must-Know Words and Phrases' -> 0, 'Unit 3 (Shopping)' -> 3."""
    m = re.search(r"Unit (\d+)", name)
    return int(m.group(1)) if m else 0


def variants(text: str) -> list[str]:
    """'（お）くに' -> ['くに', 'おくに'];  'ゼロ／れい' -> ['ゼロ', 'れい'];  '～の左' -> ['の左'].

    The same function is applied to the romaji, so the two lists line up.
    """
    out = []
    for alt in re.split(r"\s*[/／]\s*", text):
        alt = alt.strip().strip("～~-").strip()
        m = re.search(r"[（(]([^（）()]*)[)）]", alt)  # an optional part in brackets
        if m:
            out.append((alt[:m.start()] + alt[m.end():]).strip())
            out.append((alt[:m.start()] + m.group(1) + alt[m.end():]).strip())
        else:
            out.append(alt)
    return out


def word_forms(japanese: str, romaji: str) -> list[list[str]]:
    """Every way a word can appear in a sentence, each paired with its reading in kana ('' if unknown)."""
    jp, ro = variants(japanese), variants(romaji)
    if len(jp) != len(ro):
        ro = [""] * len(jp)
    forms = []
    for form, reading in zip(jp, ro):
        form = re.sub(r"[。？！?!、\s]", "", form)
        if len(form) >= 2 or KANJI.search(form):
            if KANJI.search(form):
                segments = align(form, reading)
                kana = full_reading(segments) if segments else ""
            else:
                kana = to_hiragana(form)
            forms.append([form, kana])
    return forms


def main() -> None:
    if not CSV.exists():
        sys.exit(f"Missing {CSV}. Run tools/extract_anki_deck.py first.")
    rows = list(csv.DictReader(CSV.open(encoding="utf-8")))
    rows.sort(key=lambda r: (unit_number(r["unit"]), int(r["id"])))

    archive = zipfile.ZipFile(APKG) if APKG.exists() else None
    index_of = {name: idx for idx, name in json.loads(archive.read("media")).items()} if archive else {}
    audio_dir = OUT / "book_audio"
    shutil.rmtree(OUT, ignore_errors=True)
    audio_dir.mkdir(parents=True)

    items, seen, units = [], set(), {}
    skipped_duplicates = copied = 0
    for r in rows:
        ja, romaji = r["japanese"].strip(), r["romaji"]
        if not ja:
            continue
        if r["kind"] == "phrase" and "_" not in ja:
            # optional parts in brackets, e.g. カレー（を）ひとつ: write them out
            ja = re.sub(r"[（）()]", "", ja)
            romaji = re.sub(r"\(\s*|\s*\)", lambda m: " " if m.group().strip() == ")" else "", romaji).strip()
            romaji = re.sub(r"\s+", " ", romaji)
        if ja in seen:  # the same entry appears in two units: keep the earliest
            skipped_duplicates += 1
            continue
        seen.add(ja)
        n = unit_number(r["unit"])
        names = units.setdefault(n, [])
        if r["unit"] not in names:
            names.append(r["unit"])

        audio = ""
        first = r["audio"].split(";")[0] if r["audio"] else ""
        if first and first in index_of and not first.lower().endswith(".ogg"):  # iPhones cannot play .ogg
            ext = Path(first).suffix.lower() or ".mp3"
            target = audio_dir / f"{index_of[first]}{ext}"
            target.write_bytes(archive.read(index_of[first]))
            audio = f"data/book_audio/{target.name}"
            copied += 1

        item = {
            "k": "p" if r["kind"] == "phrase" else "w",   # phrase or word
            "n": n,                                        # unit number (0 = must-know section)
            "ja": ja,
            "ro": romaji,
            "en": r["english"],
        }
        if r["note"]:
            item["note"] = r["note"]
        if audio:
            item["a"] = audio
        segments = align(ja, romaji) if KANJI.search(ja) else None
        if segments:
            item["seg"] = segments
        if item["k"] == "w":
            item["f"] = word_forms(ja, romaji)
        elif PLACEHOLDER.search(ja) or " / " in ja:
            item["skip"] = True  # a pattern with a blank or alternatives, not a sentence to read
        items.append(item)

    book = {
        "title": "Nihongo Fun & Easy (2nd edition), from the shared Anki deck",
        "units": [{"n": n, "name": " / ".join(names)} for n, names in sorted(units.items())],
        "items": items,
    }
    (OUT / "book.json").write_text(json.dumps(book, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    words = [i for i in items if i["k"] == "w"]
    phrases = [i for i in items if i["k"] == "p"]
    print(f"wrote {OUT / 'book.json'}")
    print(f"  {len(words)} words, {len(phrases)} phrases ({sum(1 for p in phrases if p.get('skip'))} patterns with blanks left out of reading)")
    print(f"  {skipped_duplicates} duplicates merged, {copied} audio clips copied")
    print("  units:", ", ".join(f"{u['n']}: {u['name']}" for u in book["units"]))
    with_kanji = [i for i in items if KANJI.search(i["ja"])]
    failed = [i for i in with_kanji if "seg" not in i]
    print(f"  kanji readings worked out for {len(with_kanji) - len(failed)} of {len(with_kanji)} entries with kanji")
    for i in failed:
        print("    no reading:", i["ja"], "|", i["ro"])
    if "--review" in sys.argv:  # every kanji reading, for checking by eye
        seen_pairs = set()
        for i in with_kanji:
            for seg in i.get("seg", []):
                if not isinstance(seg, str) and tuple(seg) not in seen_pairs:
                    seen_pairs.add(tuple(seg))
        print("  ", "  ".join(f"{k}={v}" for k, v in sorted(seen_pairs)))


if __name__ == "__main__":
    main()
