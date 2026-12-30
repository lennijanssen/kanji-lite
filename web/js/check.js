/*
 * check.js — decides whether a typed answer is correct.
 * Each function returns { result: 'correct' | 'incorrect' | 'invalid', message? }.
 * 'invalid' means "don't count it, let the user try again" (the input shakes).
 */
(function (g) {
  'use strict';
  var WK = (g.WK = g.WK || {});
  var kana = WK.kana;

  function normMeaning(s) {
    return String(s || '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/-/g, ' ')
      .replace(/[.,'’`\/:!?()]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        // transposition ("teh" for "the") counts as one slip
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          cur[j] = Math.min(cur[j], prevPrev[j - 2] + 1);
        }
      }
      var prevPrev = prev;
      prev = cur;
      cur = [];
    }
    return prev[n];
  }

  // How many typos are forgiven, by length of the expected answer.
  function tolerance(len) {
    if (len <= 3) return 0;
    if (len <= 5) return 1;
    if (len <= 7) return 2;
    return 2 + Math.floor(len / 7);
  }

  function digits(s) {
    return (s.match(/\d+/g) || []).join(',');
  }

  function closeEnough(answer, expected) {
    if (answer === expected) return true;
    if (digits(answer) !== digits(expected)) return false;
    return levenshtein(answer, expected) <= tolerance(expected.length);
  }

  function evaluateMeaning(subject, rawAnswer, synonyms) {
    var answer = normMeaning(rawAnswer);
    if (!answer) return { result: 'invalid', message: '' };
    if (kana.hasJapanese(rawAnswer)) {
      return { result: 'invalid', message: 'Type the meaning in English.' };
    }
    var d = subject.data;
    var aux = d.auxiliary_meanings || [];
    var i;
    for (i = 0; i < aux.length; i++) {
      if (aux[i].type === 'blacklist' && normMeaning(aux[i].meaning) === answer) {
        return { result: 'incorrect' };
      }
    }
    var accepted = [];
    (d.meanings || []).forEach(function (m) {
      if (m.accepted_answer) accepted.push(m.meaning);
    });
    aux.forEach(function (m) {
      if (m.type === 'whitelist') accepted.push(m.meaning);
    });
    (synonyms || []).forEach(function (m) { accepted.push(m); });
    for (i = 0; i < accepted.length; i++) {
      if (closeEnough(answer, normMeaning(accepted[i]))) return { result: 'correct' };
    }
    // A verb typed without its "to" ("meet" for "to meet") is a slip as well: the word
    // was known. Remind and let the user type it again.
    if (answer.indexOf('to ') !== 0) {
      for (i = 0; i < accepted.length; i++) {
        var verb = normMeaning(accepted[i]);
        if (verb.indexOf('to ') === 0 && closeEnough(answer, verb.slice(3))) {
          return { result: 'invalid', message: 'This is a verb.' };
        }
      }
    }
    // Typing the reading (in romaji) when the meaning was asked is a slip, not a wrong
    // answer: warn and let the user try again, as WaniKani does.
    var asKana = kana.toHiragana(kana.toKana(String(rawAnswer).toLowerCase().replace(/\s+/g, ''), true));
    var readings = d.readings || [];
    for (i = 0; i < readings.length; i++) {
      if (kana.toHiragana(readings[i].reading) === asKana) {
        return { result: 'invalid', message: 'Looking for the meaning, not the reading.' };
      }
    }
    return { result: 'incorrect' };
  }

  var READING_TYPE = { onyomi: "on'yomi", kunyomi: "kun'yomi", nanori: 'nanori' };

  function evaluateReading(subject, rawAnswer) {
    var typed = kana.toKana(String(rawAnswer || '').replace(/\s+/g, ''), true);
    if (!typed) return { result: 'invalid', message: '' };
    if (!kana.isKanaOnly(typed)) {
      return { result: 'invalid', message: 'Use kana only for the reading.', kana: typed };
    }
    var answer = kana.toHiragana(typed);
    var readings = subject.data.readings || [];
    var i;
    for (i = 0; i < readings.length; i++) {
      if (readings[i].accepted_answer && kana.toHiragana(readings[i].reading) === answer) {
        return { result: 'correct', kana: typed };
      }
    }
    if (subject.object === 'kanji') {
      for (i = 0; i < readings.length; i++) {
        if (!readings[i].accepted_answer && kana.toHiragana(readings[i].reading) === answer) {
          var wanted = readings.filter(function (r) { return r.primary; })[0] ||
            readings.filter(function (r) { return r.accepted_answer; })[0];
          var name = wanted && READING_TYPE[wanted.type];
          return {
            result: 'invalid',
            message: name ? 'Looking for the ' + name + ' reading.' : 'Looking for a different reading.',
            kana: typed
          };
        }
      }
    }
    return { result: 'incorrect', kana: typed };
  }

  // SRS stage after a review, same rule WaniKani uses.
  function nextSrsStage(stage, incorrectTotal) {
    if (!incorrectTotal) return Math.min(9, stage + 1);
    var penalty = stage >= 5 ? 2 : 1;
    return Math.max(1, stage - Math.ceil(incorrectTotal / 2) * penalty);
  }

  // Shown as the category only, as WaniKani does: no "Apprentice 3" or "Guru 2".
  var SRS_NAMES = ['Lesson', 'Apprentice', 'Apprentice', 'Apprentice', 'Apprentice',
    'Guru', 'Guru', 'Master', 'Enlightened', 'Burned'];
  function srsName(stage) { return SRS_NAMES[stage] || ''; }
  function srsGroup(stage) {
    if (stage <= 4) return 'apprentice';
    if (stage <= 6) return 'guru';
    if (stage === 7) return 'master';
    if (stage === 8) return 'enlightened';
    return 'burned';
  }

  /*
   * The order reviews are asked in.
   *   mode  'shuffled' | 'srs' | 'apprentice' | 'levels'
   *   srs         lowest SRS stage first, random within a stage
   *   apprentice  Apprentice items first, everything else random
   *   levels      as WaniKani delivers them (the order the items were unlocked)
   * WaniKani's website offers these four; its API documents only two values for the
   * setting, so the other two are recognised by name in case it reports them.
   */
  function orderFromSetting(value) {
    var v = String(value || '').toLowerCase();
    if (v === 'lower_levels_first') return 'levels';
    if (v.indexOf('apprentice') >= 0) return 'apprentice';
    if (v.indexOf('srs') >= 0) return 'srs';
    return 'shuffled';
  }
  function orderReviews(assignments, mode, random) {
    var rnd = random || Math.random;
    var list = assignments.slice();
    if (mode === 'levels') return list;
    for (var i = list.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = list[i]; list[i] = list[j]; list[j] = t;
    }
    if (mode !== 'srs' && mode !== 'apprentice') return list;
    var rank = function (a) {
      var stage = a.data.srs_stage;
      return mode === 'srs' ? stage : (stage <= 4 ? 0 : 1);
    };
    // decorate with the shuffled position so equal ranks keep their random order
    return list.map(function (a, at) { return { a: a, at: at }; })
      .sort(function (x, y) { return rank(x.a) - rank(y.a) || x.at - y.at; })
      .map(function (x) { return x.a; });
  }

  /**
   * How far the current level has got. subjects: the level's radicals and kanji;
   * assignments: the learner's assignments for them. An item counts as passed once
   * it has reached Guru at any time. WaniKani levels up when 90% of the kanji have passed.
   */
  function levelProgress(subjects, assignments) {
    var passed = {};
    (assignments || []).forEach(function (a) {
      if (a.data && a.data.passed_at) passed[a.data.subject_id] = true;
    });
    var out = { kanji: { total: 0, passed: 0 }, radical: { total: 0, passed: 0 } };
    (subjects || []).forEach(function (s) {
      var bucket = out[s.object];
      if (!bucket || (s.data && s.data.hidden_at)) return;
      bucket.total++;
      if (passed[s.id]) bucket.passed++;
    });
    out.needed = Math.ceil(out.kanji.total * 0.9);
    out.toGo = Math.max(0, out.needed - out.kanji.passed);
    return out;
  }

  // The typefaces a quiz item can be drawn in, and how often each (shares add up to 100).
  // hira = Hiragino Sans, the app's main font; noto = Noto Sans JP, the font WaniKani uses.
  var CARD_FONTS = [
    { id: 'hira', share: 60 },
    { id: 'noto', share: 20 },
    { id: 'mincho', share: 10 },
    { id: 'brush', share: 10 }
  ];
  // r: a random number from 0 up to (not including) 1.
  function pickFont(r) {
    var x = r * 100;
    for (var i = 0; i < CARD_FONTS.length; i++) {
      if (x < CARD_FONTS[i].share) return CARD_FONTS[i].id;
      x -= CARD_FONTS[i].share;
    }
    return CARD_FONTS[0].id;
  }

  /*
   * Daily lesson limit.
   * lessonsToday: how many lessons were started since `since` (a time in ms, normally
   * local midnight). WaniKani's list covers the website and other devices; `localIds`
   * are assignment ids this device started today and may not have sent yet. An
   * assignment in both counts once.
   */
  function lessonsToday(assignments, localIds, since) {
    var seen = {};
    (assignments || []).forEach(function (a) {
      var at = a && a.data && a.data.started_at ? Date.parse(a.data.started_at) : NaN;
      if (at >= since) seen[a.id] = true;
    });
    (localIds || []).forEach(function (id) { seen[id] = true; });
    return Object.keys(seen).length;
  }

  // cap 0 (or nothing) means no limit. left = lessons still open today,
  // waiting = unlocked lessons that have to wait for another day.
  function lessonAllowance(cap, doneToday, unlocked) {
    cap = Math.floor(Number(cap)) || 0;
    if (cap <= 0) return { capped: false, left: unlocked, waiting: 0 };
    var left = Math.max(0, Math.min(unlocked, cap - doneToday));
    return { capped: left < unlocked, left: left, waiting: unlocked - left };
  }

  // What the due reviews are made of, for the bar on the home screen.
  function dueByGroup(assignments) {
    var out = { apprentice: 0, guru: 0, master: 0, enlightened: 0, total: 0 };
    (assignments || []).forEach(function (a) {
      var g = srsGroup(a.data.srs_stage);
      if (a.data.srs_stage >= 1 && g in out) { out[g]++; out.total++; }
    });
    return out;
  }

  WK.check = {
    lessonsToday: lessonsToday,
    lessonAllowance: lessonAllowance,
    dueByGroup: dueByGroup,
    levelProgress: levelProgress,
    pickFont: pickFont,
    orderFromSetting: orderFromSetting,
    orderReviews: orderReviews,
    normMeaning: normMeaning,
    levenshtein: levenshtein,
    evaluateMeaning: evaluateMeaning,
    evaluateReading: evaluateReading,
    nextSrsStage: nextSrsStage,
    srsName: srsName,
    srsGroup: srsGroup
  };
})(typeof window !== 'undefined' ? window : globalThis);
