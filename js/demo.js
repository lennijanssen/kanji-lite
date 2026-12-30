/*
 * demo.js — a pretend backend with a handful of made-up items, shaped exactly like
 * the real API responses. Used by "Try the demo" and for testing without an account.
 * Nothing here talks to the network.
 */
(function (g) {
  'use strict';
  var WK = (g.WK = g.WK || {});

  function m(meaning, primary, accepted) {
    return { meaning: meaning, primary: !!primary, accepted_answer: accepted !== false };
  }
  function r(reading, primary, accepted, type) {
    var o = { reading: reading, primary: !!primary, accepted_answer: accepted !== false };
    if (type) o.type = type;
    return o;
  }
  function subj(id, object, data) {
    data.auxiliary_meanings = data.auxiliary_meanings || [];
    data.hidden_at = null;
    data.spaced_repetition_system_id = 1;
    data.document_url = 'https://www.wanikani.com/';
    return { id: id, object: object, url: '', data_updated_at: '2026-01-01T00:00:00.000000Z', data: data };
  }

  var SUBJECTS = [
    subj(101, 'radical', {
      level: 1, lesson_position: 1, characters: '一', slug: 'ground', character_images: [],
      meanings: [m('Ground', true)],
      auxiliary_meanings: [{ meaning: 'one', type: 'blacklist' }],
      amalgamation_subject_ids: [201],
      meaning_mnemonic: 'A single flat stroke, like the <radical>ground</radical> stretching out to the horizon.'
    }),
    subj(102, 'radical', {
      level: 1, lesson_position: 2, characters: '口', slug: 'mouth', character_images: [],
      meanings: [m('Mouth', true)],
      amalgamation_subject_ids: [202],
      meaning_mnemonic: 'A square opening. Picture a wide open <radical>mouth</radical> mid-yawn.'
    }),
    subj(103, 'radical', {
      level: 1, lesson_position: 3, characters: '人', slug: 'person', character_images: [],
      meanings: [m('Person', true)],
      amalgamation_subject_ids: [203],
      meaning_mnemonic: 'Two legs striding along: a <radical>person</radical> out for a walk.'
    }),
    subj(104, 'radical', {
      level: 1, lesson_position: 4, characters: '山', slug: 'mountain', character_images: [],
      meanings: [m('Mountain', true)],
      amalgamation_subject_ids: [204],
      meaning_mnemonic: 'Three peaks rising from a flat base. That is a <radical>mountain</radical> range seen from far away.'
    }),
    subj(201, 'kanji', {
      level: 1, lesson_position: 10, characters: '一', slug: '一',
      meanings: [m('One', true)],
      readings: [r('いち', true, true, 'onyomi'), r('いつ', false, true, 'onyomi'), r('ひと', false, false, 'kunyomi')],
      component_subject_ids: [101], amalgamation_subject_ids: [301, 304], visually_similar_subject_ids: [],
      meaning_mnemonic: 'One stroke lying on the <radical>ground</radical>. Count it: <kanji>one</kanji>.',
      meaning_hint: 'Hold up one finger sideways and compare it to the kanji.',
      reading_mnemonic: 'With only <kanji>one</kanji> mosquito bite you are already <reading>itchy</reading> (いち).',
      reading_hint: 'Imagine scratching that one itchy spot.'
    }),
    subj(202, 'kanji', {
      level: 1, lesson_position: 11, characters: '口', slug: '口',
      meanings: [m('Mouth', true)],
      readings: [r('こう', true, true, 'onyomi'), r('く', false, true, 'onyomi'), r('くち', false, false, 'kunyomi')],
      component_subject_ids: [102], amalgamation_subject_ids: [302], visually_similar_subject_ids: [205],
      meaning_mnemonic: 'The <radical>mouth</radical> radical and the <kanji>mouth</kanji> kanji look and mean the same.',
      meaning_hint: null,
      reading_mnemonic: 'Open your <kanji>mouth</kanji> and out comes a <reading>co</reading>ugh (こう).',
      reading_hint: null
    }),
    subj(203, 'kanji', {
      level: 1, lesson_position: 12, characters: '人', slug: '人',
      meanings: [m('Person', true), m('Human', false)],
      readings: [r('にん', true, true, 'onyomi'), r('じん', false, true, 'onyomi'), r('ひと', false, false, 'kunyomi')],
      component_subject_ids: [103], amalgamation_subject_ids: [302, 304], visually_similar_subject_ids: [],
      meaning_mnemonic: 'The <radical>person</radical> radical is also the kanji for <kanji>person</kanji>.',
      meaning_hint: 'Think of a stick figure with no arms.',
      reading_mnemonic: 'This <kanji>person</kanji> is a <reading>nin</reading>ja (にん) wearing <reading>jean</reading>s (じん).',
      reading_hint: 'Both readings are common, so picture the ninja in jeans clearly.'
    }),
    subj(204, 'kanji', {
      level: 1, lesson_position: 13, characters: '山', slug: '山',
      meanings: [m('Mountain', true)],
      readings: [r('さん', true, true, 'onyomi'), r('やま', false, false, 'kunyomi')],
      component_subject_ids: [104], amalgamation_subject_ids: [303], visually_similar_subject_ids: [],
      meaning_mnemonic: 'The <radical>mountain</radical> radical is the <kanji>mountain</kanji> kanji.',
      meaning_hint: null,
      reading_mnemonic: 'On top of the <kanji>mountain</kanji> you finally see the <reading>sun</reading> (さん).',
      reading_hint: null
    }),
    subj(205, 'kanji', {
      level: 1, lesson_position: 14, characters: '日', slug: '日',
      meanings: [m('Sun', true), m('Day', false)],
      readings: [r('にち', true, true, 'onyomi'), r('じつ', false, true, 'onyomi'), r('ひ', false, false, 'kunyomi'), r('か', false, false, 'kunyomi')],
      component_subject_ids: [102], amalgamation_subject_ids: [305], visually_similar_subject_ids: [202],
      meaning_mnemonic: 'A <radical>mouth</radical> with a line through it: the <kanji>sun</kanji> rising in a window. A new sun means a new <kanji>day</kanji>.',
      meaning_hint: 'Sun and day share one kanji because each sunrise starts a day.',
      reading_mnemonic: 'Every <kanji>day</kanji> the <kanji>sun</kanji> wakes up your <reading>niece</reading> (にち).',
      reading_hint: 'Picture your niece squinting into the morning sun.'
    }),
    subj(301, 'vocabulary', {
      level: 1, lesson_position: 30, characters: '一つ', slug: '一つ',
      meanings: [m('One Thing', true)],
      auxiliary_meanings: [{ meaning: '1 thing', type: 'whitelist' }],
      readings: [r('ひとつ', true)],
      parts_of_speech: ['numeral'],
      component_subject_ids: [201],
      meaning_mnemonic: 'The kanji for <kanji>one</kanji> followed by つ counts <vocabulary>one thing</vocabulary>.',
      reading_mnemonic: 'Numbers that end in つ use the kun\'yomi. <reading>ひと</reading> plus つ.',
      context_sentences: [
        { ja: 'りんごを一つください。', en: 'One apple, please.' },
        { ja: 'しつもんが一つあります。', en: 'I have one question.' }
      ],
      pronunciation_audios: []
    }),
    subj(302, 'vocabulary', {
      level: 1, lesson_position: 31, characters: '人口', slug: '人口',
      meanings: [m('Population', true)],
      readings: [r('じんこう', true)],
      parts_of_speech: ['noun'],
      component_subject_ids: [203, 202],
      meaning_mnemonic: 'Count every <kanji>person</kanji> by their <kanji>mouth</kanji> and you get the <vocabulary>population</vocabulary>.',
      reading_mnemonic: 'A jukugo word, so both kanji take their on\'yomi: <reading>じん</reading> and <reading>こう</reading>.',
      context_sentences: [
        { ja: 'このまちの人口は三万人です。', en: 'The population of this town is thirty thousand.' },
        { ja: '日本の人口はへっています。', en: "Japan's population is shrinking." }
      ],
      pronunciation_audios: []
    }),
    subj(303, 'vocabulary', {
      level: 1, lesson_position: 32, characters: '山', slug: '山',
      meanings: [m('Mountain', true)],
      readings: [r('やま', true)],
      parts_of_speech: ['noun'],
      component_subject_ids: [204],
      meaning_mnemonic: 'A kanji standing alone as a word keeps the meaning of the kanji: <vocabulary>mountain</vocabulary>.',
      reading_mnemonic: 'Alone, it uses the kun\'yomi. A <reading>yam</reading> a (やま) day keeps you climbing.',
      context_sentences: [
        { ja: 'あの山はたかいです。', en: 'That mountain is tall.' }
      ],
      pronunciation_audios: []
    }),
    subj(304, 'vocabulary', {
      level: 1, lesson_position: 33, characters: '一人', slug: '一人',
      meanings: [m('One Person', true), m('Alone', false)],
      readings: [r('ひとり', true)],
      parts_of_speech: ['noun', 'adverb'],
      component_subject_ids: [201, 203],
      meaning_mnemonic: '<kanji>One</kanji> <kanji>person</kanji> is <vocabulary>one person</vocabulary>, and one person is <vocabulary>alone</vocabulary>.',
      reading_mnemonic: 'An irregular reading. <reading>ひと</reading> from one, then り. You will hear it constantly.',
      context_sentences: [
        { ja: '一人でえいがをみました。', en: 'I watched a movie alone.' },
        { ja: 'きょうだいは一人います。', en: 'I have one sibling.' }
      ],
      pronunciation_audios: []
    }),
    subj(305, 'vocabulary', {
      level: 1, lesson_position: 34, characters: '日本', slug: '日本',
      meanings: [m('Japan', true)],
      readings: [r('にほん', true), r('にっぽん', false)],
      parts_of_speech: ['proper noun'],
      component_subject_ids: [205],
      meaning_mnemonic: 'The land where the <kanji>sun</kanji> originates: <vocabulary>Japan</vocabulary>.',
      reading_mnemonic: 'The に comes from にち with the end cut off, then <reading>ほん</reading>.',
      context_sentences: [
        { ja: '日本にいきたいです。', en: 'I want to go to Japan.' }
      ],
      pronunciation_audios: []
    }),
    subj(401, 'kana_vocabulary', {
      level: 1, lesson_position: 40, characters: 'これ', slug: 'これ',
      meanings: [m('This One', true), m('This', false)],
      parts_of_speech: ['pronoun'],
      meaning_mnemonic: 'Something close enough to touch: <vocabulary>this one</vocabulary> right here.',
      context_sentences: [
        { ja: 'これはなんですか。', en: 'What is this?' },
        { ja: 'これをください。', en: 'This one, please.' }
      ],
      pronunciation_audios: []
    })
  ];

  function assignment(id, subject, stage) {
    return {
      id: id, object: 'assignment', url: '', data_updated_at: '2026-01-01T00:00:00.000000Z',
      data: {
        subject_id: subject.id, subject_type: subject.object, srs_stage: stage,
        unlocked_at: '2026-01-01T00:00:00.000000Z',
        started_at: stage > 0 ? '2026-01-01T00:00:00.000000Z' : null,
        available_at: stage > 0 ? '2026-01-02T00:00:00.000000Z' : null,
        passed_at: null, burned_at: null, resurrected_at: null, hidden: false
      }
    };
  }

  var byId = {};
  SUBJECTS.forEach(function (s) { byId[s.id] = s; });

  var state;
  function reset() {
    state = {
      reviews: [
        assignment(9001, byId[102], 2), assignment(9002, byId[201], 4), assignment(9003, byId[203], 5),
        assignment(9004, byId[301], 1), assignment(9005, byId[302], 3), assignment(9006, byId[303], 6),
        assignment(9007, byId[401], 2)
      ],
      lessons: [
        assignment(9101, byId[104], 0), assignment(9102, byId[205], 0),
        assignment(9103, byId[304], 0), assignment(9104, byId[305], 0)
      ],
      // what the pretend learner has already had lessons for (used by the Reading screen)
      started: [201, 202, 203, 204, 301, 302, 303, 401],
      // lessons finished in this demo session, with the time (for the daily limit)
      startedLog: []
    };
  }
  reset();

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function later(value) {
    return new Promise(function (resolve) { setTimeout(function () { resolve(clone(value)); }, 120); });
  }
  function remove(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list.splice(i, 1)[0];
    return null;
  }

  WK.demo = {
    reset: reset,
    getUser: function () {
      return later({
        object: 'user',
        data: {
          username: 'demo', level: 1, current_vacation_started_at: null,
          subscription: { active: true, type: 'recurring', max_level_granted: 60, period_ends_at: null },
          preferences: {
            lessons_batch_size: 3, lessons_autoplay_audio: false, reviews_autoplay_audio: false,
            reviews_display_srs_indicator: true, reviews_presentation_order: 'shuffled'
          }
        }
      });
    },
    getSummary: function () {
      var now = new Date();
      now.setMinutes(0, 0, 0);
      var next = new Date(now.getTime() + 2 * 3600000);
      return later({
        object: 'report',
        data: {
          lessons: [{ available_at: now.toISOString(), subject_ids: state.lessons.map(function (a) { return a.data.subject_id; }) }],
          next_reviews_at: state.reviews.length ? now.toISOString() : next.toISOString(),
          reviews: [
            { available_at: now.toISOString(), subject_ids: state.reviews.map(function (a) { return a.data.subject_id; }) },
            { available_at: next.toISOString(), subject_ids: [201, 203, 301] }
          ]
        }
      });
    },
    getAssignments: function (kind) { return later(kind === 'lessons' ? state.lessons : state.reviews); },
    getSubjects: function (ids) {
      return later(ids.map(function (id) { return byId[id]; }).filter(Boolean));
    },
    getStudyMaterials: function (subjectIds) {
      var out = [];
      if (subjectIds.indexOf(203) >= 0) {
        out.push({
          id: 1, object: 'study_material',
          data: { subject_id: 203, subject_type: 'kanji', meaning_note: 'My own note: also used as a counter for people.', reading_note: null, meaning_synonyms: ['people'] }
        });
      }
      return later(out);
    },
    createReview: function (review) {
      var a = remove(state.reviews, review.assignment_id);
      if (!a) return Promise.reject(new WK.ApiError(422, 'Assignment is not available for review.'));
      var wrong = review.incorrect_meaning_answers + review.incorrect_reading_answers;
      a.data.srs_stage = WK.check.nextSrsStage(a.data.srs_stage, wrong);
      return later({ id: 0, object: 'review', data: review, resources_updated: { assignment: a } });
    },
    getSubjectsBy: function (opts, onPage) {
      var list = SUBJECTS.filter(function (s) {
        return opts.types.indexOf(s.object) >= 0 && s.data.level >= opts.minLevel && s.data.level <= opts.maxLevel;
      });
      return later(list).then(function (copy) { onPage(copy, copy.length); });
    },
    getLevelSubjects: function (level) {
      return later(SUBJECTS.filter(function (s) {
        return s.data.level === level && (s.object === 'radical' || s.object === 'kanji');
      }));
    },
    // The pretend learner has passed three radicals and two of the five kanji.
    getLevelAssignments: function () {
      return later([101, 102, 103, 201, 202, 203, 204].map(function (id, i) {
        var a = assignment(9700 + i, byId[id], 5);
        if ([101, 102, 103, 201, 203].indexOf(id) >= 0) a.data.passed_at = '2026-01-05T00:00:00.000000Z';
        return a;
      }));
    },
    getStartedSince: function () { return later(state.startedLog); },
    getStartedAssignments: function () {
      return later(state.started.map(function (id, i) { return assignment(9500 + i, byId[id], 3); }));
    },
    startAssignment: function (id) {
      var a = remove(state.lessons, id);
      if (!a) return Promise.reject(new WK.ApiError(422, 'Assignment is not available for lessons.'));
      a.data.srs_stage = 1;
      a.data.started_at = new Date().toISOString();
      state.startedLog.push(a);
      if (state.started.indexOf(a.data.subject_id) < 0) state.started.push(a.data.subject_id);
      return later(a);
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
