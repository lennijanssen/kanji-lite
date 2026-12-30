/*
 * api.js — talks to the WaniKani API (v2, revision 20170710).
 * Docs: https://docs.api.wanikani.com/20170710/
 *
 * WK.api     — the real backend (needs a personal access token)
 * WK.outbox  — saves finished reviews/lessons locally first, then sends them,
 *              so nothing is lost if the connection drops mid-session.
 */
(function (g) {
  'use strict';
  var WK = (g.WK = g.WK || {});
  var BASE = 'https://api.wanikani.com/v2/';
  var REVISION = '20170710';
  var token = '';

  function ApiError(status, message) {
    this.name = 'ApiError';
    this.status = status; // 0 = could not reach the server
    this.message = message || 'Request failed';
  }
  ApiError.prototype = Object.create(Error.prototype);

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  async function request(method, url, body) {
    if (url.indexOf('https://') !== 0) url = BASE + url;
    var headers = { Authorization: 'Bearer ' + token, 'Wanikani-Revision': REVISION };
    var init = { method: method, headers: headers };
    if (body) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      init.body = JSON.stringify(body);
    }
    for (var attempt = 0; ; attempt++) {
      var res;
      try {
        res = await fetch(url, init);
      } catch (e) {
        throw new ApiError(0, 'No connection to WaniKani.');
      }
      if (res.status === 429 && attempt < 6) {
        // Rate limit is 60 requests a minute; wait until the window resets.
        var reset = Number(res.headers.get('RateLimit-Reset')) * 1000;
        var wait = reset ? reset - Date.now() + 500 : 5000;
        await sleep(Math.min(Math.max(wait, 1000), 65000));
        continue;
      }
      if (res.status >= 500 && attempt < 2) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      var json = null;
      try { json = await res.json(); } catch (e) { /* empty body */ }
      if (!res.ok) {
        throw new ApiError(res.status, (json && json.error) || 'WaniKani answered with error ' + res.status + '.');
      }
      return json;
    }
  }

  // Collections come in pages; follow next_url until there is none.
  async function collection(url) {
    var out = [];
    while (url) {
      var page = await request('GET', url);
      out = out.concat(page.data || []);
      url = page.pages && page.pages.next_url;
    }
    return out;
  }

  function chunks(list, size) {
    var out = [];
    for (var i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
  }

  function levelsParam(maxLevel) {
    var levels = [];
    for (var i = 1; i <= maxLevel; i++) levels.push(i);
    return levels.join(',');
  }

  WK.ApiError = ApiError;

  WK.api = {
    setToken: function (t) { token = t || ''; },
    hasToken: function () { return !!token; },

    getUser: function () { return request('GET', 'user'); },
    getSummary: function () { return request('GET', 'summary'); },

    // kind: 'reviews' | 'lessons'. maxLevel keeps us inside what the subscription allows.
    getAssignments: function (kind, maxLevel) {
      var filter = kind === 'lessons' ? 'immediately_available_for_lessons' : 'immediately_available_for_review';
      return collection('assignments?' + filter + '=true&hidden=false&levels=' + levelsParam(maxLevel));
    },

    getSubjects: async function (ids) {
      var out = [];
      var parts = chunks(ids, 250);
      for (var i = 0; i < parts.length; i++) {
        out = out.concat(await collection('subjects?ids=' + parts[i].join(',')));
      }
      return out;
    },

    getStudyMaterials: async function (subjectIds) {
      var out = [];
      var parts = chunks(subjectIds, 250);
      for (var i = 0; i < parts.length; i++) {
        out = out.concat(await collection('study_materials?subject_ids=' + parts[i].join(',')));
      }
      return out;
    },

    // For the Reading screen: walks through subjects of some types and levels page by page.
    // Each page goes to onPage(subjects, totalCount) so nothing big is kept in memory.
    // opts: { types: [...], minLevel, maxLevel, updatedAfter (ISO time, optional) }
    getSubjectsBy: async function (opts, onPage) {
      var levels = [];
      for (var l = opts.minLevel; l <= opts.maxLevel; l++) levels.push(l);
      var url = 'subjects?types=' + opts.types.join(',') + '&levels=' + levels.join(',');
      // When asking "what changed since", hidden items must come along so they can be removed.
      url += opts.updatedAfter ? '&updated_after=' + encodeURIComponent(opts.updatedAfter) : '&hidden=false';
      while (url) {
        var page = await request('GET', url);
        onPage(page.data || [], page.total_count || 0);
        url = page.pages && page.pages.next_url;
      }
    },

    // Assignments with a finished lesson that changed since `iso`. The API cannot ask
    // for "lesson done since", so the caller picks those by their started_at.
    getStartedSince: function (iso) {
      return collection('assignments?started=true&hidden=false&updated_after=' + encodeURIComponent(iso));
    },

    // Every kanji and vocabulary item whose lesson you have done.
    getStartedAssignments: function () {
      return collection('assignments?subject_types=kanji,vocabulary,kana_vocabulary&started=true&hidden=false');
    },

    // For the level progress on the home screen: the radicals and kanji of one level,
    // and where the learner stands with each of them.
    getLevelSubjects: function (level) {
      return collection('subjects?types=radical,kanji&hidden=false&levels=' + level);
    },
    getLevelAssignments: function (level) {
      return collection('assignments?subject_types=radical,kanji&hidden=false&levels=' + level);
    },

    createReview: function (review) { return request('POST', 'reviews', { review: review }); },

    startAssignment: function (assignmentId, startedAt) {
      var body = startedAt ? { assignment: { started_at: startedAt } } : undefined;
      return request('PUT', 'assignments/' + assignmentId + '/start', body);
    }
  };

  /* ---------------- outbox ---------------- */

  var OUTBOX_KEY = 'kl_outbox';
  var listeners = [];
  var memory = []; // used in demo mode, never written to disk
  var flushing = null;

  function load() {
    if (WK.outbox.ephemeral) return memory;
    try { return JSON.parse(localStorage.getItem(OUTBOX_KEY)) || []; } catch (e) { return []; }
  }
  function save(list) {
    if (WK.outbox.ephemeral) { memory = list; return; }
    try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list)); } catch (e) { /* storage full */ }
  }
  function emit(state) {
    WK.outbox.state = state;
    listeners.forEach(function (fn) { fn(state); });
  }

  async function sendOne(job, backend) {
    var late = Date.now() - job.at > 90000; // only pass a timestamp when sending late
    var when = late ? new Date(job.at).toISOString() : undefined;
    if (job.type === 'review') {
      var review = {
        assignment_id: job.assignment_id,
        incorrect_meaning_answers: job.incorrect_meaning_answers,
        incorrect_reading_answers: job.incorrect_reading_answers
      };
      if (when) review.created_at = when;
      return backend.createReview(review);
    }
    return backend.startAssignment(job.assignment_id, when);
  }

  async function doFlush() {
    var backend = WK.outbox.backend();
    for (;;) {
      var list = load();
      if (!list.length) { emit({ pending: 0, error: null }); return; }
      var job = list[0];
      try {
        await sendOne(job, backend);
      } catch (e) {
        var status = e && e.status;
        if (status === 422 || status === 404 || status === 409) {
          // Already done elsewhere, or no longer valid: nothing left to save.
        } else {
          emit({ pending: list.length, error: e });
          return;
        }
      }
      list = load();
      list.shift();
      save(list);
      emit({ pending: list.length, error: null });
    }
  }

  WK.outbox = {
    ephemeral: false,
    state: { pending: 0, error: null },
    backend: function () { return WK.api; },
    add: function (job) {
      job.at = Date.now();
      var list = load();
      list.push(job);
      save(list);
      emit({ pending: list.length, error: null });
      return WK.outbox.flush();
    },
    pending: function () { return load().length; },
    clear: function () { save([]); emit({ pending: 0, error: null }); },
    flush: function () {
      if (!flushing) {
        flushing = doFlush().then(function () { flushing = null; }, function () { flushing = null; });
      }
      return flushing;
    },
    onChange: function (fn) { listeners.push(fn); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
