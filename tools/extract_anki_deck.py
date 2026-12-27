"""Reads the Nihongo Fun & Easy Anki deck and writes its words and phrases to a CSV.

An .apkg file is a zip archive that holds a small SQLite database (the notes) and the
audio files. This script only reads the notes; it does not need Anki.

Run from the project folder:
    python3 -I tools/extract_anki_deck.py

Input:   data/anki_deck/nihongo_fun_easy.apkg
Output:  data/nihongo_fun_easy.csv     (one row per note)

The `check` column lists anything about a row that looks off and may need a manual look.
Everything under data/ stays on this computer (it is in .gitignore): the deck is a
compilation of a copyrighted textbook and must not be published with the app.
"""
import csv
import html
import json
import re
import sqlite3
import sys
import tempfile
import zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APKG = ROOT / "data" / "anki_deck" / "nihongo_fun_easy.apkg"
OUT = ROOT / "data" / "nihongo_fun_easy.csv"

# Typos in the deck itself, found by the romaji cross-check or by eye: wrong -> right.
CORRECTIONS = {
    "ホットとアイスががございますが。": "ホットとアイスがございますが。",
    "AでB線にー乗り換えです。": "AでB線に乗り換えです。",
    "会員になりたんですが...": "会員になりたいんですが...",
    "口座を開きたいんですか...": "口座を開きたいんですが...",
    "明治通りを言ってください。": "明治通りを行ってください。",
}
# Typos in the deck's romaji: wrong piece -> right piece.
ROMAJI_CORRECTIONS = {
    "omeashiagari": "omeshiagari",
    "jushoo": "juusho",
    "Soobu-san": "Soobu-sen",
    "chuushajo": "chuushajoo",
    "onegishimasu": "onegaishimasu",
    "san-kai or san-gai": "san-kai",
    "koin rokka": "koin rokkaa",
    "Shoga tte": "Shooga tte",
    "Goshisoosama": "Gochisoosama",
}
# Notes where the deck has no romaji at all.
ROMAJI_MISSING = {
    "そこで止めてください。": "Soko de tomete kudasai.",
}

JAPANESE = re.compile(r"[\u3040-\u30ff\u3400-\u9fff]")       # kana or kanji
KANJI = re.compile(r"[\u3400-\u9fff]")
LATIN = re.compile(r"[A-Za-z]")
SOUND = re.compile(r"\[sound:([^\]]+)\]")
SENTENCE_MARKS = "。？！?!、"


# --- kana -> romaji, used only to cross-check the deck's romaji against its own kana
_ROWS = {
    "": "あいうえお", "k": "かきくけこ", "s": "さしすせそ", "t": "たちつてと", "n": "なにぬねの",
    "h": "はひふへほ", "m": "まみむめも", "r": "らりるれろ", "g": "がぎぐげご", "z": "ざじずぜぞ",
    "d": "だぢづでど", "b": "ばびぶべぼ", "p": "ぱぴぷぺぽ",
}
MONO = {k: c + v for c, row in _ROWS.items() for k, v in zip(row, "aiueo")}
MONO.update({"し": "shi", "ち": "chi", "つ": "tsu", "ふ": "fu", "じ": "ji", "ぢ": "ji", "づ": "zu",
             "や": "ya", "ゆ": "yu", "よ": "yo", "わ": "wa", "を": "o", "ん": "n", "ゔ": "vu",
             "ぁ": "a", "ぃ": "i", "ぅ": "u", "ぇ": "e", "ぉ": "o"})
DIGRAPH = {}
for _k, _c in {"き": "ky", "ぎ": "gy", "に": "ny", "ひ": "hy", "び": "by", "ぴ": "py", "み": "my", "り": "ry",
               "し": "sh", "ち": "ch", "じ": "j"}.items():
    for _small, _v in zip("ゃゅょ", "auo"):
        DIGRAPH[_k + _small] = _c + _v
DIGRAPH.update({"しぇ": "she", "ちぇ": "che", "じぇ": "je", "てぃ": "ti", "でぃ": "di", "でゅ": "dyu",
                "ふぁ": "fa", "ふぃ": "fi", "ふぇ": "fe", "ふぉ": "fo", "うぃ": "wi", "うぇ": "we", "うぉ": "wo",
                "ゔぁ": "va", "ゔぃ": "vi", "ゔぇ": "ve", "ゔぉ": "vo", "とぅ": "tu", "どぅ": "du"})


def kana_to_romaji(text: str) -> str:
    hira = "".join(chr(ord(c) - 0x60) if "\u30a1" <= c <= "\u30f6" else c for c in text)
    out, double, i = [], False, 0
    while i < len(hira):
        pair, c = hira[i:i + 2], hira[i]
        if pair in DIGRAPH:
            r, i = DIGRAPH[pair], i + 2
        elif c == "っ":
            double, i = True, i + 1
            continue
        elif c == "ー":
            r, i = (out[-1][-1] if out else ""), i + 1
        elif c in MONO:
            r, i = MONO[c], i + 1
        else:
            i += 1
            continue
        if double and r:
            r, double = r[0] + r, False
        out.append(r)
    return "".join(out)


def comparable(romaji: str) -> str:
    """Remove spelling differences that do not matter (spaces, long-vowel style, particles)."""
    r = re.sub(r"[^a-z]", "", romaji.lower())
    for a, b in (("tch", "cch"), ("mb", "nb"), ("mp", "np"), ("mm", "nm"), ("ou", "oo"), ("ei", "ee"),
                 ("wa", "ha"), ("wo", "o"), ("he", "e")):
        r = r.replace(a, b)
    return r


def romaji_matches(japanese: str, romaji: str) -> bool | None:
    """True/False for kana-only text; None when it cannot be checked (kanji, digits, Latin)."""
    if KANJI.search(japanese) or LATIN.search(japanese) or re.search(r"[0-9０-９_]", japanese) or not romaji:
        return None
    return comparable(kana_to_romaji(japanese)) == comparable(romaji)


def lines_of(field: str) -> list[str]:
    """Turn a note field (HTML) into clean text lines."""
    text = re.sub(r"(?i)<br\s*/?>|</div>|</p>|</li>", "\n", field)
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text).replace("\u00a0", " ")
    return [re.sub(r"\s+", " ", ln).strip() for ln in text.split("\n") if ln.strip()]


def split_japanese(field: str) -> tuple[str, str, str, list[str]]:
    """Separate the Japanese text from the romaji that the deck stores in the same field."""
    problems = []
    japanese, romaji = [], []
    for line in lines_of(field):
        if JAPANESE.search(line):
            # e.g. "コンビニ (konbini)" on a single line: cut the romaji off the end
            m = re.match(r"^(.*?[\u3040-\u30ff\u3400-\u9fff。？！?!）)」])\s*[(（]?([A-Za-z][A-Za-z0-9 .,'’?!~\-/]*)[)）]?$", line)
            if m and not LATIN.search(m.group(1)):
                japanese.append(m.group(1).strip())
                romaji.append(m.group(2).strip())
            else:
                japanese.append(line)
        else:
            whole = re.fullmatch(r"[(（]([^()（）]*)[)）]", line)
            romaji.append(whole.group(1).strip() if whole else line)
    romaji = [r for r in romaji if r]
    keep = max(len(japanese), 1)
    romaji, extra = romaji[:keep], romaji[keep:]
    jp = " / ".join(japanese)
    jp = CORRECTIONS.get(jp, jp)
    ro = " / ".join(romaji)
    for wrong, right in ROMAJI_CORRECTIONS.items():
        if wrong in ro and right not in ro:
            ro = ro.replace(wrong, right)
    ro = ROMAJI_MISSING.get(jp, ro)
    if not jp:
        problems.append("no Japanese text")
    if LATIN.search(jp):
        problems.append("Latin letters inside the Japanese")
    if len(japanese) > 1:
        problems.append("several Japanese lines")
    if jp and not ro:
        problems.append("no romaji")
    if romaji_matches(jp, ro) is False:
        problems.append("romaji and kana disagree")
    return jp, ro, " ".join(extra), problems


def split_english(field: str) -> tuple[str, str]:
    """First line(s) are the meaning; lines starting with * are the deck's usage notes."""
    meaning, notes = [], []
    for line in lines_of(field):
        (notes if line.startswith("*") or notes else meaning).append(line.lstrip("* ").strip())
    return " ".join(meaning), " ".join(notes)


def main() -> None:
    if not APKG.exists():
        sys.exit(f"Deck not found: {APKG}")
    archive = zipfile.ZipFile(APKG)
    media_names = set(json.loads(archive.read("media")).values())

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "collection.sqlite"
        db_path.write_bytes(archive.read("collection.anki21"))
        con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        decks = {int(k): v["name"] for k, v in json.loads(con.execute("select decks from col").fetchone()[0]).items()}
        deck_of_note = dict(con.execute("select nid, min(did) from cards group by nid"))
        notes = con.execute("select id, flds from notes order by id").fetchall()
        con.close()

    rows = []
    for note_id, flds in notes:
        fields = (flds.split("\x1f") + ["", "", "", ""])[:4]
        if not JAPANESE.search(fields[0]) and JAPANESE.search(fields[1]):
            fields[0], fields[1] = fields[1], fields[0]  # a few notes have front and back swapped
        japanese, romaji, romaji_note, problems = split_japanese(fields[0])
        english, usage = split_english(fields[1])
        extra_note = " ".join(lines_of(fields[3]))
        audio = SOUND.findall(fields[2])
        unit = decks.get(deck_of_note.get(note_id), "").split("::")[-1]

        if not english:
            problems.append("no English")
        if not audio:
            problems.append("no audio")
        elif any(a not in media_names for a in audio):
            problems.append("audio file missing from deck")

        is_phrase = any(ch in japanese for ch in SENTENCE_MARKS) or len(romaji.split()) >= 3
        rows.append({
            "id": note_id,
            "unit": unit,
            "kind": "phrase" if is_phrase else "word",
            "japanese": japanese,
            "romaji": romaji,
            "english": english,
            "note": " ".join(x for x in (usage, romaji_note, extra_note) if x),
            "kanji": "".join(sorted(set(KANJI.findall(japanese)))),
            "audio": ";".join(audio),
            "check": problems,
        })

    # the same Japanese appearing more than once (units overlap)
    seen = Counter(r["japanese"] for r in rows if r["japanese"])
    for r in rows:
        if r["japanese"] and seen[r["japanese"]] > 1:
            r["check"].append("duplicate")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        for r in rows:
            writer.writerow({**r, "check": "; ".join(r["check"])})

    # ---- report
    total = len(rows)
    print(f"{total} notes written to {OUT.relative_to(ROOT)}")
    print("by kind:", dict(Counter(r["kind"] for r in rows)))
    print("by unit:")
    for unit, n in Counter(r["unit"] for r in rows).items():
        print(f"  {n:>4}  {unit}")
    with_kanji = [r for r in rows if r["kanji"]]
    all_kanji = sorted(set("".join(r["kanji"] for r in rows)))
    print(f"rows containing kanji: {len(with_kanji)} of {total}; distinct kanji: {len(all_kanji)}")
    print("".join(all_kanji))
    print("things to check:")
    for problem, n in Counter(p for r in rows for p in r["check"]).most_common():
        print(f"  {n:>4}  {problem}")
    clean = sum(1 for r in rows if not [p for p in r["check"] if p not in ("no audio", "duplicate")])
    print(f"rows whose text parsed cleanly: {clean} of {total}")


if __name__ == "__main__":
    main()
