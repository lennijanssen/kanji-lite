/*
 * kana.js — turns typed romaji into kana while you type ("ka" -> か).
 * Behaves like the input on WaniKani: "nn" -> ん, a doubled consonant -> っ,
 * capital letters -> katakana. Kana typed with a Japanese keyboard pass through untouched.
 */
(function (g) {
  'use strict';
  var WK = (g.WK = g.WK || {});

  var T = {}; // romaji -> hiragana
  var VOWELS = 'aiueo';

  function addRow(prefix, kanaRow) {
    for (var i = 0; i < 5; i++) {
      if (kanaRow[i] !== '_') T[prefix + VOWELS[i]] = kanaRow[i];
    }
  }
  function addCombo(prefix, base, smalls) {
    // smalls: object vowel -> small kana
    Object.keys(smalls).forEach(function (v) {
      T[prefix + v] = base + smalls[v];
    });
  }

  addRow('', 'あいうえお');
  addRow('k', 'かきくけこ');
  addRow('s', 'さしすせそ');
  addRow('t', 'たちつてと');
  addRow('n', 'なにぬねの');
  addRow('h', 'はひふへほ');
  addRow('m', 'まみむめも');
  addRow('r', 'らりるれろ');
  addRow('g', 'がぎぐげご');
  addRow('z', 'ざじずぜぞ');
  addRow('d', 'だぢづでど');
  addRow('b', 'ばびぶべぼ');
  addRow('p', 'ぱぴぷぺぽ');
  addRow('y', 'や_ゆ_よ');
  addRow('w', 'わ___を');

  var YA = { a: 'ゃ', u: 'ゅ', o: 'ょ' };
  var YA_FULL = { a: 'ゃ', u: 'ゅ', o: 'ょ', e: 'ぇ', i: 'ぃ' };
  var yBase = { k: 'き', s: 'し', t: 'ち', n: 'に', h: 'ひ', m: 'み', r: 'り', g: 'ぎ', z: 'じ', d: 'ぢ', b: 'び', p: 'ぴ' };
  Object.keys(yBase).forEach(function (c) {
    addCombo(c + 'y', yBase[c], YA);
  });

  // Hepburn spellings
  T.shi = 'し'; T.chi = 'ち'; T.tsu = 'つ'; T.fu = 'ふ'; T.ji = 'じ';
  addCombo('sh', 'し', { a: 'ゃ', u: 'ゅ', o: 'ょ', e: 'ぇ' });
  addCombo('ch', 'ち', { a: 'ゃ', u: 'ゅ', o: 'ょ', e: 'ぇ' });
  addCombo('j', 'じ', { a: 'ゃ', u: 'ゅ', o: 'ょ', e: 'ぇ' });
  addCombo('jy', 'じ', YA_FULL);
  addCombo('f', 'ふ', { a: 'ぁ', i: 'ぃ', e: 'ぇ', o: 'ぉ' });
  addCombo('v', 'ゔ', { a: 'ぁ', i: 'ぃ', e: 'ぇ', o: 'ぉ' });
  T.vu = 'ゔ';
  T.dzu = 'づ'; T.dji = 'ぢ';
  T.thi = 'てぃ'; T.dhi = 'でぃ'; T.twu = 'とぅ'; T.dwu = 'どぅ';
  T.wi = 'うぃ'; T.we = 'うぇ';
  T.ye = 'いぇ';
  T.tsa = 'つぁ'; T.tsi = 'つぃ'; T.tse = 'つぇ'; T.tso = 'つぉ';

  // small kana, typed with an x or l prefix
  ['x', 'l'].forEach(function (p) {
    addRow(p, 'ぁぃぅぇぉ');
    T[p + 'ya'] = 'ゃ'; T[p + 'yu'] = 'ゅ'; T[p + 'yo'] = 'ょ';
    T[p + 'tsu'] = 'っ'; T[p + 'tu'] = 'っ'; T[p + 'wa'] = 'ゎ';
  });

  // ん
  T.nn = 'ん'; T["n'"] = 'ん'; T.xn = 'ん';
  T['-'] = 'ー';

  var MAX_KEY = 4;
  var CONSONANTS = 'bcdfghjklmpqrstvwxyz';

  function toKatakana(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      out += c >= 0x3041 && c <= 0x3096 ? String.fromCharCode(c + 0x60) : s[i];
    }
    return out;
  }
  function toHiragana(s) {
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      out += c >= 0x30a1 && c <= 0x30f6 ? String.fromCharCode(c - 0x60) : s[i];
    }
    return out;
  }
  function isLetter(ch) {
    return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z');
  }

  /**
   * Convert romaji in `input` to kana.
   * final=false: "typing" mode, a trailing lone "n" or unfinished syllable is left alone.
   * final=true:  a trailing "n" becomes ん (used when the answer is submitted).
   */
  function toKana(input, final) {
    var out = '';
    var i = 0;
    var n = input.length;
    while (i < n) {
      var ch = input[i];
      if (!isLetter(ch) && ch !== '-') { out += ch; i++; continue; }
      var upper = ch !== ch.toLowerCase();
      var rest = input.substr(i, MAX_KEY).toLowerCase();
      var c0 = rest[0];
      var c1 = rest[1];

      if (c0 === 'n') {
        if (c1 === undefined) {
          out += final ? (upper ? 'ン' : 'ん') : ch;
          i++;
          continue;
        }
        var continues = VOWELS.indexOf(c1) >= 0 || c1 === 'y' || c1 === 'n' || c1 === "'";
        if (!continues) {
          out += upper ? 'ン' : 'ん';
          i++;
          continue;
        }
      } else if (c1 !== undefined && c0 === c1 && CONSONANTS.indexOf(c0) >= 0) {
        // doubled consonant -> small tsu
        out += upper ? 'ッ' : 'っ';
        i++;
        continue;
      } else if (rest.substr(0, 3) === 'tch') {
        out += upper ? 'ッ' : 'っ';
        i++;
        continue;
      }

      var matched = false;
      for (var len = Math.min(MAX_KEY, rest.length); len >= 1; len--) {
        var key = rest.substr(0, len);
        if (Object.prototype.hasOwnProperty.call(T, key)) {
          out += upper ? toKatakana(T[key]) : T[key];
          i += len;
          matched = true;
          break;
        }
      }
      if (!matched) { out += ch; i++; }
    }
    return out;
  }

  function isKanaOnly(s) {
    return s.length > 0 && /^[\u3041-\u3096\u30a1-\u30fa\u30fc]+$/.test(s);
  }
  function hasJapanese(s) {
    return /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/.test(s);
  }

  WK.kana = {
    toKana: toKana,
    toHiragana: toHiragana,
    toKatakana: toKatakana,
    isKanaOnly: isKanaOnly,
    hasJapanese: hasJapanese
  };
})(typeof window !== 'undefined' ? window : globalThis);
