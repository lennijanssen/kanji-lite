/*
 * app.js — the screens: connect, home, lessons, quiz, done.
 * One screen is shown at a time inside <div id="app">.
 */
(function () {
  'use strict';
  var WK = window.WK;
  var R = WK.render, C = WK.check, K = WK.kana;
  var esc = R.esc;

  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');

  var APP_NAME = 'Kanji Lite';
  var TOKEN_KEY = 'kl_token';
  var WINDOW_SIZE = 10;  // how many items are "in play" at once during a quiz
  var LOAD_CHUNK = 100;  // how many subjects are fetched per request batch

  var S = {
    demo: false,
    user: null,
    subjects: {},      // id -> subject
    subjectReq: {},    // id -> request in flight
    absent: {},        // ids WaniKani did not return
    study: {},         // subject id -> study material data (synonyms, notes)
    studyAsked: {},
    lessonQueue: [],
    pushed: false,     // did we add a browser-history entry for the current session?
    screen: '',
    quiz: null
  };

  function backend() { return S.demo ? WK.demo : WK.api; }
  WK.outbox.backend = backend;

  /* ---------------- small helpers ---------------- */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function noop() {}

  var ICON = {
    close: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    gear: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="5" cy="12" r="1.9" fill="currentColor"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><circle cx="19" cy="12" r="1.9" fill="currentColor"/></svg>',
    clock: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M12 7.6V12l3 2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  var toastTimer = null;
  function toast(text, ms) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 3500);
  }

  function shuffle(list) {
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = list[i]; list[i] = list[j]; list[j] = t;
    }
    return list;
  }

  function describeError(e) {
    if (!e) return 'Something went wrong.';
    if (e.status === 401) return 'WaniKani did not accept the token.';
    if (e.status === 403) return 'Your token is not allowed to do this. Create one with "assignments:start" and "reviews:create" ticked.';
    if (e.status === 0) return 'No connection to WaniKani. Check your internet.';
    return e.message || 'Something went wrong.';
  }

  function levelCap() {
    if (!S.user) return 3;
    var granted = (S.user.subscription && S.user.subscription.max_level_granted) || 3;
    return Math.max(1, Math.min(S.user.level || 1, granted));
  }

  function relTime(date) {
    var mins = Math.round((date.getTime() - Date.now()) / 60000);
    if (mins <= 1) return 'in a minute';
    if (mins < 60) return 'in ' + mins + ' min';
    var hours = Math.round(mins / 60);
    if (hours < 24) return 'in ' + hours + ' h';
    var days = Math.round(hours / 24);
    return 'in ' + days + (days === 1 ? ' day' : ' days');
  }

  function charLenClass(subject) {
    var n = subject.data.characters ? Array.from(subject.data.characters).length : 1;
    return 'len-' + (n > 7 ? 'long' : n);
  }

  /* ---------------- data loading ---------------- */

  // Fetch subjects we do not have yet. Each id is only ever requested once at a time,
  // and ids the server does not return are remembered so they are not asked for again.
  async function ensureSubjects(ids) {
    var waits = [];
    var missing = [];
    var seen = {};
    ids.forEach(function (id) {
      if (S.subjects[id] || S.absent[id] || seen[id]) return;
      seen[id] = true;
      if (S.subjectReq[id]) { waits.push(S.subjectReq[id]); return; }
      missing.push(id);
    });
    if (missing.length) {
      var req = backend().getSubjects(missing).then(function (list) {
        list.forEach(function (s) { S.subjects[s.id] = s; });
        missing.forEach(function (id) {
          delete S.subjectReq[id];
          if (!S.subjects[id]) S.absent[id] = true;
        });
      }, function (e) {
        missing.forEach(function (id) { delete S.subjectReq[id]; });
        throw e;
      });
      missing.forEach(function (id) { S.subjectReq[id] = req; });
      waits.push(req);
    }
    await Promise.all(waits);
  }

  // Synonyms and notes are a nice-to-have: if this fails the session still works.
  async function ensureStudy(ids) {
    var missing = ids.filter(function (id) { return !S.studyAsked[id]; });
    if (!missing.length) return;
    try {
      var list = await backend().getStudyMaterials(missing);
      missing.forEach(function (id) { S.studyAsked[id] = true; });
      list.forEach(function (m) { S.study[m.data.subject_id] = m.data; });
    } catch (e) { /* ignore */ }
  }

  // undefined = not loaded yet, null = not available (missing or hidden on WaniKani)
  function getSubject(id) {
    var s = S.subjects[id];
    if (s) return s.data.hidden_at ? null : s;
    return S.absent[id] ? null : undefined;
  }

  /* ---------------- audio ---------------- */

  var player = null;
  function play(url) {
    if (!url) return;
    try {
      if (!player) player = new Audio();
      player.src = url;
      var p = player.play();
      if (p && p.catch) p.catch(noop);
    } catch (e) { /* ignore */ }
  }
  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest && ev.target.closest('[data-audio]');
    if (btn) play(btn.getAttribute('data-audio'));
  });

  /* ---------------- answer sound ---------------- */

  /*
   * A short plucked-string sound for a correct answer ("Koto" on the sample page).
   * It is not a recording: the browser builds it from a few fading waves each time,
   * so there is no sound file to download.
   */
  // Whether the reading is spoken by itself: after a reading answer in reviews, and on
  // a lesson page. The menu switch decides once it has been used; until then the app
  // follows the autoplay settings of the WaniKani account. kind: 'reviews' | 'lessons'.
  var VOICE_KEY = 'kl_voice';
  function voiceOn(kind) {
    var own = null;
    try { own = localStorage.getItem(VOICE_KEY); } catch (e) {}
    if (own === 'on' || own === 'off') return own === 'on';
    var prefs = (S.user && S.user.preferences) || {};
    return !!prefs[(kind || 'reviews') + '_autoplay_audio'];
  }

  var SOUND_KEY = 'kl_sound';
  var actx = null, soundOut = null;
  function soundOn() {
    try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { return true; }
  }
  function audioCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      if (!actx) {
        actx = new AC();
        soundOut = actx.createGain();
        soundOut.gain.value = 0.7;
        soundOut.connect(actx.destination);
      }
      // phones start it paused, and pause it again after a call or a trip to another app
      if (actx.state !== 'running' && actx.resume) actx.resume().catch(noop);
    } catch (e) { return null; }
    return actx;
  }
  // Phones only allow sound that was started by a tap; call this from one.
  function primeSound() { if (soundOn()) audioCtx(); }
  // One wave that starts at a time, fades in fast and fades out over its length.
  function tone(ctx, o) {
    var osc = ctx.createOscillator();
    var amp = ctx.createGain();
    var end = o.at + o.len;
    osc.type = o.wave || 'sine';
    osc.frequency.setValueAtTime(o.freq, o.at);
    amp.gain.setValueAtTime(0.0001, o.at);
    amp.gain.exponentialRampToValueAtTime(o.vol, o.at + o.attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(amp);
    amp.connect(soundOut);
    osc.start(o.at);
    osc.stop(end + 0.02);
  }
  // A plucked string: woody body plus a short bright click at the start.
  function pluck(ctx, freq, at, len, vol) {
    tone(ctx, { wave: 'triangle', freq: freq, at: at, len: len, vol: vol, attack: 0.003 });
    tone(ctx, { freq: freq * 2, at: at, len: len * 0.35, vol: vol * 0.35, attack: 0.002 });
    tone(ctx, { freq: freq * 3.01, at: at, len: len * 0.12, vol: vol * 0.2, attack: 0.002 });
  }
  function playCorrect() {
    if (!soundOn()) return;
    var ctx = audioCtx();
    if (!ctx) return;
    try {
      var t = ctx.currentTime + 0.02;
      pluck(ctx, 440.00, t, 0.5, 0.42);          // A
      pluck(ctx, 659.25, t + 0.12, 0.9, 0.42);   // E above it
    } catch (e) { /* no sound is better than a broken answer */ }
  }

  /* ---------------- keyboard helper ---------------- */

  // Phones only open the keyboard as a direct result of a tap. Reviews need to load
  // before the answer box exists, so on tap we focus an invisible box right away and
  // hand the keyboard over to the real answer box once it is on screen.
  var primer = null;
  // A phone held sideways. Keep in step with the landscape block in styles.css.
  var PHONE_LANDSCAPE = '(orientation: landscape) and (max-height: 540px) and (min-width: 560px)';
  function sideways() {
    return !!(window.matchMedia && window.matchMedia(PHONE_LANDSCAPE).matches);
  }

  /*
   * Updates. A phone keeps a home-screen app open in the background for days, so the
   * page would otherwise never be loaded again. Whenever the app comes back to the
   * front or shows the home screen, it asks the server which version is current and
   * reloads itself if that is newer. It never reloads in the middle of a session.
   */
  var VERSION = (document.querySelector('meta[name="app-version"]') || {}).content || '';
  var newerVersion = '', lastUpdateCheck = 0;
  function applyUpdate() {
    if (!newerVersion || (S.screen !== 'home' && S.screen !== 'connect')) return;
    try {
      // Reload at most once per ten minutes for the same version, in case the server
      // still hands out the old page.
      var tried = JSON.parse(sessionStorage.getItem('kl_update_try') || 'null');
      if (tried && tried.v === newerVersion && Date.now() - tried.t < 600000) return;
      sessionStorage.setItem('kl_update_try', JSON.stringify({ v: newerVersion, t: Date.now() }));
    } catch (e) { return; }
    location.reload();
  }
  function checkForUpdate() {
    applyUpdate();
    if (!VERSION || !window.fetch || Date.now() - lastUpdateCheck < 60000) return;
    lastUpdateCheck = Date.now();
    fetch('index.html', { cache: 'no-store' }).then(function (res) {
      return res.ok ? res.text() : '';
    }).then(function (html) {
      var m = /<meta name="app-version" content="(\d+)"/.exec(html);
      if (m && m[1] !== VERSION) { newerVersion = m[1]; applyUpdate(); }
    }).catch(noop);
  }

  /*
   * Keeps the item in view while the information under it is scrolled: the card
   * sticks to the top and collapses to a slim strip.
   *
   * The card sits in a "slot" that keeps its full size in the layout, so the page
   * never jumps. To collapse, the slot (a window with hidden overflow) slides up
   * while the card inside slides down by the same amount: the card stays where it
   * is and the window's lower edge cuts it shorter. Only positions change, which a
   * phone can do without redrawing anything.
   *
   * Where the browser can tie an animation to the scroll position (iOS 26 and
   * later), CSS does the moving in step with the scrolling and this code only
   * measures the distances once per answer. Older browsers get the same movement
   * from the scroll event, which trails the finger a little.
   *
   * isOn() says whether pinning applies right now; onScrolled() is told once the
   * page has been scrolled a little.
   */
  function naturalTop(slot) {
    // Where the slot sits when nothing is scrolled or stuck: right under the top bar.
    var bar = slot.previousElementSibling;
    if (!bar) return slot.offsetTop;
    return bar.offsetTop + bar.offsetHeight + (parseFloat(getComputedStyle(slot.parentNode).rowGap) || 0);
  }
  function pinCard(card, isOn, onScrolled) {
    var slot = card.parentNode;
    var screen = slot.parentNode;
    var chars = card.querySelector('.q-chars');
    var byBrowser = !!(window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()'));
    var VARS = ['--pin-from', '--pin-mid', '--pin-to', '--pin-c', '--pin-dy', '--pin-s', '--pin-p'];
    var geo = null, queued = false, done = false;

    function clear() {
      geo = null;
      screen.classList.remove('is-pinned', 'pin-css');
      VARS.forEach(function (name) { screen.style.removeProperty(name); });
      slot.style.transform = card.style.transform = chars.style.transform = '';
    }
    // Once per answer (and when the screen is turned): where the collapse starts and
    // how far everything has to move.
    function measure() {
      if (done) return;
      if (!card.isConnected) { stop(); return; }
      if (!isOn()) { clear(); return; }
      screen.classList.add('is-pinned');
      screen.classList.toggle('pin-css', byBrowser);
      var slim = sideways() ? 48 : 64;
      var c = Math.max(0, slot.offsetHeight - slim);
      var from = Math.max(0, naturalTop(slot) - (parseFloat(getComputedStyle(slot).top) || 0));
      geo = {
        from: from,
        c: c,
        dy: slim / 2 - (chars.offsetTop + chars.offsetHeight / 2),
        s: Math.min(1, (slim - 14) / Math.max(chars.offsetHeight, 1))
      };
      var st = screen.style;
      st.setProperty('--pin-from', from + 'px');
      st.setProperty('--pin-mid', (from + Math.max(c, 2) / 2) + 'px');
      st.setProperty('--pin-to', (from + Math.max(c, 2)) + 'px');
      st.setProperty('--pin-c', c + 'px');
      st.setProperty('--pin-dy', geo.dy.toFixed(1) + 'px');
      st.setProperty('--pin-s', geo.s.toFixed(3));
      frame();
    }
    function frame() {
      queued = false;
      if (done) return;
      if (!card.isConnected) { stop(); return; }
      if (!geo) return;
      if (onScrolled && window.scrollY > 24) onScrolled();
      if (byBrowser) return;
      var p = geo.c ? Math.max(0, Math.min(1, (window.scrollY - geo.from) / geo.c)) : 0;
      var shift = (p * geo.c).toFixed(1);
      slot.style.transform = p ? 'translateY(-' + shift + 'px)' : '';
      card.style.transform = p ? 'translateY(' + shift + 'px)' : '';
      chars.style.transform = p
        ? 'translateY(' + (p * geo.dy).toFixed(1) + 'px) scale(' + (1 - p * (1 - geo.s)).toFixed(3) + ')' : '';
      screen.style.setProperty('--pin-p', p.toFixed(3));
    }
    function later(fn) {
      (window.requestAnimationFrame || setTimeout)(fn);
    }
    function onScroll() {
      if (queued || done || !geo) return;
      queued = true;
      later(frame);
    }
    function onResize() { later(measure); }
    function stop() {
      done = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    measure();
    return { update: measure, stop: stop };
  }

  function primeKeyboard() {
    if (primer || !window.matchMedia || !window.matchMedia('(pointer: coarse)').matches) return;
    primer = document.createElement('input');
    primer.className = 'kb-primer';
    primer.setAttribute('aria-hidden', 'true');
    primer.setAttribute('autocapitalize', 'none');
    primer.setAttribute('autocomplete', 'off');
    primer.setAttribute('autocorrect', 'off');
    primer.tabIndex = -1;
    document.body.appendChild(primer);
    primer.focus({ preventScroll: true });
  }
  function dropPrimer() {
    if (primer) { primer.remove(); primer = null; }
  }

  /* ---------------- navigation ---------------- */

  function pushSession() {
    if (!S.pushed) {
      try { history.pushState({ kl: 'session' }, ''); S.pushed = true; } catch (e) { /* ignore */ }
    }
  }
  function goHome() {
    if (S.pushed) {
      S.pushed = false;
      try { history.back(); } catch (e) { /* ignore */ }
    }
    showHome();
  }
  window.addEventListener('popstate', function () {
    // phone "back" button / swipe while in a session
    if (S.pushed) { S.pushed = false; showHome(); }
  });

  function setScreen(name, html) {
    if (S.quiz) { S.quiz.alive = false; S.quiz = null; }
    S.screen = name;
    app.innerHTML = html;
    window.scrollTo(0, 0);
    if (name !== 'loading' && name !== 'quiz') dropPrimer();
  }

  function brand() {
    return '<div class="brand"><span class="orb" aria-hidden="true"></span><span class="brand-name">' + APP_NAME + '</span></div>';
  }

  function showLoading(text) {
    setScreen('loading', '<main class="screen center"><div class="spinner" aria-hidden="true"></div><p class="muted">' + esc(text) + '</p></main>');
  }

  /* ---------------- connect ---------------- */

  function showConnect(message) {
    setScreen('connect',
      '<main class="screen connect">' +
        brand() +
        '<h1>Reviews and lessons.<br>Nothing else.</h1>' +
        '<p class="muted">An unofficial, third-party app for WaniKani. It is not made or endorsed by WaniKani.</p>' +
        '<form id="c-form" class="card connect-card" autocomplete="off">' +
          '<label for="c-token">Personal access token</label>' +
          '<input id="c-token" class="field" type="text" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Paste your token">' +
          '<p id="c-err" class="err"' + (message ? '' : ' hidden') + '>' + esc(message || '') + '</p>' +
          '<button class="btn btn-primary btn-block" type="submit" id="c-go">Connect</button>' +
        '</form>' +
        '<ol class="steps">' +
          '<li>On WaniKani open <a href="https://www.wanikani.com/settings/personal_access_tokens" target="_blank" rel="noopener noreferrer">Settings → API Tokens</a>.</li>' +
          '<li>Generate a new token and tick <b>assignments:start</b> and <b>reviews:create</b>, so finished lessons and reviews can be saved.</li>' +
          '<li>Paste it here. It stays on this device and is only ever sent to WaniKani.</li>' +
        '</ol>' +
        '<button type="button" class="btn btn-ghost btn-block" id="c-demo">Try the demo without an account</button>' +
      '</main>');

    $('#c-demo').addEventListener('click', enterDemo);
    $('#c-form').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var token = $('#c-token').value.trim();
      var err = $('#c-err');
      if (!token) { err.textContent = 'Paste your token first.'; err.hidden = false; return; }
      var go = $('#c-go');
      go.disabled = true; go.textContent = 'Connecting…';
      WK.api.setToken(token);
      try {
        var user = await WK.api.getUser();
        try { localStorage.setItem(TOKEN_KEY, token); } catch (e) { /* private mode */ }
        S.demo = false; WK.outbox.ephemeral = false;
        S.user = user.data;
        showHome();
      } catch (e) {
        WK.api.setToken('');
        if (S.screen !== 'connect') return;
        go.disabled = false; go.textContent = 'Connect';
        err.textContent = e.status === 401 ? 'That token was not accepted. Check that you copied all of it.' : describeError(e);
        err.hidden = false;
      }
    });
  }

  function enterDemo() {
    S.demo = true;
    WK.outbox.ephemeral = true;
    WK.outbox.clear();
    WK.demo.reset();
    S.user = null; resetCache();
    showHome();
  }

  function resetCache() {
    S.subjects = {}; S.subjectReq = {}; S.absent = {}; S.study = {}; S.studyAsked = {};
  }

  function signOut() {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
    WK.outbox.clear();
    WK.outbox.ephemeral = false;
    WK.api.setToken('');
    WK.readScreen.forget();
    S.demo = false; S.user = null; resetCache();
    showConnect();
  }

  /* ---------------- home ---------------- */

  function showHome() {
    setScreen('home',
      '<main class="screen home">' +
        '<header class="home-top">' + brand() +
          '<button type="button" class="icon-btn" id="h-menu" aria-label="Menu">' + ICON.gear + '</button>' +
        '</header>' +
        '<div class="home-center">' +
          '<p class="hello" id="h-hello">&nbsp;</p>' +
          '<button type="button" class="big-btn big-reviews" id="h-reviews" disabled>' +
            '<span class="big-label">Reviews</span><span class="big-count" id="h-rc">…</span></button>' +
          '<button type="button" class="big-btn big-lessons" id="h-lessons" disabled>' +
            '<span class="big-label">Lessons</span><span class="big-count" id="h-lc">…</span></button>' +
          '<button type="button" class="big-btn big-reading" id="h-reading" disabled>' +
            '<span class="big-label">Reading</span><span class="big-count" lang="ja" aria-hidden="true">読</span></button>' +
          '<div class="due-bar" id="h-due" role="img" hidden></div>' +
          '<div class="level" id="h-level" hidden></div>' +
          '<p class="muted small home-note" id="h-note">&nbsp;</p>' +
          '<div id="h-sync"></div>' +
        '</div>' +
        '<footer class="home-foot">' + (S.demo ? 'Demo mode · made-up data · ' : '') + 'Unofficial third-party app for WaniKani' +
          (VERSION ? ' · v' + esc(VERSION) : '') + '</footer>' +
      '</main>');

    $('#h-menu').addEventListener('click', showMenu);
    checkForUpdate();
    $('#h-reviews').addEventListener('click', startReviews);
    $('#h-lessons').addEventListener('click', startLessons);
    $('#h-reading').addEventListener('click', startReading);
    refreshHome();
  }

  /* Daily lesson limit. The number is the app's own, because WaniKani does not share
     the website's setting. Until you change it, it is 20; empty or 0 means no limit. */
  var CAP_KEY = 'kl_lesson_cap';
  var DAY_KEY = 'kl_lessons_day';
  var DEFAULT_CAP = 20;
  function lessonCap() {
    var v = null;
    try { v = localStorage.getItem(CAP_KEY); } catch (e) {}
    if (v === null) return DEFAULT_CAP;
    return Math.max(0, Math.floor(Number(v)) || 0);
  }
  function dayStart() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  // Lessons this device finished today, by assignment id. Kept so the count is right
  // even before WaniKani has received them. The demo keeps its own in memory.
  var demoDay = { day: '', ids: [] };
  function lessonLog() {
    var day = String(dayStart().getTime());
    var log = null;
    if (S.demo) log = demoDay;
    else try { log = JSON.parse(localStorage.getItem(DAY_KEY) || 'null'); } catch (e) {}
    if (!log || log.day !== day || !Array.isArray(log.ids)) log = { day: day, ids: [] };
    return log;
  }
  function logLesson(id) {
    var log = lessonLog();
    if (log.ids.indexOf(id) < 0) log.ids.push(id);
    if (S.demo) demoDay = log;
    else try { localStorage.setItem(DAY_KEY, JSON.stringify(log)); } catch (e) {}
  }
  // The line under "Lessons per day" in the gear menu.
  function lessonDayText(cap) {
    var d = S.lessonDay;
    if (!d) return '';
    if (!d.unlocked) return 'No lessons unlocked right now.';
    var a = C.lessonAllowance(cap, d.done, d.unlocked);
    if (!cap) return d.unlocked + ' unlocked · no limit';
    if (!a.left) return 'Done for today · ' + a.waiting + ' waiting';
    return a.left + ' left today · ' + d.unlocked + ' unlocked';
  }

  // Never fails: without a connection it falls back to what this device knows.
  async function lessonsDoneToday() {
    var since = dayStart();
    var local = lessonLog().ids;
    try {
      return C.lessonsToday(await backend().getStartedSince(since.toISOString()), local, since.getTime());
    } catch (e) {
      return local.length;
    }
  }

  // The bar above the level: what the due reviews are made of, in WaniKani's stage
  // colours and without numbers. A nice-to-have, left out if it cannot be loaded.
  async function showDueBar(count) {
    var box = $('#h-due');
    if (!box) return;
    if (!count) { box.hidden = true; return; }
    try {
      var g = C.dueByGroup(await backend().getAssignments('reviews', levelCap()));
      box = $('#h-due');
      if (S.screen !== 'home' || !box) return;
      if (!g.total) { box.hidden = true; return; }
      var names = ['apprentice', 'guru', 'master', 'enlightened'];
      box.innerHTML = '';
      names.forEach(function (n) {
        if (!g[n]) return;
        var seg = document.createElement('i');
        seg.className = 'srs-' + n;
        seg.style.flexGrow = g[n];
        box.appendChild(seg);
      });
      box.setAttribute('aria-label', 'Reviews due now: ' + names.map(function (n) { return g[n] + ' ' + n; }).join(', '));
      box.hidden = false;
    } catch (e) { /* the home screen works without it */ }
  }

  // Level progress under the home buttons. A nice-to-have: if it cannot be loaded,
  // the home screen simply goes without it. The level's item list rarely changes,
  // so it is kept for as long as the app stays open.
  var levelItems = { key: '', list: null };
  async function showLevelProgress(level) {
    try {
      var key = (S.demo ? 'demo' : 'wk') + ':' + level;
      if (levelItems.key !== key) {
        levelItems = { key: key, list: await backend().getLevelSubjects(level) };
      }
      var p = C.levelProgress(levelItems.list, await backend().getLevelAssignments(level));
      var box = $('#h-level');
      if (S.screen !== 'home' || !box || !p.kanji.total) return;
      var pct = Math.round((p.kanji.passed / p.kanji.total) * 100);
      var mark = Math.round((p.needed / p.kanji.total) * 100);
      var line = level >= 60 ? '' : (p.toGo
        ? p.toGo + ' more kanji to Guru to level up'
        : 'Enough kanji at Guru to level up');
      if (p.radical.total) line += (line ? ' · ' : '') + 'radicals ' + p.radical.passed + ' of ' + p.radical.total;
      box.innerHTML =
        '<div class="level-head"><span>Level ' + level + '</span>' +
          '<span>' + p.kanji.passed + ' of ' + p.kanji.total + ' kanji passed</span></div>' +
        '<div class="level-bar" role="img" aria-label="' + pct + ' percent of this level\'s kanji passed">' +
          '<div class="level-fill" style="width:' + pct + '%"></div>' +
          (level >= 60 ? '' : '<div class="level-mark" style="left:' + mark + '%"></div>') +
        '</div>' +
        '<p class="level-note">' + esc(line) + '</p>';
      box.hidden = false;
    } catch (e) { /* ignore */ }
  }

  async function refreshHome() {
    if (S.screen !== 'home') return;
    try {
      await WK.outbox.flush();
      var res = await Promise.all([backend().getUser(), backend().getSummary(), lessonsDoneToday()]);
      if (S.screen !== 'home') return;
      S.user = res[0].data;
      var sum = res[1].data;
      var now = Date.now();

      var reviewIds = {};
      (sum.reviews || []).forEach(function (slot) {
        if (new Date(slot.available_at).getTime() > now) return; // only what is due now
        slot.subject_ids.forEach(function (id) { reviewIds[id] = true; });
      });
      var lessonCount = 0;
      (sum.lessons || []).forEach(function (slot) { lessonCount += slot.subject_ids.length; });
      var reviewCount = Object.keys(reviewIds).length;

      $('#h-hello').textContent = 'Level ' + S.user.level + ' · ' + S.user.username;
      $('#h-rc').textContent = reviewCount;
      // daily lesson limit: the button shows what is left of today's number;
      // the details are in the gear menu
      S.lessonDay = { done: res[2], unlocked: lessonCount };
      var allow = C.lessonAllowance(lessonCap(), res[2], lessonCount);
      $('#h-lc').textContent = allow.left;
      $('#h-reviews').disabled = reviewCount === 0;
      $('#h-lessons').disabled = allow.left === 0;
      $('#h-reading').disabled = false;

      var note = '';
      if (S.user.current_vacation_started_at) {
        note = 'Vacation mode is on, so reviews are paused.';
      } else if (reviewCount === 0 && sum.next_reviews_at && new Date(sum.next_reviews_at).getTime() > now) {
        note = 'Next reviews ' + relTime(new Date(sum.next_reviews_at)) + '.';
      } else if (reviewCount === 0 && !sum.next_reviews_at) {
        note = 'No reviews scheduled.';
      }
      $('#h-note').textContent = note || '\u00a0';
      renderSync($('#h-sync'));
      showLevelProgress(S.user.level);
      showDueBar(reviewCount);
    } catch (e) {
      if (S.screen !== 'home') return;
      if (e.status === 401 && !S.demo) { signOut(); showConnect('WaniKani no longer accepts the saved token. Paste a new one.'); return; }
      $('#h-rc').textContent = '–';
      $('#h-lc').textContent = '–';
      $('#h-note').innerHTML = esc(describeError(e)) + ' <button type="button" class="link" id="h-retry">Try again</button>';
      $('#h-retry').addEventListener('click', function () {
        $('#h-note').textContent = 'Loading…';
        refreshHome();
      });
    }
  }

  // Shows whether finished answers are still waiting to be sent.
  function renderSync(el) {
    if (!el) return;
    var st = WK.outbox.state;
    var pending = WK.outbox.pending();
    if (!pending) { el.innerHTML = ''; return; }
    var why = st.error ? describeError(st.error) : 'Sending…';
    el.innerHTML = '<div class="sync-box">' + pending + (pending === 1 ? ' answer is' : ' answers are') +
      ' saved on this device but not yet on WaniKani. ' + esc(why) +
      (st.error ? ' <button type="button" class="link" data-sync-retry>Retry</button>' : '') + '</div>';
    var b = $('[data-sync-retry]', el);
    if (b) b.addEventListener('click', function () { WK.outbox.flush(); });
  }
  WK.outbox.onChange(function () {
    renderSync($('#h-sync'));
    renderSync($('#d-sync'));
  });

  /* ---------------- review order ---------------- */

  var ORDER_KEY = 'kl_order';
  var ORDER_NAMES = { shuffled: 'Shuffled', apprentice: 'Apprentice first', srs: 'Lower SRS stages first', levels: 'Lower levels first' };
  // What WaniKani reports for the account, as one of the four orders.
  function wkOrder() {
    return WK.check.orderFromSetting(S.user && S.user.preferences && S.user.preferences.reviews_presentation_order);
  }
  // 'auto' follows WaniKani; anything else is the choice made in this app's menu.
  function orderChoice() {
    var v = 'auto';
    try { v = localStorage.getItem(ORDER_KEY) || 'auto'; } catch (e) {}
    return ORDER_NAMES[v] ? v : 'auto';
  }
  function reviewOrder() {
    var v = orderChoice();
    return v === 'auto' ? wkOrder() : v;
  }

  function showMenu() {
    var sheet = document.createElement('div');
    sheet.className = 'sheet-wrap';
    var who = S.user ? esc(S.user.username) + ' · level ' + S.user.level : '';
    sheet.innerHTML =
      '<div class="sheet card" role="dialog" aria-label="Menu">' +
        '<p class="sheet-title">' + APP_NAME + '</p>' +
        '<p class="muted small">' + (S.demo ? 'Demo mode with made-up data.' : who) + '</p>' +
        '<label class="sheet-opt sheet-opt-wide"><span>Review order</span><select id="m-order">' +
          '<option value="auto">Same as WaniKani (' + esc(ORDER_NAMES[wkOrder()].toLowerCase()) + ')</option>' +
          Object.keys(ORDER_NAMES).map(function (k) { return '<option value="' + k + '">' + esc(ORDER_NAMES[k]) + '</option>'; }).join('') +
        '</select></label>' +
        '<label class="sheet-opt"><span>Sound for a correct answer</span>' +
          '<input type="checkbox" class="switch" id="m-sound"' + (soundOn() ? ' checked' : '') + '></label>' +
        '<label class="sheet-opt"><span>Speak the reading automatically</span>' +
          '<input type="checkbox" class="switch" id="m-voice"' + (voiceOn('reviews') ? ' checked' : '') + '></label>' +
        '<label class="sheet-opt"><span>Lessons per day</span>' +
          '<input type="number" class="sheet-num" id="m-cap" inputmode="numeric" min="0" max="999" placeholder="No limit" value="' + (lessonCap() || '') + '"></label>' +
        '<p class="muted small sheet-sub" id="m-capinfo">' + esc(lessonDayText(lessonCap())) + '</p>' +
        '<button type="button" class="btn btn-secondary btn-block" data-act="refresh">Refresh</button>' +
        (S.demo
          ? '<button type="button" class="btn btn-secondary btn-block" data-act="signout">Leave demo</button>'
          : '<button type="button" class="btn btn-secondary btn-block" data-act="signout">Sign out and forget token</button>') +
        '<button type="button" class="btn btn-ghost btn-block" data-act="close">Close</button>' +
        '<p class="muted small">Unofficial third-party app. Content belongs to WaniKani.</p>' +
      '</div>';
    document.body.appendChild(sheet);
    var pick = sheet.querySelector('#m-order');
    pick.value = orderChoice();
    pick.addEventListener('change', function () {
      try { localStorage.setItem(ORDER_KEY, pick.value); } catch (e) {}
    });
    var sound = sheet.querySelector('#m-sound');
    sound.addEventListener('change', function () {
      try { localStorage.setItem(SOUND_KEY, sound.checked ? 'on' : 'off'); } catch (e) {}
      playCorrect(); // lets you hear it when switching it on
    });
    var voice = sheet.querySelector('#m-voice');
    voice.addEventListener('change', function () {
      try { localStorage.setItem(VOICE_KEY, voice.checked ? 'on' : 'off'); } catch (e) {}
    });
    var capBox = sheet.querySelector('#m-cap');
    var capWas = lessonCap();
    capBox.addEventListener('input', function () {
      var n = Math.max(0, Math.min(999, Math.floor(Number(capBox.value)) || 0));
      try { localStorage.setItem(CAP_KEY, String(n)); } catch (e) {}
      sheet.querySelector('#m-capinfo').textContent = lessonDayText(n);
    });
    sheet.addEventListener('click', function (ev) {
      var act = ev.target.getAttribute && ev.target.getAttribute('data-act');
      if (ev.target !== sheet && !act) return;
      sheet.remove();
      if (lessonCap() !== capWas && act !== 'refresh' && act !== 'signout') refreshHome();
      if (act === 'refresh') { showHome(); }
      if (act === 'signout') {
        var pending = WK.outbox.pending();
        if (!S.demo && pending && !window.confirm(pending + ' finished answers are not saved to WaniKani yet. Sign out anyway and discard them?')) return;
        signOut();
      }
    });
  }

  /* ---------------- reading ---------------- */

  // The Reading screen lives in readscreen.js; it gets what it needs from here.
  function startReading() {
    if (!S.user) return;
    WK.readScreen.open({
      user: S.user, demo: S.demo, backend: backend, icon: ICON,
      screen: function () { return S.screen; },
      setScreen: setScreen, pushSession: pushSession, goHome: goHome,
      toast: toast, describeError: describeError
    });
  }

  /* ---------------- sessions ---------------- */

  function makeItem(assignment) {
    return {
      a: assignment,
      sid: assignment.data.subject_id,
      subject: null,
      need: { meaning: true, reading: false },
      done: { meaning: false, reading: false },
      wrong: { meaning: 0, reading: 0 }
    };
  }
  function prepItem(item, subject) {
    item.subject = subject;
    item.need.reading = R.hasReading(subject);
  }
  function isComplete(item) {
    return item.done.meaning && (!item.need.reading || item.done.reading);
  }

  // Holds the items of one quiz. Items without loaded subject data wait in `pending`.
  function Session(items, loaded) {
    this.pending = loaded ? [] : items.slice();
    this.ready = loaded ? items.slice() : [];
    this.active = [];
    this.total = items.length;
    this.doneCount = 0;
    this.loading = null;
    this.wrapping = false;
  }
  Session.prototype.loadMore = function () {
    var self = this;
    if (self.loading) return self.loading;
    if (!self.pending.length) return Promise.resolve();
    var batch = self.pending.splice(0, LOAD_CHUNK);
    var ids = batch.map(function (it) { return it.sid; });
    self.loading = Promise.all([ensureSubjects(ids), ensureStudy(ids)]).then(function () {
      batch.forEach(function (it) {
        var s = S.subjects[it.sid];
        if (!s || s.data.hidden_at) { self.total--; return; }
        prepItem(it, s);
        self.ready.push(it);
      });
      self.loading = null;
    }, function (e) {
      self.pending = batch.concat(self.pending);
      self.loading = null;
      throw e;
    });
    return self.loading;
  };
  Session.prototype.fill = function () {
    if (this.wrapping) return;
    while (this.active.length < WINDOW_SIZE && this.ready.length) this.active.push(this.ready.shift());
    if (this.ready.length < WINDOW_SIZE * 2 && this.pending.length && !this.loading) this.loadMore().catch(noop);
  };
  Session.prototype.finished = function () {
    if (this.wrapping) return !this.active.length;
    return !this.active.length && !this.ready.length && !this.pending.length;
  };

  // Wrap-up: no new items come in and the session ends once the items already begun
  // are finished, so nothing half-answered is lost. Items in play that have not been
  // answered at all go back to the front of the queue; `keep` is the one on screen.
  Session.prototype.wrap = function (on, keep) {
    this.wrapping = on;
    if (!on) return;
    var stay = [], back = [];
    this.active.forEach(function (it) {
      var begun = it.done.meaning || it.done.reading || it.wrong.meaning + it.wrong.reading > 0;
      (begun || it === keep ? stay : back).push(it);
    });
    this.active = stay;
    this.ready = back.concat(this.ready);
  };

  async function startReviews() {
    primeKeyboard();
    primeSound();
    showLoading('Loading reviews…');
    try {
      var assignments = await backend().getAssignments('reviews', levelCap());
      if (S.screen !== 'loading') return;
      if (!assignments.length) { showHome(); toast('No reviews available right now.'); return; }
      assignments = WK.check.orderReviews(assignments, reviewOrder());
      var session = new Session(assignments.map(makeItem), false);
      await session.loadMore();
      if (S.screen !== 'loading') return;
      if (!session.ready.length && !session.pending.length) { showHome(); toast('No reviews available right now.'); return; }
      pushSession();
      runQuiz({
        kind: 'reviews',
        session: session,
        onItemDone: function (item) {
          WK.outbox.add({
            type: 'review',
            assignment_id: item.a.id,
            incorrect_meaning_answers: item.wrong.meaning,
            incorrect_reading_answers: item.wrong.reading
          });
        },
        onFinish: function (stats) { showDone('reviews', stats); }
      });
    } catch (e) {
      if (S.screen !== 'loading') return;
      showHome();
      toast(describeError(e), 6000);
    }
  }

  async function startLessons() {
    primeSound();
    showLoading('Loading lessons…');
    try {
      var assignments = await backend().getAssignments('lessons', levelCap());
      if (S.screen !== 'loading') return;
      var ids = assignments.map(function (a) { return a.data.subject_id; });
      await ensureSubjects(ids);
      if (S.screen !== 'loading') return;
      var items = assignments.map(makeItem).filter(function (it) {
        var s = S.subjects[it.sid];
        if (!s || s.data.hidden_at) return false;
        prepItem(it, s);
        return true;
      });
      if (!items.length) { showHome(); toast('No lessons available right now.'); return; }
      var cap = lessonCap();
      var room = cap ? Math.max(0, cap - await lessonsDoneToday()) : items.length;
      if (S.screen !== 'loading') return;
      if (!room) { showHome(); toast('Today\'s ' + cap + ' lessons are done.'); return; }
      // Same order as WaniKani: lower levels first, then the order within the level.
      items.sort(function (x, y) {
        return (x.subject.data.level - y.subject.data.level) ||
          (x.subject.data.lesson_position - y.subject.data.lesson_position) ||
          (x.sid - y.sid);
      });
      // only as many as today's limit still allows
      S.lessonCapHit = items.length > room ? cap : 0;
      S.lessonQueue = items.slice(0, room);
      pushSession();
      nextLessonBatch();
    } catch (e) {
      if (S.screen !== 'loading') return;
      showHome();
      toast(describeError(e), 6000);
    }
  }

  function nextLessonBatch() {
    var size = (S.user && S.user.preferences && S.user.preferences.lessons_batch_size) || 5;
    size = Math.max(1, Math.min(10, size));
    var batch = S.lessonQueue.splice(0, size);
    if (!batch.length) { goHome(); return; }
    var ids = batch.map(function (it) { return it.sid; });
    var related = [];
    batch.forEach(function (it) { related = related.concat(R.relatedIds(it.subject)); });
    var extras = Promise.all([ensureStudy(ids), ensureSubjects(related).then(function () {
      // a word's look-alike kanji are only known once its own kanji are loaded
      var more = [];
      batch.forEach(function (it) { more = more.concat(R.lookalikeIds(it.subject, getSubject)); });
      return ensureSubjects(more);
    }).catch(noop)]);
    showLesson(batch, 0, extras);
  }

  /* ---------------- lesson pages ---------------- */

  function heroHtml(subject) {
    var reading = R.hasReading(subject) && subject.object === 'vocabulary'
      ? '<div class="hero-reading" lang="ja">' + esc(R.primaryReading(subject)) + '</div>' : '';
    return '<div class="q-slot"><section class="q-card hero type-' + R.typeClass(subject) + '">' +
      '<div class="q-type">' + R.typeLabel(subject) + ' · Level ' + subject.data.level + '</div>' +
      '<div class="q-chars ' + charLenClass(subject) + '">' + R.charsHtml(subject) + '</div>' +
      reading +
      '<div class="hero-meaning">' + esc(R.primaryMeaning(subject)) + '</div>' +
      '</section></div>';
  }

  function showLesson(batch, index, extras) {
    var item = batch[index];
    var subject = item.subject;
    var last = index === batch.length - 1;
    var dots = batch.map(function (it, i) {
      return '<span class="dot type-' + R.typeClass(it.subject) + (i === index ? ' is-on' : '') + (i < index ? ' is-past' : '') + '"></span>';
    }).join('');

    function infoHtml() {
      return R.subjectInfo(subject, { study: S.study[subject.id], getSubject: getSubject });
    }

    setScreen('lesson',
      '<main class="screen lesson">' +
        '<header class="topbar">' +
          '<button type="button" class="icon-btn" id="l-close" aria-label="Back to home">' + ICON.close + '</button>' +
          '<div class="dots">' + dots + '</div>' +
          '<div class="q-stats">' + (index + 1) + '/' + batch.length + '</div>' +
        '</header>' +
        heroHtml(subject) +
        '<div class="info" id="l-info">' + infoHtml() + '</div>' +
        '<div class="bottom-bar">' +
          (index > 0 ? '<button type="button" class="btn btn-secondary" id="l-prev">Back</button>' : '') +
          '<button type="button" class="btn btn-primary btn-grow" id="l-next">' + (last ? 'Start quiz' : 'Next') + '</button>' +
        '</div>' +
      '</main>');

    pinCard($('.lesson .hero'), function () { return !sideways(); });
    $('#l-close').addEventListener('click', goHome);
    if (index > 0) $('#l-prev').addEventListener('click', function () { showLesson(batch, index - 1, extras); });
    $('#l-next').addEventListener('click', function () {
      if (!last) { showLesson(batch, index + 1, extras); return; }
      startLessonQuiz(batch);
    });

    // Related items and notes may arrive a moment later; fill them in when they do.
    var shownFor = subject.id;
    extras.then(function () {
      var el = $('#l-info');
      if (S.screen === 'lesson' && el && shownFor === subject.id && el.isConnected) el.innerHTML = infoHtml();
    });

    if (voiceOn('lessons')) play(R.firstAudioUrl(subject));
  }

  function startLessonQuiz(batch) {
    primeSound();
    var items = batch.map(function (it) {
      var fresh = makeItem(it.a);
      prepItem(fresh, it.subject);
      return fresh;
    });
    runQuiz({
      kind: 'lessons',
      session: new Session(shuffle(items), true),
      onItemDone: function (item) {
        logLesson(item.a.id);
        WK.outbox.add({ type: 'start', assignment_id: item.a.id });
      },
      onFinish: function (stats) { showDone('lessons', stats); }
    });
  }

  /* ---------------- quiz ---------------- */

  function runQuiz(cfg) {
    var session = cfg.session;
    setScreen('quiz',
      '<main class="screen quiz">' +
        '<header class="topbar">' +
          '<button type="button" class="icon-btn" id="q-close" aria-label="Back to home">' + ICON.close + '</button>' +
          '<div class="progress"><div class="progress-fill" id="q-bar"></div></div>' +
          '<div class="q-stats" id="q-stats"></div>' +
          (cfg.kind === 'reviews'
            ? '<button type="button" class="icon-btn q-wrap" id="q-wrap" aria-pressed="false" aria-label="Wrap up: finish the items you have started, then stop">' + ICON.clock + '</button>'
            : '') +
        '</header>' +
        '<div class="q-slot"><section class="q-card" id="q-card">' +
          '<div class="q-type" id="q-type"></div>' +
          '<div class="q-chars" id="q-chars"></div>' +
          '<div class="q-srs" id="q-srs" hidden></div>' +
        '</section></div>' +
        '<div class="q-side">' +
        '<div class="q-prompt" id="q-prompt"></div>' +
        '<form class="q-form" id="q-form" autocomplete="off">' +
          '<input class="q-input" id="q-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="go" aria-label="Your answer">' +
          '<button type="submit" class="q-go" id="q-go" aria-label="Submit answer">' + ICON.arrow + '</button>' +
        '</form>' +
        '<p class="q-msg" id="q-msg" aria-live="polite"></p>' +
        '</div>' +
        '<div class="info" id="q-info"></div>' +
        '<div class="bottom-bar" id="q-bottom" hidden>' +
          '<button type="button" class="btn btn-primary btn-grow" id="q-next">Next</button>' +
        '</div>' +
      '</main>');

    var q = S.quiz = {
      alive: true,
      state: 'idle',       // 'asking' | 'answered' | 'waiting'
      cur: null,           // { item, type, result }
      lastItem: null,
      locked: '',
      jpComposing: false,
      stats: { correct: 0, incorrect: 0, done: 0, missed: [] }
    };

    var el = {
      card: $('#q-card'), type: $('#q-type'), chars: $('#q-chars'), srs: $('#q-srs'),
      prompt: $('#q-prompt'), form: $('#q-form'), input: $('#q-input'), msg: $('#q-msg'),
      info: $('#q-info'), bottom: $('#q-bottom'), next: $('#q-next'),
      bar: $('#q-bar'), stats: $('#q-stats'), wrap: $('#q-wrap')
    };

    // Size the character card so the answer box always sits above the keyboard,
    // also on small phones.
    var pin = null;
    var nudges = 0;
    // While a question is open, everything is laid out to fit above the keyboard, so
    // nothing needs scrolling. The iPhone still slides the page up a little when the
    // keyboard opens, which pushes the top bar off the screen and leaves a gap above
    // the keyboard. Put the page back, unless the answer box would then be covered.
    function holdTop() {
      var vv = window.visualViewport;
      if (!q.alive) { if (vv) vv.removeEventListener('scroll', holdTop); return; }
      if (q.state !== 'asking' || nudges >= 8) return;
      var moved = Math.max(window.scrollY, vv ? vv.offsetTop : 0);
      if (moved < 1) return;
      var visible = vv ? vv.height : window.innerHeight;
      var boxBottom = el.form.getBoundingClientRect().bottom + window.scrollY;
      if (boxBottom > visible - 2) return;
      nudges++;
      window.scrollTo(0, 0);
    }
    if (window.visualViewport) window.visualViewport.addEventListener('scroll', holdTop);
    function fit() {
      if (!q.alive) { if (window.visualViewport) window.visualViewport.removeEventListener('resize', fit); return; }
      var visible = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      var top = naturalTop(el.card.parentNode);
      // Upright, the question and answer box sit under the card and need 150px.
      // On its side they sit beside it, so the card may use all the height that
      // the keyboard leaves, but stays compact so the information is close below.
      var h = sideways()
        ? Math.max(92, Math.min(132, Math.round(visible - top - 4)))
        : Math.max(104, Math.min(230, Math.round(visible - top - 150)));
      el.card.parentNode.parentNode.style.setProperty('--card-h', h + 'px');
      if (pin) pin.update();
      holdTop();
    }
    if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);

    function updateProgress() {
      var total = Math.max(session.total, 1);
      el.bar.style.width = Math.round((session.doneCount / total) * 100) + '%';
      var answered = q.stats.correct + q.stats.incorrect;
      var pct = answered ? Math.round((q.stats.correct / answered) * 100) + '% · ' : '';
      if (session.wrapping) {
        // while wrapping up, bar and counter show the few items that are left
        var left = session.active.length;
        el.bar.style.width = Math.round(((q.wrapTotal - left) / Math.max(q.wrapTotal, 1)) * 100) + '%';
        el.stats.textContent = pct + left + ' left';
        return;
      }
      el.stats.textContent = pct + session.doneCount + '/' + session.total;
    }

    function pick() {
      session.fill();
      var pool = session.active;
      if (!pool.length) return null;
      var choices = pool.length > 1 ? pool.filter(function (it) { return it !== q.lastItem; }) : pool;
      var item = choices[Math.floor(Math.random() * choices.length)];
      var types = [];
      if (!item.done.meaning) types.push('meaning');
      if (item.need.reading && !item.done.reading) types.push('reading');
      return { item: item, type: types[Math.floor(Math.random() * types.length)] };
    }

    // Typefaces. Each time an item comes up it is drawn in a font picked by chance
    // (shares in check.js). Fonts arrive in small pieces, so the pieces an item needs
    // are fetched as soon as it enters play; if they are still missing when it comes
    // up, it starts in the main font and changes once they are there.
    var FONT_SPEC = { noto: '500 32px "Noto Sans JP"', mincho: '500 32px "Zen Old Mincho"', brush: '400 32px "Yuji Syuku"' };
    function fontText(item) { return item.subject.data.characters || ''; }
    function fontReady(id, text) {
      if (!FONT_SPEC[id] || !text || !document.fonts) return true;
      try { return document.fonts.check(FONT_SPEC[id], text); } catch (e) { return true; }
    }
    function fontLoad(id, text) {
      if (!FONT_SPEC[id] || !text || !document.fonts) return Promise.resolve();
      try { return document.fonts.load(FONT_SPEC[id], text); } catch (e) { return Promise.resolve(); }
    }
    function showInFont(item) {
      var id = item.font || C.pickFont(Math.random());
      item.font = null; // a fresh draw the next time this item comes up
      var text = fontText(item);
      el.chars.removeAttribute('data-font');
      if (id !== 'hira') { // hira is the card's normal font
        if (fontReady(id, text)) el.chars.setAttribute('data-font', id);
        else {
          var cur = q.cur;
          fontLoad(id, text).then(function () {
            if (q.alive && q.cur === cur) el.chars.setAttribute('data-font', id);
          }, noop);
        }
      }
      // decide and fetch ahead for everything in play, this item's next turn included
      session.active.forEach(function (it) {
        if (!it.font) it.font = C.pickFont(Math.random());
        fontLoad(it.font, fontText(it)).catch(noop);
      });
    }

    function clearAnswerUi() {
      el.form.classList.remove('is-correct', 'is-incorrect', 'shake');
      el.msg.textContent = '';
      el.msg.className = 'q-msg';
      el.info.innerHTML = '';
      el.bottom.hidden = true;
      el.srs.hidden = true;
      el.input.value = '';
    }

    function showQuestion() {
      var item = q.cur.item, type = q.cur.type, subject = item.subject;
      clearAnswerUi();
      el.card.className = 'q-card type-' + R.typeClass(subject);
      el.type.textContent = R.typeLabel(subject);
      el.chars.className = 'q-chars ' + charLenClass(subject);
      el.chars.innerHTML = R.charsHtml(subject);
      showInFont(item);
      var kind = subject.object === 'radical' ? 'Radical' : (subject.object === 'kanji' ? 'Kanji' : 'Vocabulary');
      var what = type === 'reading' ? 'Reading' : (subject.object === 'radical' ? 'Name' : 'Meaning');
      el.prompt.className = 'q-prompt p-' + type;
      el.prompt.innerHTML = esc(kind) + ' <b>' + what + '</b>';
      el.input.placeholder = type === 'reading' ? '答え' : 'Your response';
      el.input.lang = type === 'reading' ? 'ja' : 'en';
      q.state = 'asking';
      updateProgress();
      window.scrollTo(0, 0);
      if (pin) pin.update();
      // the keyboard may still be on its way up; look again once it has settled
      nudges = 0;
      setTimeout(holdTop, 350);
      setTimeout(holdTop, 900);
      el.input.focus({ preventScroll: true });
      dropPrimer();
    }

    async function ask() {
      if (!q.alive) return;
      var next = pick();
      if (next) { q.cur = next; showQuestion(); return; }
      if (session.finished()) { q.alive = false; cfg.onFinish(q.stats); return; }
      // Everything loaded so far is done; wait for the next chunk.
      q.state = 'waiting';
      clearAnswerUi();
      el.chars.innerHTML = '<div class="spinner" aria-hidden="true"></div>';
      el.type.textContent = 'Loading more…';
      el.prompt.innerHTML = '&nbsp;';
      try {
        await session.loadMore();
      } catch (e) {
        if (!q.alive) return;
        el.msg.textContent = describeError(e) + ' Tap Next to try again.';
        el.bottom.hidden = false;
        return;
      }
      if (q.alive) ask();
    }

    function infoHtml(item, type) {
      return {
        html: R.subjectInfo(item.subject, { first: type, study: S.study[item.sid], getSubject: getSubject })
      };
    }

    function showInfo(item, type) {
      var out = infoHtml(item, type);
      el.info.innerHTML = out.html;
      // Related items arrive in up to two rounds. First the item's own, then the
      // look-alikes of its kanji, which are only known once those kanji are loaded.
      var s = item.subject;
      var cur = q.cur;
      (function load(round) {
        var wanted = R.relatedIds(s).concat(R.lookalikeIds(s, getSubject));
        var missing = wanted.filter(function (id) { return getSubject(id) === undefined; });
        if (!missing.length || round > 2) return;
        ensureSubjects(missing).then(function () {
          if (!(q.alive && q.cur === cur && q.state === 'answered')) return;
          el.info.innerHTML = infoHtml(item, type).html;
          showAnswer(item, type);
          load(round + 1);
        }, noop);
      })(1);
    }

    // The line under the answer box. After a wrong reading it also says which kind
    // of reading the answer is, when that is one kind throughout.
    function showAnswer(item, type) {
      var correct = q.cur.result === 'correct';
      el.msg.className = 'q-msg ' + (correct ? 'is-ok' : 'is-bad');
      if (correct) { el.msg.innerHTML = ''; return; }
      var kind = type === 'reading' ? R.kindName(R.readingKind(item.subject, getSubject)) : '';
      el.msg.innerHTML = 'Answer: <b' + (type === 'reading' ? ' lang="ja"' : '') + '>' + esc(answersText(item, type)) + '</b>' +
        (kind ? ' <span class="q-kind">' + esc(kind) + '</span>' : '');
    }

    function completeItem(item) {
      var i = session.active.indexOf(item);
      if (i >= 0) session.active.splice(i, 1);
      session.doneCount++;
      q.stats.done++;
      var wrong = item.wrong.meaning + item.wrong.reading;
      if (wrong) q.stats.missed.push(item);
      if (cfg.kind === 'reviews') {
        var from = item.a.data.srs_stage;
        var to = C.nextSrsStage(from, wrong);
        el.srs.className = 'q-srs srs-' + C.srsGroup(to) + (to > from ? ' is-up' : ' is-down');
        el.srs.textContent = (to > from ? '↑ ' : '↓ ') + C.srsName(to);
        el.srs.hidden = false;
      }
      cfg.onItemDone(item);
    }

    function answersText(item, type) {
      var d = item.subject.data;
      if (type === 'reading') {
        return (d.readings || []).filter(function (x) { return x.accepted_answer; }).map(function (x) { return x.reading; }).join('、');
      }
      return (d.meanings || []).filter(function (x) { return x.accepted_answer; }).map(function (x) { return x.meaning; }).join(', ');
    }

    function submit() {
      if (q.state === 'answered') { advance(); return; }
      if (q.state === 'waiting') { ask(); return; }
      if (q.state !== 'asking') return;
      var item = q.cur.item, type = q.cur.type, subject = item.subject;
      var study = S.study[item.sid];
      var res = type === 'reading'
        ? C.evaluateReading(subject, el.input.value)
        : C.evaluateMeaning(subject, el.input.value, study && study.meaning_synonyms);
      if (res.kana) el.input.value = res.kana;

      if (res.result === 'invalid') {
        el.form.classList.remove('shake');
        void el.form.offsetWidth; // restart the animation
        el.form.classList.add('shake');
        el.msg.className = 'q-msg';
        el.msg.textContent = res.message || '';
        return;
      }

      var correct = res.result === 'correct';
      q.state = 'answered';
      q.cur.result = res.result;
      q.locked = el.input.value;
      if (correct) { item.done[type] = true; q.stats.correct++; playCorrect(); }
      else { item.wrong[type]++; q.stats.incorrect++; }

      el.form.classList.add(correct ? 'is-correct' : 'is-incorrect');
      showAnswer(item, type);

      if (correct && isComplete(item)) completeItem(item);
      showInfo(item, type);
      el.bottom.hidden = false;
      updateProgress();
      if (pin) pin.update();

      if (correct && type === 'reading' && cfg.kind === 'reviews' &&
          voiceOn('reviews')) {
        play(R.firstAudioUrl(subject));
      }
      // A wrong answer is something to read: put the keyboard away.
      if (!correct) el.input.blur();
    }

    function advance() {
      q.lastItem = q.cur ? q.cur.item : null;
      ask();
    }

    el.form.addEventListener('submit', function (ev) { ev.preventDefault(); submit(); });
    el.next.addEventListener('click', function () {
      if (q.state === 'waiting') ask(); else if (q.state === 'answered') advance();
    });
    $('#q-close').addEventListener('click', goHome);
    if (el.wrap) {
      // keep the answer box focused, so the keyboard stays open
      el.wrap.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      el.wrap.addEventListener('click', function () {
        var on = !session.wrapping;
        session.wrap(on, q.cur ? q.cur.item : null);
        q.wrapTotal = session.active.length;
        el.wrap.classList.toggle('is-on', on);
        el.wrap.setAttribute('aria-pressed', String(on));
        updateProgress();
        var n = session.active.length;
        toast(!on ? 'Wrap-up off. New items come in again.'
          : n ? 'Wrapping up: ' + n + (n === 1 ? ' item' : ' items') + ' left to finish.'
          : 'Wrapping up: this was the last one.');
      });
    }

    // Tapping the information puts the keyboard away so there is room to read.
    el.info.addEventListener('click', function (ev) {
      if (!(ev.target.closest && ev.target.closest('[data-audio]'))) el.input.blur();
    });

    el.input.addEventListener('compositionupdate', function (ev) {
      q.jpComposing = K.hasJapanese(ev.data || '');
    });
    el.input.addEventListener('compositionend', function () { q.jpComposing = false; });
    el.input.addEventListener('beforeinput', function (ev) {
      // After answering, the text is locked. Enter must still get through: it means "next".
      if (q.state === 'answered' && ev.cancelable && ev.inputType !== 'insertLineBreak') ev.preventDefault();
    });
    el.input.addEventListener('input', function () {
      if (q.state === 'answered') { el.input.value = q.locked; return; }
      if (q.state !== 'asking') return;
      if (el.msg.textContent) el.msg.textContent = '';
      if (q.cur.type === 'reading' && !q.jpComposing) {
        var v = el.input.value;
        var converted = K.toKana(v, false);
        if (converted !== v) el.input.value = converted;
      }
    });

    fit();
    // Once answered, the item stays on top in a slim form while the information is
    // scrolled. Scrolling also puts the keyboard away: there is something to read.
    pin = pinCard(el.card, function () { return q.alive && q.state === 'answered'; }, function () {
      if (document.activeElement === el.input) el.input.blur();
    });
    q.onEnter = function () {
      if (q.state === 'answered') advance(); else if (q.state === 'waiting') ask();
    };

    ask();
  }

  // Enter moves on even when the answer box is not focused (after a wrong answer).
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' || !S.quiz || !S.quiz.alive) return;
    var t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'BUTTON' || t.tagName === 'A')) return;
    ev.preventDefault();
    S.quiz.onEnter();
  });

  /* ---------------- done ---------------- */

  function showDone(kind, stats) {
    var answered = stats.correct + stats.incorrect;
    var pct = answered ? Math.round((stats.correct / answered) * 100) : 100;
    var left = kind === 'lessons' ? S.lessonQueue.length : 0;
    var nextSize = Math.min(left, (S.user && S.user.preferences && S.user.preferences.lessons_batch_size) || 5);
    var title = kind === 'lessons'
      ? stats.done + (stats.done === 1 ? ' lesson learned' : ' lessons learned')
      : stats.done + (stats.done === 1 ? ' review done' : ' reviews done');
    var missed = '';
    if (stats.missed.length) {
      missed = '<section class="card sec"><h3 class="sec-title">Worth another look</h3><div class="chips">' +
        stats.missed.map(function (it) { return R.chip(it.subject); }).join('') + '</div></section>';
    }
    setScreen('done',
      '<main class="screen done">' +
        '<div class="done-top">' +
          '<div class="done-orb">' + ICON.check + '</div>' +
          '<h1>' + esc(title) + '</h1>' +
          '<p class="muted">' + pct + '% of answers correct' +
            (kind === 'lessons' ? '. They will show up in your reviews soon.' : '.') +
            (kind === 'lessons' && !left && S.lessonCapHit ? ' That is today\'s limit of ' + S.lessonCapHit + '.' : '') + '</p>' +
          '<div id="d-sync"></div>' +
        '</div>' +
        missed +
        '<div class="bottom-bar is-static">' +
          (left ? '<button type="button" class="btn btn-secondary" id="d-home">Home</button>' +
                  '<button type="button" class="btn btn-primary btn-grow" id="d-more">' + (nextSize === 1 ? 'Next lesson' : 'Next ' + nextSize + ' lessons') + '</button>'
                : '<button type="button" class="btn btn-primary btn-grow" id="d-home">Back to home</button>') +
        '</div>' +
      '</main>');
    $('#d-home').addEventListener('click', goHome);
    if (left) $('#d-more').addEventListener('click', nextLessonBatch);
    renderSync($('#d-sync'));
  }

  /* ---------------- start ---------------- */

  window.addEventListener('online', function () { WK.outbox.flush(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    checkForUpdate();
    if (S.screen === 'home') refreshHome();
  });

  function boot() {
    if (/[?&]demo\b/.test(location.search)) { enterDemo(); return; }
    var token = null;
    try { token = localStorage.getItem(TOKEN_KEY); } catch (e) { /* ignore */ }
    if (!token) { showConnect(); return; }
    WK.api.setToken(token);
    showHome();
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(noop);
  }

  boot();
})();
