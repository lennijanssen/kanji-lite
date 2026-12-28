/*
 * render.js — builds the HTML for a subject's information: Meaning, Reading, Context.
 * Everything is laid out open, top to bottom, so it can simply be scrolled.
 * All text coming from the API goes through esc() before it reaches the page.
 */
(function (g) {
  'use strict';
  var WK = (g.WK = g.WK || {});

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var TYPE_LABEL = { radical: 'Radical', kanji: 'Kanji', vocabulary: 'Vocabulary', kana_vocabulary: 'Vocabulary' };
  var TYPE_CLASS = { radical: 'radical', kanji: 'kanji', vocabulary: 'vocabulary', kana_vocabulary: 'vocabulary' };

  function typeLabel(s) { return TYPE_LABEL[s.object] || 'Item'; }
  function typeClass(s) { return TYPE_CLASS[s.object] || 'vocabulary'; }

  function primaryMeaning(s) {
    var list = s.data.meanings || [];
    for (var i = 0; i < list.length; i++) if (list[i].primary) return list[i].meaning;
    return list.length ? list[0].meaning : '';
  }
  function primaryReading(s) {
    var list = s.data.readings || [];
    for (var i = 0; i < list.length; i++) if (list[i].primary) return list[i].reading;
    return list.length ? list[0].reading : '';
  }
  function hasReading(s) {
    return (s.object === 'kanji' || s.object === 'vocabulary') && (s.data.readings || []).length > 0;
  }

  // The characters of a subject; some radicals only exist as an image.
  function charsHtml(s) {
    if (s.data.characters) return '<span lang="ja">' + esc(s.data.characters) + '</span>';
    var imgs = s.data.character_images || [];
    for (var i = 0; i < imgs.length; i++) {
      if (imgs[i].content_type === 'image/svg+xml') {
        return '<img class="radical-img" alt="' + esc(primaryMeaning(s)) + '" src="' + esc(imgs[i].url) + '">';
      }
    }
    return '<span>' + esc(primaryMeaning(s)) + '</span>';
  }

  // WaniKani marks up mnemonics with <radical>, <kanji>, <vocabulary>, <meaning>, <reading>, <ja>.
  // Escape everything first, then turn only those known tags into highlights.
  function mnemonic(text) {
    if (!text) return '';
    var html = esc(text)
      .replace(/&lt;(radical|kanji|vocabulary|meaning|reading)&gt;/g, '<mark class="hl hl-$1">')
      .replace(/&lt;\/(radical|kanji|vocabulary|meaning|reading)&gt;/g, '</mark>')
      .replace(/&lt;ja&gt;/g, '<span lang="ja">')
      .replace(/&lt;\/ja&gt;/g, '</span>')
      .replace(/&lt;\/?[a-z]+&gt;/g, '');
    return html.split(/(?:\r?\n)+/).map(function (p) {
      return p.trim() ? '<p>' + p + '</p>' : '';
    }).join('');
  }

  function kv(label, valueHtml, cls) {
    return '<div class="kv ' + (cls || '') + '"><span class="k">' + esc(label) + '</span><span class="v">' + valueHtml + '</span></div>';
  }

  function block(title, bodyHtml) {
    return bodyHtml ? '<h4>' + esc(title) + '</h4><div class="mn">' + bodyHtml + '</div>' : '';
  }

  function hint(text) {
    return text ? '<div class="hint"><span class="hint-label">Hint</span>' + mnemonic(text) + '</div>' : '';
  }

  function note(text) {
    return text ? '<div class="note"><span class="hint-label">Your note</span><p>' + esc(text) + '</p></div>' : '';
  }

  function audioButtons(s) {
    var seen = {};
    var out = '';
    (s.data.pronunciation_audios || []).forEach(function (a) {
      if (a.content_type !== 'audio/mpeg') return;
      var md = a.metadata || {};
      var key = md.voice_actor_id + '|' + md.pronunciation;
      if (seen[key]) return;
      seen[key] = true;
      out += '<button type="button" class="audio-btn" data-audio="' + esc(a.url) + '">' +
        '<span class="play" aria-hidden="true"></span>' +
        '<span lang="ja">' + esc(md.pronunciation || '') + '</span>' +
        (md.voice_actor_name ? '<span class="who">' + esc(md.voice_actor_name) + '</span>' : '') +
        '</button>';
    });
    return out ? '<div class="audio-row">' + out + '</div>' : '';
  }

  function firstAudioUrl(s) {
    var list = s.data.pronunciation_audios || [];
    for (var i = 0; i < list.length; i++) if (list[i].content_type === 'audio/mpeg') return list[i].url;
    return null;
  }

  function meaningSection(s, study) {
    var d = s.data;
    var others = (d.meanings || []).filter(function (x) { return !x.primary; }).map(function (x) { return esc(x.meaning); });
    var h = '<section class="card sec sec-meaning"><h3 class="sec-title">Meaning</h3>';
    h += '<div class="sec-primary">' + esc(primaryMeaning(s)) + '</div>';
    if (others.length) h += kv('Also', others.join(', '));
    if (study && study.meaning_synonyms && study.meaning_synonyms.length) {
      h += kv('Your synonyms', study.meaning_synonyms.map(esc).join(', '));
    }
    if (d.parts_of_speech && d.parts_of_speech.length) h += kv('Word type', d.parts_of_speech.map(esc).join(', '));
    h += block(s.object === 'radical' ? 'Mnemonic' : 'Meaning mnemonic', mnemonic(d.meaning_mnemonic));
    h += hint(d.meaning_hint);
    h += note(study && study.meaning_note);
    return h + '</section>';
  }

  function readingSection(s, study) {
    var d = s.data;
    var h = '<section class="card sec sec-reading"><h3 class="sec-title">Reading</h3>';
    if (s.object === 'kanji') {
      var groups = [['onyomi', "On'yomi"], ['kunyomi', "Kun'yomi"], ['nanori', 'Nanori']];
      h += '<div class="readings">';
      groups.forEach(function (grp) {
        var list = (d.readings || []).filter(function (x) { return x.type === grp[0]; });
        if (!list.length) return;
        var accepted = list.some(function (x) { return x.accepted_answer; });
        h += kv(grp[1], '<span lang="ja">' + list.map(function (x) { return esc(x.reading); }).join('、') + '</span>',
          accepted ? 'rd is-accepted' : 'rd');
      });
      h += '</div>';
    } else {
      h += '<div class="sec-primary" lang="ja">' +
        (d.readings || []).map(function (x) { return esc(x.reading); }).join('、') + '</div>';
      h += audioButtons(s);
    }
    h += block('Reading mnemonic', mnemonic(d.reading_mnemonic));
    h += hint(d.reading_hint);
    h += note(study && study.reading_note);
    return h + '</section>';
  }

  function chip(s, opts) {
    var showReading = !opts || opts.reading !== false;
    var reading = showReading && hasReading(s) ? '<span class="chip-r" lang="ja">' + esc(primaryReading(s)) + '</span>' : '';
    return '<span class="chip chip-' + typeClass(s) + '">' +
      '<span class="chip-ch">' + charsHtml(s) + '</span>' +
      '<span class="chip-txt">' + reading + '<span class="chip-m">' + esc(primaryMeaning(s)) + '</span></span>' +
      '</span>';
  }

  function chipGroup(title, ids, getSubject, limit) {
    if (!ids || !ids.length) return '';
    var shown = limit ? ids.slice(0, limit) : ids;
    var h = '<h4>' + esc(title) + '</h4><div class="chips">';
    var count = 0;
    shown.forEach(function (id) {
      var s = getSubject(id);
      if (s === null) return; // not available
      count++;
      h += s ? chip(s) : '<span class="chip chip-loading"><span class="chip-ch">&nbsp;</span><span class="chip-txt"><span class="chip-m">&nbsp;</span></span></span>';
    });
    if (!count) return '';
    if (limit && ids.length > limit) h += '<span class="chip chip-more">+' + (ids.length - limit) + ' more</span>';
    return h + '</div>';
  }

  var AMALGAMATION_LIMIT = 10;

  // Which other subjects the context section wants to show for this one.
  function relatedIds(s) {
    var d = s.data;
    return []
      .concat(d.component_subject_ids || [])
      .concat(d.visually_similar_subject_ids || [])
      .concat((d.amalgamation_subject_ids || []).slice(0, AMALGAMATION_LIMIT));
  }

  function sentences(s) {
    var list = s.data.context_sentences || [];
    if (!list.length) return '';
    var h = '<h4>Context sentences</h4>';
    list.forEach(function (c) {
      h += '<div class="sentence"><p class="ja" lang="ja">' + esc(c.ja) + '</p><p class="en">' + esc(c.en) + '</p></div>';
    });
    return h;
  }

  function contextSection(s, getSubject, withRelated) {
    var d = s.data;
    var body = '';
    if (s.object === 'kana_vocabulary') {
      var audio = audioButtons(s);
      if (audio) body += '<h4>Pronunciation</h4>' + audio;
    }
    body += sentences(s);
    if (withRelated) {
      if (s.object === 'radical') {
        body += chipGroup('Found in kanji', d.amalgamation_subject_ids, getSubject, AMALGAMATION_LIMIT);
      } else if (s.object === 'kanji') {
        body += chipGroup('Radicals', d.component_subject_ids, getSubject);
        body += chipGroup('Visually similar kanji', d.visually_similar_subject_ids, getSubject);
        body += chipGroup('Found in vocabulary', d.amalgamation_subject_ids, getSubject, AMALGAMATION_LIMIT);
      } else if (s.object === 'vocabulary') {
        body += chipGroup('Kanji in this word', d.component_subject_ids, getSubject);
      }
    }
    if (!body) return '';
    return '<section class="card sec sec-context"><h3 class="sec-title">Context</h3>' + body + '</section>';
  }

  /**
   * opts.reveal = { meaning: bool, reading: bool } — what may be shown without
   * giving away an answer that is still to be asked. Lessons reveal everything.
   * opts.first = 'reading' puts the Reading section above Meaning (used when the
   * question was about the reading, so its answer is visible without scrolling).
   */
  function subjectInfo(s, opts) {
    var reveal = opts.reveal || { meaning: true, reading: true };
    var readingOk = !hasReading(s) || reveal.reading;
    var full = reveal.meaning && readingOk;
    var h = '';
    var meaning = reveal.meaning ? meaningSection(s, opts.study) : '';
    var reading = hasReading(s) && reveal.reading ? readingSection(s, opts.study) : '';
    h += opts.first === 'reading' ? reading + meaning : meaning + reading;
    if (reveal.meaning) h += contextSection(s, opts.getSubject, full);
    if (!full) {
      h += '<p class="info-note">The ' + (reveal.meaning ? 'reading' : 'meaning') +
        ' and the rest appear once you have answered that part too.</p>';
    }
    return h;
  }

  WK.render = {
    esc: esc,
    typeLabel: typeLabel,
    typeClass: typeClass,
    primaryMeaning: primaryMeaning,
    primaryReading: primaryReading,
    hasReading: hasReading,
    charsHtml: charsHtml,
    mnemonic: mnemonic,
    chip: chip,
    relatedIds: relatedIds,
    firstAudioUrl: firstAudioUrl,
    subjectInfo: subjectInfo
  };
})(typeof window !== 'undefined' ? window : globalThis);
