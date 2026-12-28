/*
 * reading.js — the thinking behind the Reading screen. No network, no page access.
 *
 * Given the words you have learned, it looks at a Japanese sentence and decides
 *   - which words you can already read (shown plain),
 *   - which words need furigana (you have not learned how they are written),
 *   - which words go in the "new words" list (you are not expected to know the meaning).
 *
 * Japanese has no spaces, so words are found by looking them up in a dictionary built
 * from WaniKani's vocabulary and the textbook word list: at each position the longest
 * dictionary word wins. Verbs and adjectives are also found in their conjugated forms.
 */
(function (g) {
  'use strict';
  var WK = (g.WK = g.WK || {});

  var MAX_WORD = 9;

  function isKanji(ch) {
    var c = ch.charCodeAt(0);
    return (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || ch === '々';
  }
  function isHiragana(ch) { var c = ch.charCodeAt(0); return c >= 0x3041 && c <= 0x3096; }
  function isKatakana(ch) { var c = ch.charCodeAt(0); return (c >= 0x30a1 && c <= 0x30fa) || ch === 'ー'; }
  function hasKanji(text) {
    for (var i = 0; i < text.length; i++) if (isKanji(text[i])) return true;
    return false;
  }
  function toHiragana(text) {
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      out += c >= 0x30a1 && c <= 0x30f6 ? String.fromCharCode(c - 0x60) : text[i];
    }
    return out;
  }
  function kanjiOf(text) {
    var out = [];
    for (var i = 0; i < text.length; i++) if (isKanji(text[i]) && text[i] !== '々') out.push(text[i]);
    return out;
  }

  // Short, stable key for a sentence, used to remember which ones were already shown.
  function hash(text) {
    var h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  /*
   * Puts a reading over the kanji only: ('食べ', 'たべ') -> [['食','た'], 'べ'].
   * The kana in the word must appear in the reading; what is left belongs to the kanji.
   */
  function furigana(surface, reading) {
    if (!reading || !hasKanji(surface)) return [surface];
    var parts = []; // {k: true|false, t: text}
    for (var i = 0; i < surface.length; i++) {
      var k = isKanji(surface[i]) || /[0-9０-９]/.test(surface[i]);
      if (parts.length && parts[parts.length - 1].k === k) parts[parts.length - 1].t += surface[i];
      else parts.push({ k: k, t: surface[i] });
    }
    var rx = '^' + parts.map(function (p) {
      return p.k ? '(.+?)' : toHiragana(p.t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('') + '$';
    var m = toHiragana(reading).match(new RegExp(rx));
    if (!m) return [[surface, reading]];
    var n = 1;
    return parts.map(function (p) { return p.k ? [p.t, m[n++]] : p.t; });
  }

  /* ---------------- slimming WaniKani subjects ---------------- */

  // Keeps only what the Reading screen needs from a vocabulary subject.
  function slimVocab(subject) {
    var d = subject.data;
    var readings = (d.readings || []).slice().sort(function (a, b) { return (b.primary ? 1 : 0) - (a.primary ? 1 : 0); })
      .map(function (r) { return r.reading; });
    var meanings = (d.meanings || []).slice().sort(function (a, b) { return (b.primary ? 1 : 0) - (a.primary ? 1 : 0); })
      .map(function (m) { return m.meaning; });
    return {
      id: subject.id,
      c: d.characters || '',
      r: readings,
      m: meanings,
      l: d.level,
      p: d.parts_of_speech || [],
      s: (d.context_sentences || []).map(function (s) { return [s.ja, s.en]; })
    };
  }

  /* ---------------- verb and adjective endings ---------------- */

  var GODAN = {
    'う': 'わいうえおっ', 'く': 'かきくけこいっ', 'ぐ': 'がぎぐげごい', 'す': 'さしすせそ', 'つ': 'たちつてとっ',
    'ぬ': 'なにぬねのん', 'ぶ': 'ばびぶべぼん', 'む': 'まみむめもん', 'る': 'らりるれろっ'
  };
  var ICHIDAN_NEXT = 'るまてたなられよろずちそさ';
  var ADJ_NEXT = 'いくかけさそ';
  var E_OR_I_ROW = 'いきぎしじちぢにひびぴみりえけげせぜてでねへべぺめれ';

  // Which kana may follow the stem of this word when it is conjugated? '' = it does not conjugate.
  function endingsFor(word, partsOfSpeech) {
    var last = word[word.length - 1];
    if (!isHiragana(last) || word.length < 2) return '';
    if (word === '来る') return 'まてたそならよされ'; // irregular
    var pos = partsOfSpeech.join(' ').toLowerCase();
    if (/い.?adjective|i.?adjective/.test(pos) && last === 'い') return ADJ_NEXT;
    if (pos.replace(/adverb/g, '').indexOf('verb') < 0) return '';
    if (!GODAN[last]) return '';
    if (pos.indexOf('ichidan') >= 0) return ICHIDAN_NEXT;
    if (pos.indexOf('godan') >= 0) return GODAN[last];
    // Type not stated: allow both when the word looks like an ichidan verb (…eる / …iる).
    if (last === 'る' && word.length >= 2 && E_OR_I_ROW.indexOf(word[word.length - 2]) >= 0) return ICHIDAN_NEXT + GODAN['る'];
    return GODAN[last];
  }

  // 来る changes the reading of its kanji when conjugated.
  function kuruStemReading(next) {
    if ('まてたそ'.indexOf(next) >= 0) return 'き';
    if ('ならよさ'.indexOf(next) >= 0) return 'こ';
    return 'く';
  }

  /* ---------------- dictionary ---------------- */

  function meaningsOverlap(wkMeanings, english) {
    var text = ' ' + english.toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    return wkMeanings.some(function (m) {
      var key = m.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      return key && text.indexOf(' ' + key + ' ') >= 0;
    });
  }

  /*
   * opts: {
   *   vocab:       slimmed WaniKani vocabulary (see slimVocab)
   *   started:     Set of WaniKani subject ids whose lesson you have done
   *   learnedKanji:Set of kanji characters you have learned on WaniKani
   *   book:        the textbook data (web/data/book.json) or null
   *   bookUnit:    highest textbook unit you have studied
   * }
   */
  function buildIndex(opts) {
    var forms = new Map();   // text containing kanji -> [candidate]
    var kana = new Map();    // kana-only text        -> entry
    var started = opts.started || new Set();
    var bookUnit = opts.bookUnit == null ? 99 : opts.bookUnit;

    // What the textbook has taught so far, by spelling and by reading.
    var bookKnown = new Map(); // hiragana -> [english]
    var bookWords = [];
    ((opts.book && opts.book.items) || []).forEach(function (item) {
      if (item.k !== 'w') return;
      (item.f || []).forEach(function (form) {
        var entry = {
          src: 'book', word: form[0], reading: form[1] || '', meaning: item.en, unit: item.n,
          readable: false, meaningKnown: item.n <= bookUnit
        };
        bookWords.push(entry);
        if (entry.meaningKnown) {
          [toHiragana(form[0]), form[1]].forEach(function (key) {
            if (!key) return;
            if (!bookKnown.has(key)) bookKnown.set(key, []);
            bookKnown.get(key).push(item.en);
          });
        }
      });
    });

    // A WaniKani word counts as known from the book when the book has the same spelling,
    // or the same reading with a matching meaning (父 on WaniKani, ちち "my father" in the book).
    function knownFromBook(word, readings, meanings) {
      if (bookKnown.has(toHiragana(word))) return true;
      return readings.some(function (r) {
        return (bookKnown.get(r) || []).some(function (english) { return meaningsOverlap(meanings, english); });
      });
    }

    function addForm(text, candidate) {
      if (!forms.has(text)) forms.set(text, []);
      forms.get(text).push(candidate);
    }

    (opts.vocab || []).forEach(function (v) {
      var word = v.c;
      if (!word || /[〜~～]/.test(word)) return; // prefixes, suffixes and counters would match everywhere
      var isStarted = started.has(v.id);
      var entry = {
        src: 'wk', id: v.id, word: word, reading: v.r[0] || '', meaning: v.m.slice(0, 2).join(', '), level: v.l,
        readable: isStarted, meaningKnown: isStarted || knownFromBook(word, v.r, v.m)
      };
      if (!hasKanji(word)) {
        if (!kana.has(word)) kana.set(word, entry);
        return;
      }
      addForm(word, { entry: entry, reading: entry.reading, stem: false });
      var endings = endingsFor(word, v.p);
      var stem = word.slice(0, -1);
      if (endings && hasKanji(stem) && entry.reading.slice(-1) === word.slice(-1)) {
        addForm(stem, {
          entry: entry, reading: entry.reading.slice(0, -1), stem: true, next: endings,
          kuru: word === '来る'
        });
      }
    });

    bookWords.forEach(function (entry) {
      if (hasKanji(entry.word)) {
        var list = forms.get(entry.word);
        if (list) {
          // WaniKani has the same word: it now also counts as known from the book.
          if (entry.meaningKnown) list.forEach(function (c) { if (!c.stem) c.entry.meaningKnown = true; });
        } else if (entry.reading) {
          addForm(entry.word, { entry: entry, reading: entry.reading, stem: false });
        }
      } else {
        var existing = kana.get(entry.word);
        if (existing) { if (entry.meaningKnown) existing.meaningKnown = true; }
        else kana.set(entry.word, entry);
      }
    });

    return { forms: forms, kana: kana, learnedKanji: opts.learnedKanji || new Set() };
  }

  /* ---------------- finding the words in a sentence ---------------- */

  var PARTICLES = 'はがをにでともへやかの、。？！?!「」 　';

  function pickCandidate(list, text, start, end) {
    var prev = start > 0 ? text[start - 1] : '';
    var next = end < text.length ? text[end] : '';
    var single = end - start === 1;
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.stem) {
        if (!next || c.next.indexOf(next) < 0) continue;      // not a conjugated form here
        if (single && prev && isKanji(prev)) continue;         // part of a longer kanji word
        return c;                                              // a fitting conjugation beats a noun
      }
      // A one-kanji word inside a longer run of kanji is usually read differently there.
      if (single && ((prev && isKanji(prev)) || (next && isKanji(next)))) continue;
      if (!best) best = c;
    }
    return best;
  }

  /*
   * Returns { tokens, unresolved }.
   *   tokens:     [{start, end, entry, reading}] in order, never overlapping
   *   unresolved: number of kanji that belong to no recognised word
   */
  function analyze(text, index) {
    var tokens = [];
    var n = text.length;
    var covered = new Array(n).fill(false);
    var i = 0;
    while (i < n) {
      var found = null;
      for (var len = Math.min(MAX_WORD, n - i); len >= 1 && !found; len--) {
        var list = index.forms.get(text.substr(i, len));
        if (!list) continue;
        var c = pickCandidate(list, text, i, i + len);
        if (c) {
          found = {
            start: i, end: i + len, entry: c.entry,
            reading: c.kuru ? kuruStemReading(text[i + len] || '') : c.reading
          };
        }
      }
      if (found) {
        tokens.push(found);
        for (var k = found.start; k < found.end; k++) covered[k] = true;
        i = found.end;
      } else {
        i++;
      }
    }

    var unresolved = 0;
    for (i = 0; i < n; i++) if (isKanji(text[i]) && !covered[i]) unresolved++;

    // Kana words: whole katakana runs, and hiragana words that start at a likely word boundary.
    i = 0;
    while (i < n) {
      if (covered[i]) { i++; continue; }
      var ch = text[i];
      if (isKatakana(ch)) {
        var j = i;
        while (j < n && isKatakana(text[j]) && !covered[j]) j++;
        var kata = index.kana.get(text.slice(i, j));
        if (kata) tokens.push({ start: i, end: j, entry: kata, reading: '' });
        i = j;
        continue;
      }
      if (isHiragana(ch)) {
        var atBoundary = i === 0 || !isHiragana(text[i - 1]) || PARTICLES.indexOf(text[i - 1]) >= 0;
        var hit = null;
        if (atBoundary) {
          var runEnd = i;
          while (runEnd < n && isHiragana(text[runEnd]) && !covered[runEnd]) runEnd++;
          for (var l2 = Math.min(MAX_WORD, runEnd - i); l2 >= 2 && !hit; l2--) {
            var wholeRun = (i === 0 || !isHiragana(text[i - 1])) && i + l2 === runEnd;
            if (l2 < 3 && !wholeRun) continue;
            var e = index.kana.get(text.substr(i, l2));
            if (e) hit = { start: i, end: i + l2, entry: e, reading: '' };
          }
        }
        if (hit) { tokens.push(hit); i = hit.end; continue; }
      }
      i++;
    }
    tokens.sort(function (a, b) { return a.start - b.start; });
    return { tokens: tokens, unresolved: unresolved };
  }

  /* ---------------- turning a sentence into something to show ---------------- */

  function newWords(tokens) {
    var seen = {}, out = [];
    tokens.forEach(function (t) {
      var e = t.entry;
      if (e.meaningKnown) return;
      var key = e.src + ':' + e.word;
      if (seen[key]) return;
      seen[key] = true;
      out.push({
        word: e.word, reading: hasKanji(e.word) ? e.reading : '', meaning: e.meaning,
        tag: e.src === 'wk' ? 'WaniKani level ' + e.level : 'Book unit ' + e.unit
      });
    });
    return out;
  }

  // Display pieces: {t: text, r: reading or '', isNew: goes in the new-words list}
  function piecesFromTokens(text, tokens) {
    var out = [], pos = 0;
    function plain(to) { if (to > pos) out.push({ t: text.slice(pos, to), r: '', isNew: false }); pos = to; }
    tokens.forEach(function (t) {
      if (t.start < pos) return;
      plain(t.start);
      var surface = text.slice(t.start, t.end);
      var isNew = !t.entry.meaningKnown;
      if (t.entry.readable || !hasKanji(surface)) {
        out.push({ t: surface, r: '', isNew: isNew });
      } else {
        furigana(surface, t.reading).forEach(function (part) {
          if (typeof part === 'string') out.push({ t: part, r: '', isNew: isNew });
          else out.push({ t: part[0], r: part[1], isNew: isNew });
        });
      }
      pos = t.end;
    });
    plain(text.length);
    return out;
  }

  /*
   * A WaniKani context sentence. Returns null when it is not for you yet:
   * it has a kanji you have not learned, or too many words you cannot read.
   */
  function prepareWaniKani(ja, en, host, index, maxUnread) {
    var chars = kanjiOf(ja);
    for (var i = 0; i < chars.length; i++) if (!index.learnedKanji.has(chars[i])) return null;
    var a = analyze(ja, index);
    var unread = a.tokens.filter(function (t) { return !t.entry.readable && hasKanji(ja.slice(t.start, t.end)); }).length;
    if (unread > (maxUnread == null ? 2 : maxUnread)) return null;
    return {
      key: 'w' + hash(ja), source: 'wk', ja: ja, en: en,
      label: 'WaniKani · ' + host.c + ' · level ' + host.l,
      pieces: piecesFromTokens(ja, a.tokens), words: newWords(a.tokens),
      unread: unread, unresolved: a.unresolved
    };
  }

  /*
   * A textbook phrase. Its kanji readings were worked out beforehand (item.seg);
   * furigana is hidden over the parts you have learned to read on WaniKani.
   */
  function prepareBook(item, unitName, index) {
    var ja = item.ja;
    var a = analyze(ja, index);
    var readable = new Array(ja.length).fill(false);
    var isNewAt = new Array(ja.length).fill(false);
    a.tokens.forEach(function (t) {
      for (var k = t.start; k < t.end; k++) {
        if (t.entry.readable) readable[k] = true;
        if (!t.entry.meaningKnown) isNewAt[k] = true;
      }
    });
    var pieces = [];
    if (item.seg) {
      var pos = 0;
      item.seg.forEach(function (seg) {
        var text = typeof seg === 'string' ? seg : seg[0];
        var reading = typeof seg === 'string' ? '' : seg[1];
        var known = true, anyNew = false;
        for (var k = pos; k < pos + text.length; k++) {
          if (isKanji(ja[k]) && !readable[k]) known = false;
          if (isNewAt[k] && isKanji(ja[k])) anyNew = true;
        }
        pieces.push({ t: text, r: reading && !known ? reading : '', isNew: anyNew });
        pos += text.length;
      });
    } else {
      pieces = piecesFromTokens(ja, a.tokens);
    }
    return {
      key: 'b' + hash(ja), source: 'book', ja: ja, en: item.en, romaji: item.ro || '', note: item.note || '',
      audio: item.a || '', label: 'Book · ' + unitName,
      pieces: pieces, words: newWords(a.tokens),
      unread: pieces.filter(function (p) { return p.r; }).length, unresolved: 0
    };
  }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = list[i]; list[i] = list[j]; list[j] = t;
    }
    return list;
  }

  /*
   * Everything you could read right now.
   * opts: { index, vocab, book, bookUnit, vocabLevel } -> { book: [sentence], wk: [sentence] }
   */
  function collect(opts) {
    var out = { book: [], wk: [] };
    var seenText = {};
    if (opts.book) {
      var unitName = {};
      (opts.book.units || []).forEach(function (u) { unitName[u.n] = u.n === 0 ? 'Must-know phrases' : 'Unit ' + u.n; });
      opts.book.items.forEach(function (item) {
        if (item.k !== 'p' || item.skip || item.n > opts.bookUnit || seenText[item.ja]) return;
        seenText[item.ja] = true;
        out.book.push(prepareBook(item, unitName[item.n] || 'Unit ' + item.n, opts.index));
      });
    }
    (opts.vocab || []).forEach(function (v) {
      if (opts.vocabLevel && v.l > opts.vocabLevel) return;
      v.s.forEach(function (pair) {
        if (!pair[0] || seenText[pair[0]]) return;
        var s = prepareWaniKani(pair[0], pair[1], v, opts.index, 2);
        if (s) { seenText[pair[0]] = true; out.wk.push(s); }
      });
    });
    return out;
  }

  /*
   * Picks the next batch: sentences you have not seen come first.
   * source: 'all' | 'book' | 'wk'.  seen: object used as a set of sentence keys.
   */
  function pickBatch(pool, source, seen, size) {
    function fresh(list) {
      var a = shuffle(list.filter(function (s) { return !seen[s.key]; }));
      var b = shuffle(list.filter(function (s) { return seen[s.key]; }));
      return a.concat(b);
    }
    var book = source === 'wk' ? [] : fresh(pool.book);
    var wk = source === 'book' ? [] : fresh(pool.wk);
    var out = [];
    // Mixed: roughly two WaniKani sentences for each book phrase, as far as both last.
    var wantBook = source === 'all' ? Math.min(book.length, Math.max(Math.round(size * 0.4), size - wk.length)) : size;
    out = book.slice(0, wantBook).concat(wk.slice(0, size - Math.min(wantBook, book.length)));
    return shuffle(out.slice(0, size));
  }

  /*
   * Which reading each kanji of a word uses.
   *   word      the word as written, e.g. '人口'
   *   reading   how it is read, e.g. 'じんこう'
   *   readings  per kanji, its own readings: { '人': [{ reading: 'にん', type: 'onyomi' }, ...] }
   * Returns one entry per kanji, in order:
   *   { ch, used, base, type, changed, others }
   *   used     the kanji's share of this word's reading ('びと' in 人々)
   *   base     the kanji's own reading it comes from ('ひと'), or '' if two fit
   *   type     'onyomi' | 'kunyomi' | 'nanori'
   *   changed  true when the sound shifted inside the word (ひと to びと, がく to がっ)
   *   others   the kanji's readings this word does not use
   * Returns null when the word's reading cannot be divided among its kanji with the
   * readings given (special readings such as 今日 = きょう), or when two ways of dividing
   * it disagree about the kind of reading. It never guesses.
   */
  var VOICED = {
    'か': 'が', 'き': 'ぎ', 'く': 'ぐ', 'け': 'げ', 'こ': 'ご',
    'さ': 'ざ', 'し': 'じ', 'す': 'ず', 'せ': 'ぜ', 'そ': 'ぞ',
    'た': 'だ', 'ち': 'ぢじ', 'つ': 'づず', 'て': 'で', 'と': 'ど',
    'は': 'ばぱ', 'ひ': 'びぴ', 'ふ': 'ぶぷ', 'へ': 'べぺ', 'ほ': 'ぼぽ'
  };
  function soundVariants(reading, first, last) {
    // [text as it may sound inside a word, number of sound changes]
    var heads = [[reading, 0]];
    var v = VOICED[reading[0]];
    if (!first && v) for (var i = 0; i < v.length; i++) heads.push([v[i] + reading.slice(1), 1]);
    if (last) return heads;
    var out = heads.slice();
    heads.forEach(function (h) {
      // a final つ, ち, く or き can turn into a small っ before the next sound
      if (h[0].length > 1 && 'つちくき'.indexOf(h[0][h[0].length - 1]) >= 0) out.push([h[0].slice(0, -1) + 'っ', h[1] + 1]);
    });
    return out;
  }
  function splitByKanji(word, reading, readings) {
    var target = toHiragana(String(reading || ''));
    var chars = [];
    var i;
    for (i = 0; i < word.length; i++) {
      var ch = word[i];
      if (ch === '々') {
        if (!chars.length || !chars[chars.length - 1].kanji) return null;
        chars.push({ kanji: chars[chars.length - 1].kanji, ch: ch });
      } else if (isKanji(ch)) {
        if (!readings[ch] || !readings[ch].length) return null;
        chars.push({ kanji: ch, ch: ch });
      } else if (isHiragana(ch) || isKatakana(ch)) {
        chars.push({ kana: toHiragana(ch) });
      }
      // anything else (a wave dash, a digit) is not pronounced from kanji: skip it
    }
    if (!chars.some(function (c) { return c.kanji; })) return null;

    var found = [];
    function walk(ci, ri, cost, parts) {
      if (found.length > 200) return;
      if (ci === chars.length) {
        if (ri === target.length) found.push({ cost: cost, parts: parts });
        return;
      }
      var c = chars[ci];
      if (c.kana) {
        if (target[ri] === c.kana) walk(ci + 1, ri + 1, cost, parts);
        return;
      }
      readings[c.kanji].forEach(function (r) {
        var base = toHiragana(r.reading);
        soundVariants(base, ci === 0, ci === chars.length - 1).forEach(function (v) {
          if (target.substr(ri, v[0].length) !== v[0]) return;
          walk(ci + 1, ri + v[0].length, cost + v[1],
            parts.concat([{ ch: c.ch, kanji: c.kanji, used: v[0], base: base, type: r.type, changed: v[1] > 0 }]));
        });
      });
    }
    walk(0, 0, 0, []);
    if (!found.length) return null;

    var best = Math.min.apply(null, found.map(function (f) { return f.cost; }));
    var top = found.filter(function (f) { return f.cost === best; });
    var result = top[0].parts.map(function (p) { return { ch: p.ch, kanji: p.kanji, used: p.used, base: p.base, type: p.type, changed: p.changed }; });
    for (i = 1; i < top.length; i++) {
      for (var k = 0; k < result.length; k++) {
        var other = top[i].parts[k];
        if (other.type !== result[k].type || other.used !== result[k].used) return null;
        if (other.base !== result[k].base) result[k].base = '';
      }
    }
    result.forEach(function (p) {
      p.others = readings[p.kanji].filter(function (r) { return toHiragana(r.reading) !== (p.base || p.used); })
        .map(function (r) { return { reading: r.reading, type: r.type }; });
      delete p.kanji;
    });
    return result;
  }

  WK.reading = {
    splitByKanji: splitByKanji,
    isKanji: isKanji, hasKanji: hasKanji, toHiragana: toHiragana, kanjiOf: kanjiOf, hash: hash,
    furigana: furigana, slimVocab: slimVocab, endingsFor: endingsFor,
    buildIndex: buildIndex, analyze: analyze,
    prepareWaniKani: prepareWaniKani, prepareBook: prepareBook, collect: collect, pickBatch: pickBatch
  };
})(typeof window !== 'undefined' ? window : globalThis);
