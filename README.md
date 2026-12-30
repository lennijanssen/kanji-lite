# Kanji Lite

An unofficial, third-party app for WaniKani. It is not made or endorsed by WaniKani.

It does three things: **Reviews**, **Lessons** and **Reading**. One button each. Meaning,
reading and context are shown fully open, so you just scroll.

The name avoids "WaniKani" on purpose: their API rules ask third-party apps not to use it
in the product name. Change `APP_NAME` in `web/js/app.js` (and the titles in
`web/index.html` and `web/manifest.webmanifest`) if you want another name.

## Try it on this Mac

```bash
python3 run_local.py
```

Open http://localhost:8765. Add `?demo` to the address to use made-up data without an account.

## Connect your account

1. On WaniKani open Settings → API Tokens.
2. Generate a token with **assignments:start** and **reviews:create** ticked.
   Without those two, the app can show items but cannot save finished lessons and reviews.
3. Paste it into the app.

The token is stored in the browser on that device only, and is sent only to
`api.wanikani.com`. Each device (and the home-screen app on iPhone) asks for it once.

## One app, three ways to use it

| Where | How | Status |
| --- | --- | --- |
| Website | The `web/` folder is the whole site: plain files, no build step. Put it on any static host. | Live at https://lennijanssen.github.io/kanji-lite/ |
| iPhone | Open the hosted site in Safari → Share → **Add to Home Screen**. It then opens full screen like an app. | Works from the address above. Not yet tried on a real iPhone. |
| Android | Either open the hosted site in Chrome → **Install app**, or build an `.apk` with `python3 android/build_apk.py`. | The `.apk` build is written but untested: this Mac has no Android SDK. |

To try it on a phone before hosting, with phone and Mac on the same Wi-Fi:

```bash
python3 run_local.py --phone
```

## Publishing a new version

The site is served by GitHub Pages from the `gh-pages` branch, which holds a copy of the
`web/` folder. Before committing a change, give it the next version number (the current one
is shown at the bottom of the home screen):

```bash
python3 tools/set_version.py 19
```

After committing, send it to the site with:

```bash
git push origin main
```

```bash
git subtree push --prefix web origin gh-pages
```

The page updates about a minute later. The app checks for a newer version whenever it comes
to the front or shows the home screen, and reloads itself (never in the middle of a session).
The version number at the bottom of the home screen tells you which one is running.

## What is where

| File | What it does |
| --- | --- |
| `web/index.html` | The page. Loads the scripts below. |
| `web/styles.css` | The look. WaniKani's colors are defined at the top. |
| `web/js/kana.js` | Turns typed romaji into kana (`ka` → か). |
| `web/js/check.js` | Decides if an answer is right (typo tolerance, synonyms, on/kun reading check, SRS stage). |
| `web/js/api.js` | Calls the WaniKani API. Saves answers on the device first, then sends them. |
| `web/js/render.js` | Builds the Meaning / Reading / Context sections. |
| `web/js/app.js` | The screens: connect, home, lessons, quiz, done. |
| `web/js/reading.js` | Reading: finds the words in a sentence and decides what gets furigana and what goes in "New words". |
| `web/js/readscreen.js` | Reading: loads the data and draws the screen. |
| `web/js/store.js` | Keeps the downloaded WaniKani vocabulary on the device. |
| `web/data/` | The textbook phrases and audio for Reading. Made by the two scripts below; not in git. |
| `web/js/demo.js` | Made-up data for demo mode. |
| `web/sw.js`, `web/manifest.webmanifest`, `web/icons/` | What makes it installable on a phone. |
| `android/` | Thin Android wrapper that shows `web/` full screen. |
| `tools/test_logic.js` | Tests for typing, answer checking and the reading logic: `node tools/test_logic.js`. |
| `tools/extract_anki_deck.py` | Reads the textbook Anki deck in `data/anki_deck/` into `data/nihongo_fun_easy.csv`. |
| `tools/build_book_data.py` | Turns that CSV into `web/data/book.json` plus audio, and works out the kanji readings. |
| `tools/make_icons.py` | Redraws the icons. |
| `run_local.py` | Local server for trying it out. |

## How it behaves

- **Reviews**: all available reviews, ten in play at a time, meaning and reading asked in
  random order. A finished item is sent to WaniKani right away, so closing mid-session
  loses nothing that was completed.
- **Lessons**: in batches of the size set in your WaniKani settings. Read each item, then a
  short quiz. An item counts as learned once its quiz answers are right.
- **Typing**: romaji becomes kana as you type, as on WaniKani (`nn` → ん, capitals → katakana).
  A Japanese keyboard works too.
- **Phone held sideways**: the question and the answer box sit on the left and the item on
  the right, so both stay above the keyboard. In lessons the information scrolls on the left
  while the item stays put on the right. The home buttons line up in a row.
- **Item stays on top**: when you scroll down to read the information after an answer, the
  item card sticks to the top and shrinks to a slim strip. Scrolling also puts the keyboard
  away. Lessons do the same when the phone is upright. On iOS 26 and later the browser itself
  ties the shrinking to the scroll position; older phones get the same movement from the
  app's code, which follows the finger slightly less closely.
- **Kanji in a word**: for vocabulary, the Reading box says which reading each kanji uses
  (on'yomi = Chinese, kun'yomi = Japanese), notes sound changes such as かみ becoming がみ, and
  lists that kanji's other readings. Words with a special reading (今日, 大人) only list what
  the kanji are usually read as; the app never guesses. After a wrong reading, the answer
  line names the kind of reading too.
- **Review order**: Shuffled, Apprentice first, Lower SRS stages first or Lower levels first,
  the same four the WaniKani website offers. The app follows the WaniKani setting where the
  API reports it; the API only documents two of the four values, so the gear menu on the home
  screen has a "Review order" choice that overrides it on this device. Ten items are in play
  at a time and asked in random order, so any order is followed in groups of ten.
- **Sound**: a short plucked-string sound on a correct answer, built by the browser itself
  (no sound file). Switch it off in the gear menu on the home screen. There is no sound for a
  wrong answer. On an iPhone it follows the silent switch.
- **Question box colours**: the box that says what is asked is apricot for a meaning and teal
  for a reading. These two are the app's own; all other colours are WaniKani's.
- **Level progress**: under the home buttons, how many of the current level's kanji have reached Guru, with a tick at the 90% WaniKani needs for a level-up, plus the radical count. It costs two extra requests when the home screen loads and is simply left out if they fail.
- **Look-alike kanji**: always the last section of an item. For a kanji it lists WaniKani's visually similar kanji; for a word it lists them per kanji of the word.
- **Fonts**: Japanese text uses Hiragino Sans, which is built into the iPhone. In reviews and the lesson quiz each item is drawn in a font picked by chance every time it comes up: Hiragino Sans 60%, Noto Sans JP (the font WaniKani uses) 20%, Zen Old Mincho 10%, Yuji Syuku (brush) 10%. The shares are `CARD_FONTS` in `web/js/check.js`. The three downloaded fonts live in `web/fonts/` as about 120 small pieces each (12.7 MB in all), fetched by `python3 tools/fetch_fonts.py`; a phone only loads the pieces whose characters it shows, and keeps them across versions. All three are under the SIL Open Font License; each folder has its `OFL.txt`. On devices without Hiragino Sans, Noto Sans JP stands in.
- **Spoken reading**: the gear menu has a switch for speaking the reading automatically (after a reading answer in reviews, and on lesson pages). Until the switch is used, the app follows the autoplay settings of the WaniKani account. The audio buttons work either way.
- **Daily lesson limit**: the Lessons button counts down to a number of lessons per day (20 until you change it under the gear; empty means no limit). The button shows only what is left today; how many are unlocked or waiting is listed under the setting in the gear menu. The count comes from WaniKani, so lessons done on the website count too. WaniKani's own daily setting is not available to apps, so this number is the app's.
- **Due-now bar**: a thin bar above the level shows what the due reviews are made of, in WaniKani's stage colours and without numbers.
- **Wrap-up**: the clock button at the top right of a review session stops new items coming in. You finish the items you have already started and get the summary screen, so nothing half-answered is lost. Tap it again to carry on as normal.
- **Verbs without "to"**: typing "meet" when the meaning is "to meet" shakes the box with a reminder instead of counting as wrong, like typing the reading for a meaning does.
- **Stage change**: when a review item is finished, a badge in the new stage's colour rises
  into the corner of the card for a promotion and drops in for a demotion.
- **Reading typed for a meaning**: if a meaning is asked and you type the reading in romaji,
  the box shakes and says so; it does not count as wrong.
- **Wrong answer**: shows the correct answer and the item's information. It counts as
  wrong, as on WaniKani; there is no way to take it back.
- After every answer all information is shown. The half that was asked comes first
  (Meaning after a meaning question, Reading after a reading question), then Context,
  then the other half, then look-alike kanji. Lessons show Meaning, Reading, Context.
- The section you were asked about comes first: after a reading question, Reading is above
  Meaning.
- Only levels your subscription allows are loaded.

## Reading

Sentences to read, nothing to answer. They come from two places:

- **WaniKani**: its own context sentences, but only those where you have learned every
  kanji and at most two words are new to you.
- **Book**: the phrases from the *Nihongo Fun & Easy* Anki deck, up to the unit you pick.

What you see on a sentence:

- **Furigana** over words you have not had as a WaniKani lesson yet.
- **New words** under the sentence (and underlined in it) for words you are not expected to
  know: not learned on WaniKani and not in the book units you have covered.
- **Translation** hidden until you tap it, or always shown if you switch that on. Book
  phrases also show the book's romaji there and have an audio button.

"Learned" means the lesson is done on WaniKani, at any SRS stage. The first visit downloads
the WaniKani vocabulary up to ten levels above yours and keeps a slimmed copy on the device;
later visits only ask what you have learned since.

Japanese has no spaces, so words are found by dictionary lookup (longest match, with verb
and adjective endings). This is good but not perfect: a word outside the dictionary is shown
without furigana, and kana-only words are only recognised when they are in WaniKani or the book.

### The book data

`web/data/` holds a compilation of a copyrighted textbook, so it is kept out of git and must
not be published with a hosted copy of the app. Without it, Reading shows WaniKani sentences
only. To rebuild it from the deck file:

```bash
python3 -I tools/extract_anki_deck.py
python3 -I tools/build_book_data.py
```

## Not included

No dashboard, statistics, extra study, item search, or editing of notes and synonyms
(your existing synonyms are accepted as answers and your notes are shown).
