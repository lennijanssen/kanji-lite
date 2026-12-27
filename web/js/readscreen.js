/*
 * readscreen.js — the Reading screen: sentences to read, nothing to answer.
 *
 * Where the sentences come from
 *   - WaniKani's own context sentences, but only those whose kanji you have all learned
 *   - the textbook phrases in web/data/book.json, if that file is present on this device
 *
 * What you see
 *   - furigana over words you have not learned to read on WaniKani yet
 *   - a "New words" list under a sentence for words you are not expected to know
 *
 * The logic that decides this lives in reading.js; this file loads the data and draws.
 * app.js opens the screen with WK.readScreen.open(ctx).
 */
(function () {
  'use strict';
  var WK = window.WK;
  var RD = WK.reading;

  var BATCH = 8;
  var SETTINGS_KEY = 'kl_read';
  var SEEN_KEY = 'kl_read_seen';
  var VOCAB_TYPES = ['vocabulary', 'kana_vocabulary'];
  var WEEK = 7 * 24 * 3600 * 1000;

  var memo = null;      // { key, cache } WaniKani data kept while the app stays open
  var bookMemo;         // undefined = not asked yet, null = no book on this device

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loadJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }
  function saveJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full */ }
  }

  /* ---------------- loading ---------------- */

  async function loadBook() {
    if (bookMemo !== undefined) return bookMemo;
    try {
      var res = await fetch('data/book.json', { cache: 'no-cache' });
      var book = res.ok ? await res.json() : null;
      bookMemo = book && Array.isArray(book.items) ? book : null;
    } catch (e) {
      bookMemo = null; // not on this device, or offline: carry on without it
    }
    return bookMemo;
  }

  function mergeSubjects(cache, subjects) {
    subjects.forEach(function (s) {
      var isKanji = s.object === 'kanji';
      var bucket = isKanji ? cache.kanji : cache.vocab;
      if (s.data.hidden_at) { delete bucket[s.id]; return; }
      bucket[s.id] = isKanji ? s.data.characters : RD.slimVocab(s);
    });
  }

  /*
   * Gets the WaniKani vocabulary (slimmed down and kept on the device), the kanji, and
   * what you have learned so far. Only the first visit downloads a lot.
   */
  async function loadWaniKani(ctx, say) {
    var user = ctx.user;
    var api = ctx.backend();
    var granted = (user.subscription && user.subscription.max_level_granted) || 3;
    var vocabLevel = Math.min(granted, user.level + 10); // a little ahead, for words made of kanji you know
    var kanjiLevel = Math.min(granted, user.level);
    var key = 'reading:' + (ctx.demo ? 'demo' : user.id);

    var cache = memo && memo.key === key ? memo.cache : (ctx.demo ? null : await WK.store.get(key));
    if (!cache || cache.v !== 1) cache = { v: 1, vocabLevel: 0, kanjiLevel: 0, fetchedAt: null, vocab: {}, kanji: {} };
    var now = new Date().toISOString();
    var changed = false;

    if (cache.fetchedAt && cache.vocabLevel > 0 && Date.now() - Date.parse(cache.fetchedAt) > WEEK) {
      say('Checking WaniKani for changed vocabulary…');
      await api.getSubjectsBy(
        { types: VOCAB_TYPES.concat('kanji'), minLevel: 1, maxLevel: cache.vocabLevel, updatedAfter: cache.fetchedAt },
        function (page) { mergeSubjects(cache, page); });
      cache.fetchedAt = now;
      changed = true;
    }
    if (vocabLevel > cache.vocabLevel) {
      var done = 0;
      say('Getting WaniKani vocabulary…');
      await api.getSubjectsBy({ types: VOCAB_TYPES, minLevel: cache.vocabLevel + 1, maxLevel: vocabLevel },
        function (page, total) {
          mergeSubjects(cache, page);
          done += page.length;
          say('Getting WaniKani vocabulary… ' + done + (total ? ' of ' + total : ''));
        });
      cache.vocabLevel = vocabLevel;
      cache.fetchedAt = cache.fetchedAt || now;
      changed = true;
    }
    if (kanjiLevel > cache.kanjiLevel) {
      say('Getting your kanji…');
      await api.getSubjectsBy({ types: ['kanji'], minLevel: cache.kanjiLevel + 1, maxLevel: kanjiLevel },
        function (page) { mergeSubjects(cache, page); });
      cache.kanjiLevel = kanjiLevel;
      changed = true;
    }
    memo = { key: key, cache: cache };
    if (changed && !ctx.demo) WK.store.set(key, cache);

    say('Checking what you have learned…');
    var assignments = await api.getStartedAssignments();
    var started = new Set();
    var learnedKanji = new Set();
    assignments.forEach(function (a) {
      var d = a.data;
      if (!d.started_at && !(d.srs_stage > 0)) return;
      if (d.subject_type === 'kanji') {
        if (cache.kanji[d.subject_id]) learnedKanji.add(cache.kanji[d.subject_id]);
      } else {
        started.add(d.subject_id);
      }
    });

    var vocab = [];
    Object.keys(cache.vocab).forEach(function (id) {
      if (cache.vocab[id].l <= granted) vocab.push(cache.vocab[id]); // stay inside what the subscription allows
    });
    return { vocab: vocab, started: started, learnedKanji: learnedKanji };
  }

  /* ---------------- drawing ---------------- */

  var SPEAKER = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 010 7M18 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

  function sentenceHtml(pieces) {
    return pieces.map(function (p) {
      var inner = p.r
        ? '<ruby>' + esc(p.t) + '<rt>' + esc(p.r) + '</rt></ruby>'
        : esc(p.t);
      return p.isNew ? '<span class="nw">' + inner + '</span>' : inner;
    }).join('');
  }

  function cardHtml(s, showEnglish) {
    var words = s.words.length
      ? '<div class="read-words"><div class="read-words-title">New words</div>' +
          s.words.map(function (w) {
            return '<div class="rw">' +
              '<div class="rw-w" lang="ja">' + esc(w.word) + (w.reading ? '<span class="rw-r">' + esc(w.reading) + '</span>' : '') + '</div>' +
              '<div class="rw-m">' + esc(w.meaning) + '<span class="rw-tag">' + esc(w.tag) + '</span></div>' +
            '</div>';
          }).join('') +
        '</div>'
      : '';
    var answer =
      (s.romaji ? '<div class="read-romaji">' + esc(s.romaji) + '</div>' : '') +
      '<div class="read-en-text">' + esc(s.en) + '</div>' +
      (s.note ? '<div class="read-note">' + esc(s.note) + '</div>' : '');
    return '<article class="read-card card src-' + s.source + '">' +
      '<div class="read-meta"><span class="read-src">' + esc(s.label) + '</span>' +
        (s.audio ? '<button type="button" class="icon-btn read-audio" data-audio="' + esc(s.audio) + '" aria-label="Play audio">' + SPEAKER + '</button>' : '') +
      '</div>' +
      '<p class="read-ja" lang="ja">' + sentenceHtml(s.pieces) + '</p>' +
      '<div class="read-en' + (showEnglish ? ' is-open' : '') + '">' +
        '<button type="button" class="read-reveal" data-reveal>Show translation</button>' +
        '<div class="read-answer">' + answer + '</div>' +
      '</div>' +
      words +
    '</article>';
  }

  /* ---------------- the screen ---------------- */

  async function open(ctx) {
    var settings = loadJson(SETTINGS_KEY, {});
    var seen = loadJson(SEEN_KEY, {});
    var alive = function () { return ctx.screen() === 'read' || ctx.screen() === 'loading'; };

    ctx.pushSession();
    ctx.setScreen('loading',
      '<main class="screen center"><div class="spinner" aria-hidden="true"></div>' +
      '<p class="muted" id="rd-progress">Getting sentences ready…</p>' +
      '<p class="muted small" id="rd-hint"></p></main>');
    function say(text) {
      var el = document.getElementById('rd-progress');
      if (el) el.textContent = text;
    }
    var hintTimer = setTimeout(function () {
      var el = document.getElementById('rd-hint');
      if (el) el.textContent = 'The first time takes a little longer. After that it is kept on this device.';
    }, 2500);

    var data, book;
    try {
      var res = await Promise.all([loadWaniKani(ctx, say), loadBook()]);
      data = res[0]; book = res[1];
    } catch (e) {
      clearTimeout(hintTimer);
      if (ctx.screen() !== 'loading') return;
      ctx.toast(ctx.describeError(e), 5000);
      ctx.goHome();
      return;
    }
    clearTimeout(hintTimer);
    if (ctx.screen() !== 'loading') return; // the user went back while it was loading

    var maxUnit = book ? Math.max.apply(null, book.units.map(function (u) { return u.n; })) : 0;
    if (typeof settings.unit !== 'number' || settings.unit > maxUnit) settings.unit = maxUnit;
    if (['all', 'book', 'wk'].indexOf(settings.source) < 0 || !book) settings.source = book ? 'all' : 'wk';

    var pool = { book: [], wk: [] };
    function rebuild() {
      var index = RD.buildIndex({
        vocab: data.vocab, started: data.started, learnedKanji: data.learnedKanji,
        book: book, bookUnit: settings.unit
      });
      pool = RD.collect({ index: index, vocab: data.vocab, book: book, bookUnit: settings.unit });
    }
    rebuild();

    var unitOptions = book ? book.units.map(function (u) {
      return '<option value="' + u.n + '"' + (u.n === settings.unit ? ' selected' : '') + '>' +
        (u.n === 0 ? 'Must-know only' : 'Up to unit ' + u.n) + '</option>';
    }).join('') : '';

    ctx.setScreen('read',
      '<main class="screen read">' +
        '<header class="topbar">' +
          '<button type="button" class="icon-btn" id="rd-close" aria-label="Back to home">' + ctx.icon.close + '</button>' +
          '<div class="read-title">Reading</div>' +
          '<div class="q-stats" id="rd-count"></div>' +
        '</header>' +
        '<section class="read-controls card">' +
          (book
            ? '<div class="seg" id="rd-source" role="group" aria-label="Which sentences">' +
                '<button type="button" data-source="all">Mixed</button>' +
                '<button type="button" data-source="book">Book</button>' +
                '<button type="button" data-source="wk">WaniKani</button>' +
              '</div>' +
              '<label class="read-opt"><span>Book</span><select id="rd-unit">' + unitOptions + '</select></label>'
            : '') +
          '<label class="read-opt"><span>Always show translations</span>' +
            '<input type="checkbox" id="rd-en"' + (settings.en ? ' checked' : '') + '></label>' +
        '</section>' +
        '<div class="read-list" id="rd-list"></div>' +
        '<div class="bottom-bar"><button type="button" class="btn btn-reading btn-grow" id="rd-more">More sentences</button></div>' +
      '</main>');

    var listEl = document.getElementById('rd-list');

    function draw() {
      if (!alive()) return;
      var total = settings.source === 'book' ? pool.book.length
        : settings.source === 'wk' ? pool.wk.length : pool.book.length + pool.wk.length;
      document.getElementById('rd-count').textContent = total + (total === 1 ? ' sentence' : ' sentences');
      var src = document.getElementById('rd-source');
      if (src) {
        Array.prototype.forEach.call(src.children, function (b) {
          b.classList.toggle('is-on', b.getAttribute('data-source') === settings.source);
        });
      }
      var batch = RD.pickBatch(pool, settings.source, seen, BATCH);
      var more = document.getElementById('rd-more');
      more.hidden = total <= BATCH;
      if (!batch.length) {
        listEl.innerHTML = '<div class="read-empty card">' + (settings.source === 'book'
          ? 'No book phrases for this unit.'
          : 'No sentences yet. WaniKani sentences appear here once you have learned all the kanji in them, so this fills up as you do lessons.') + '</div>';
        return;
      }
      listEl.innerHTML = batch.map(function (s) { return cardHtml(s, settings.en); }).join('');
      if (Object.keys(seen).length > 6000) seen = {};
      batch.forEach(function (s) { seen[s.key] = 1; });
      saveJson(SEEN_KEY, seen);
    }

    document.getElementById('rd-close').addEventListener('click', ctx.goHome);
    document.getElementById('rd-more').addEventListener('click', function () {
      draw();
      window.scrollTo(0, 0);
    });
    document.getElementById('rd-en').addEventListener('change', function (ev) {
      settings.en = ev.target.checked;
      saveJson(SETTINGS_KEY, settings);
      Array.prototype.forEach.call(listEl.querySelectorAll('.read-en'), function (el) {
        el.classList.toggle('is-open', settings.en);
      });
    });
    if (book) {
      document.getElementById('rd-source').addEventListener('click', function (ev) {
        var source = ev.target.getAttribute && ev.target.getAttribute('data-source');
        if (!source || source === settings.source) return;
        settings.source = source;
        saveJson(SETTINGS_KEY, settings);
        draw();
      });
      document.getElementById('rd-unit').addEventListener('change', function (ev) {
        settings.unit = Number(ev.target.value);
        saveJson(SETTINGS_KEY, settings);
        rebuild();
        draw();
      });
    }
    listEl.addEventListener('click', function (ev) {
      var btn = ev.target.closest && ev.target.closest('[data-reveal]');
      if (btn) btn.parentNode.classList.add('is-open');
    });

    draw();
  }

  WK.readScreen = {
    open: open,
    // Called on sign-out so one account's data is not shown to the next.
    forget: function () { memo = null; return WK.store.clear(); }
  };
})();
