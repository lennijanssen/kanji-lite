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

  var KIND = { onyomi: "on'yomi", kunyomi: "kun'yomi", nanori: 'nanori' };
  var KIND_PLAIN = { onyomi: 'Chinese reading', kunyomi: 'Japanese reading', nanori: 'reading used in names' };
  var KIND_ORDER = ['onyomi', 'kunyomi', 'nanori'];

  // The kanji of a word with their own readings, or null while they are still loading.
  function kanjiOfWord(s, getSubject) {
    var out = { list: [], readings: {} };
    var ids = s.data.component_subject_ids || [];
    if (!getSubject || !ids.length) return null;
    for (var i = 0; i < ids.length; i++) {
      var k = getSubject(ids[i]);
      if (!k) return null;
      if (k.object !== 'kanji' || !k.data.characters) continue;
      out.list.push(k);
      out.readings[k.data.characters] = (k.data.readings || []).map(function (r) { return { reading: r.reading, type: r.type }; });
    }
    return out.list.length ? out : null;
  }
  function splitWord(s, getSubject) {
    if (s.object !== 'vocabulary') return null;
    var kanji = kanjiOfWord(s, getSubject);
    return kanji ? WK.reading.splitByKanji(s.data.characters || '', primaryReading(s), kanji.readings) : null;
  }
  // "kunyomi" when the answer is one kind of reading throughout, otherwise ''.
  function readingKind(s, getSubject) {
    if (s.object === 'kanji') {
      var wanted = (s.data.readings || []).filter(function (r) { return r.accepted_answer; });
      var kinds = wanted.map(function (r) { return r.type; }).filter(function (t, i, all) { return all.indexOf(t) === i; });
      return kinds.length === 1 && KIND[kinds[0]] ? kinds[0] : '';
    }
    var parts = splitWord(s, getSubject);
    if (!parts) return '';
    return parts.every(function (p) { return p.type === parts[0].type; }) ? parts[0].type : '';
  }
  function otherReadings(list) {
    return list.slice().sort(function (a, b) { return KIND_ORDER.indexOf(a.type) - KIND_ORDER.indexOf(b.type); })
      .map(function (r) { return '<span lang="ja">' + esc(r.reading) + '</span> ' + esc(KIND[r.type] || ''); }).join(' · ');
  }
  // For a word: which reading each of its kanji uses, and that kanji's other readings.
  function kanjiReadings(s, getSubject) {
    if (s.object !== 'vocabulary') return '';
    var kanji = kanjiOfWord(s, getSubject);
    if (!kanji) return '';
    var parts = WK.reading.splitByKanji(s.data.characters || '', primaryReading(s), kanji.readings);
    var h = '<h4>Kanji in this word</h4><div class="kr">';
    if (parts) {
      parts.forEach(function (p) {
        h += '<div class="kr-row"><span class="kr-ch" lang="ja">' + esc(p.ch) + '</span><div class="kr-body">' +
          '<div class="kr-used"><span class="kr-r" lang="ja">' + esc(p.used) + '</span>' +
          '<span class="kr-kind">' + esc(KIND[p.type] || '') + (KIND_PLAIN[p.type] ? ' · ' + esc(KIND_PLAIN[p.type]) : '') + '</span></div>' +
          (p.changed ? '<div class="kr-also">' + (p.base ? 'From <span lang="ja">' + esc(p.base) + '</span>; the' : 'The') + ' sound shifts inside the word.</div>' : '') +
          (p.others.length ? '<div class="kr-also">Also: ' + otherReadings(p.others) + '</div>' : '') +
          '</div></div>';
      });
    } else {
      // A special reading: show what the kanji are usually read as, without claiming more.
      kanji.list.forEach(function (k) {
        h += '<div class="kr-row"><span class="kr-ch" lang="ja">' + esc(k.data.characters) + '</span><div class="kr-body">' +
          '<div class="kr-also">Usually: ' + otherReadings(kanji.readings[k.data.characters]) + '</div></div></div>';
      });
      h += '<p class="kr-note">This word’s reading is not built from its kanji’s usual readings.</p>';
    }
    return h + '</div>';
  }

  function readingSection(s, study, getSubject) {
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
      h += kanjiReadings(s, getSubject);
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
    var h = (title ? '<h4 lang="ja">' + esc(title) + '</h4>' : '') + '<div class="chips">';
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

  // The kanji whose look-alikes are listed for this item: the kanji itself, or each
  // kanji of a word (those are only known once the word's kanji have been loaded).
  function lookalikeGroups(s, getSubject) {
    if (s.object === 'kanji') return [{ ch: s.data.characters, ids: s.data.visually_similar_subject_ids || [] }];
    if (s.object !== 'vocabulary') return [];
    var out = [];
    (s.data.component_subject_ids || []).forEach(function (id) {
      var k = getSubject(id);
      if (k && k.object === 'kanji') out.push({ ch: k.data.characters, ids: k.data.visually_similar_subject_ids || [] });
    });
    return out;
  }

  function lookalikeIds(s, getSubject) {
    var ids = [];
    lookalikeGroups(s, getSubject).forEach(function (g) { ids = ids.concat(g.ids); });
    return ids;
  }

  // Always the last section. It names other kanji only, so it gives no answer away.
  function lookalikeSection(s, getSubject) {
    var body = '';
    var isWord = s.object === 'vocabulary';
    lookalikeGroups(s, getSubject).forEach(function (g) {
      body += chipGroup(isWord ? g.ch + ' looks like' : '', g.ids, getSubject);
    });
    if (!body) return '';
    return '<section class="card sec sec-similar"><h3 class="sec-title">Look-alike kanji</h3>' + body + '</section>';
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
    // Everything is always shown. After a question (opts.first says which half was
    // asked) that half comes first and the other half goes below the context, so it
    // takes a scroll to reach. Lessons pass no opts.first and keep meaning, reading,
    // context. Look-alike kanji are always last.
    var meaning = meaningSection(s, opts.study);
    var reading = hasReading(s) ? readingSection(s, opts.study, opts.getSubject) : '';
    var context = contextSection(s, opts.getSubject, true);
    var h;
    if (opts.first === 'reading') h = reading + context + meaning;
    else if (opts.first === 'meaning') h = meaning + context + reading;
    else h = meaning + reading + context;
    return h + lookalikeSection(s, opts.getSubject);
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
    lookalikeIds: lookalikeIds,
    relatedIds: relatedIds,
    firstAudioUrl: firstAudioUrl,
    readingKind: readingKind,
    kindName: function (kind) { return KIND[kind] || ''; },
    subjectInfo: subjectInfo
  };
})(typeof window !== 'undefined' ? window : globalThis);
