/*
 * Checks the pure logic: romaji-to-kana typing, answer checking, and the Reading screen's
 * word detection and furigana.
 * Run:  node tools/test_logic.js
 */
const path = require('path');
const web = path.join(__dirname, '..', 'web', 'js');
require(path.join(web, 'kana.js'));
require(path.join(web, 'check.js'));
const { kana, check } = globalThis.WK;

let failed = 0;
let passed = 0;
function eq(actual, expected, label) {
  if (actual === expected) { passed++; return; }
  failed++;
  console.log('FAIL ' + label + ': got ' + JSON.stringify(actual) + ', expected ' + JSON.stringify(expected));
}

// --- typing: what you see while typing (final = false)
const typing = {
  ka: 'か', shi: 'し', si: 'し', chi: 'ち', tsu: 'つ', tu: 'つ', fu: 'ふ', hu: 'ふ',
  kyou: 'きょう', toukyou: 'とうきょう', ryokou: 'りょこう', jinkou: 'じんこう',
  gakkou: 'がっこう', kitte: 'きって', zasshi: 'ざっし', matcha: 'まっちゃ', icchi: 'いっち',
  n: 'n', nn: 'ん', kon: 'こn', konn: 'こん', kondo: 'こんど', sanpo: 'さんぽ',
  onna: 'おんあ', onnna: 'おんな', "kon'ya": 'こんや', konya: 'こにゃ',
  nya: 'にゃ', ny: 'ny', k: 'k', sh: 'sh', ky: 'ky',
  ja: 'じゃ', jya: 'じゃ', ju: 'じゅ', sha: 'しゃ', cho: 'ちょ', dzu: 'づ', du: 'づ', di: 'ぢ',
  wo: 'を', wa: 'わ', 'ra-men': 'らーめn', xtsu: 'っ', ltu: 'っ', xya: 'ゃ',
  fa: 'ふぁ', thi: 'てぃ', vu: 'ゔ',
  KA: 'カ', KOOHII: 'コオヒイ', 'BI-ru': 'ビーる',
  'ひとtsu': 'ひとつ', 'かn': 'かn', 'にほn': 'にほn',
  hitotsu: 'ひとつ', nihon: 'にほn', hitori: 'ひとり', yama: 'やま', ichi: 'いち', nin: 'にn', jin: 'じn',
  oyatsu: 'おやつ', kore: 'これ', pyon: 'ぴょn', ryuu: 'りゅう', myaku: 'みゃく', byouin: 'びょういn'
};
for (const [input, want] of Object.entries(typing)) eq(kana.toKana(input, false), want, 'typing ' + input);

// --- on submit a trailing n becomes ん
eq(kana.toKana('nihon', true), 'にほん', 'final nihon');
eq(kana.toKana('にほn', true), 'にほん', 'final mixed');
eq(kana.toKana('san', true), 'さん', 'final san');
eq(kana.toHiragana('ビーだま'), 'びーだま', 'kata to hira');
eq(kana.isKanaOnly('じんこう'), true, 'kana only yes');
eq(kana.isKanaOnly('じんk'), false, 'kana only no');
eq(kana.isKanaOnly('人口'), false, 'kanji is not kana');

// --- answer checking
const kanji = {
  object: 'kanji',
  data: {
    meanings: [
      { meaning: 'Person', primary: true, accepted_answer: true },
      { meaning: 'Human', primary: false, accepted_answer: false }
    ],
    auxiliary_meanings: [
      { meaning: 'people', type: 'whitelist' },
      { meaning: 'enter', type: 'blacklist' }
    ],
    readings: [
      { reading: 'にん', primary: true, accepted_answer: true, type: 'onyomi' },
      { reading: 'じん', primary: false, accepted_answer: true, type: 'onyomi' },
      { reading: 'ひと', primary: false, accepted_answer: false, type: 'kunyomi' }
    ]
  }
};
const vocab = {
  object: 'vocabulary',
  data: {
    meanings: [{ meaning: 'Twenty Years Old', primary: true, accepted_answer: true }, { meaning: "O'Clock", primary: false, accepted_answer: true }],
    auxiliary_meanings: [],
    readings: [{ reading: 'はたち', primary: true, accepted_answer: true }]
  }
};
const kata = { object: 'vocabulary', data: { meanings: [], auxiliary_meanings: [], readings: [{ reading: 'ビーだま', primary: true, accepted_answer: true }] } };
const big = { object: 'vocabulary', data: { meanings: [{ meaning: '10 Things', primary: true, accepted_answer: true }], auxiliary_meanings: [], readings: [] } };

const M = (s, a, syn) => check.evaluateMeaning(s, a, syn).result;
const Rd = (s, a) => check.evaluateReading(s, a).result;

eq(M(kanji, 'person'), 'correct', 'meaning exact');
eq(M(kanji, '  PERSON '), 'correct', 'meaning case/space');
eq(M(kanji, 'persom'), 'correct', 'meaning one typo');
eq(M(kanji, 'presno'), 'correct', 'meaning two swapped pairs (2 slips allowed at this length)');
eq(M(kanji, 'pxrsxnz'), 'incorrect', 'meaning too many typos');
eq(M(kanji, 'human'), 'incorrect', 'non-accepted meaning');
eq(M(kanji, 'people'), 'correct', 'whitelist');
eq(M(kanji, 'enter'), 'incorrect', 'blacklist');
eq(M(kanji, 'dude', ['dude']), 'correct', 'user synonym');
eq(M(kanji, ''), 'invalid', 'empty meaning');
eq(M(kanji, 'ひと'), 'invalid', 'kana in meaning');
eq(M(kanji, 'cat'), 'incorrect', 'wrong meaning');
eq(M(kanji, 'nin'), 'invalid', 'reading typed for meaning -> try again');
eq(M(kanji, 'Jin '), 'invalid', 'reading typed for meaning, capitals and space');
eq(M(kanji, 'hito'), 'invalid', 'a reading that is not the accepted one still only warns');
eq(check.evaluateMeaning(kanji, 'nin').message, 'Looking for the meaning, not the reading.', 'warning text');
eq(M(kanji, 'ni'), 'incorrect', 'half a reading is just wrong');
eq(M(vocab, 'hatachi'), 'invalid', 'vocabulary reading typed for meaning');
eq(M(vocab, 'hatati'), 'invalid', 'other romaji spelling of the reading');
eq(M(kata, 'bi-dama'), 'invalid', 'katakana reading typed for meaning');
eq(M(big, 'too'), 'incorrect', 'no readings: nothing to confuse');
eq(M(vocab, 'twenty years old'), 'correct', 'multi word');
eq(M(vocab, 'twenty-years old'), 'correct', 'hyphen');
eq(M(vocab, 'oclock'), 'correct', 'apostrophe dropped');
eq(M(vocab, "o'clock"), 'correct', 'apostrophe kept');
eq(M(big, '10 things'), 'correct', 'digits exact');
eq(M(big, '11 things'), 'incorrect', 'digits must match');

eq(Rd(kanji, 'にん'), 'correct', 'reading kana');
eq(Rd(kanji, 'nin'), 'correct', 'reading romaji with final n');
eq(Rd(kanji, 'jin'), 'correct', 'second accepted reading');
eq(Rd(kanji, 'ひと'), 'invalid', 'kun when on wanted -> try again');
eq(check.evaluateReading(kanji, 'ひと').message, "Looking for the on'yomi reading.", 'kun message');
eq(Rd(kanji, 'にく'), 'incorrect', 'wrong reading');
eq(Rd(kanji, 'nik'), 'invalid', 'unfinished romaji');
eq(Rd(kanji, '人'), 'invalid', 'kanji typed');
eq(Rd(kanji, ''), 'invalid', 'empty reading');
eq(Rd(vocab, 'はたち'), 'correct', 'vocab reading');
eq(Rd(vocab, 'ハタチ'), 'correct', 'katakana typed for hiragana');
eq(Rd(kata, 'びーだま'), 'correct', 'hiragana typed for katakana');
eq(Rd(kata, 'bi-dama'), 'correct', 'romaji long vowel');

// --- SRS
eq(check.nextSrsStage(4, 0), 5, 'srs up');
eq(check.nextSrsStage(4, 1), 3, 'srs down apprentice');
eq(check.nextSrsStage(5, 1), 3, 'srs down guru 1 wrong');
eq(check.nextSrsStage(8, 3), 4, 'srs down enlightened 3 wrong');
eq(check.nextSrsStage(1, 5), 1, 'srs floor');
eq(check.nextSrsStage(8, 0), 9, 'burn');
eq(check.srsName(5), 'Guru 1', 'srs name');


/* ---------------- reading.js ---------------- */
(function () {
  require(path.join(web, 'reading.js'));
  var RD = globalThis.WK.reading;
  var failedBefore = failed;
  function ok(cond, label) { if (cond) { passed++; return; } failed++; console.log('FAIL ' + label); }

  function v(id, c, r, m, l, p, s) { return { id: id, c: c, r: [].concat(r), m: [].concat(m), l: l, p: p || ['noun'], s: s || [] }; }
  var vocab = [
    v(1, '食べる', 'たべる', 'To Eat', 6, ['ichidan verb', 'transitive verb']),
    v(2, '行く', 'いく', 'To Go', 5, ['godan verb', 'intransitive verb']),
    v(3, '話', 'はなし', 'Story', 8),
    v(4, '話す', 'はなす', 'To Speak', 8, ['godan verb']),
    v(5, '日本', 'にほん', 'Japan', 2, ['proper noun']),
    v(6, '日本語', 'にほんご', 'Japanese Language', 5),
    v(7, '人', 'ひと', 'Person', 1),
    v(8, '高い', 'たかい', ['Tall', 'Expensive'], 3, ['い adjective']),
    v(9, '来る', 'くる', 'To Come', 5, ['verb']),
    v(10, 'お金', 'おかね', 'Money', 5),
    v(11, '父', 'ちち', 'Father', 7),
    v(12, '橋', 'はし', 'Bridge', 9),
    v(13, 'テレビ', [], 'Television', 3),
    v(14, '〜人', 'じん', 'Person Suffix', 3),
    v(15, '銀行', 'ぎんこう', 'Bank', 9),
    v(16, '持ち帰り', 'もちかえり', 'Takeout', 20),
    v(17, '大きい', 'おおきい', 'Big', 2, ['い adjective']),
    v(18, '一人', 'ひとり', 'One Person', 1)
  ];
  var book = {
    units: [{ n: 0, name: 'Must-Know' }, { n: 1, name: 'Unit 1' }, { n: 3, name: 'Unit 3' }],
    items: [
      { k: 'w', n: 1, ja: 'ちち', ro: 'chichi', en: 'my father', f: [['ちち', 'ちち']] },
      { k: 'w', n: 1, ja: 'はし', ro: 'hashi', en: 'chopsticks', f: [['はし', 'はし']] },
      { k: 'w', n: 3, ja: 'いくら', ro: 'ikura', en: 'how much', f: [['いくら', 'いくら']] },
      { k: 'w', n: 3, ja: '時計', ro: 'tokei', en: 'clock', f: [['時計', 'とけい']] },
      { k: 'p', n: 1, ja: '私の父は銀行にいます。', ro: 'Watashi no chichi wa ginkoo ni imasu.', en: 'My father is at the bank.',
        seg: [['私', 'わたし'], 'の', ['父', 'ちち'], 'は', ['銀行', 'ぎんこう'], 'にいます。'] },
      { k: 'p', n: 3, ja: 'これはいくらですか。', ro: 'Kore wa ikura desu ka.', en: 'How much is this?' },
      { k: 'p', n: 3, ja: '___をください。', ro: '', en: 'Please give me ___', skip: true }
    ]
  };

  function same(a, b, label) { eq(JSON.stringify(a), JSON.stringify(b), label); }

  // furigana placement
  same(RD.furigana('食べ', 'たべ'), [['食', 'た'], 'べ'], 'furigana 食べ');
  same(RD.furigana('お金', 'おかね'), ['お', ['金', 'かね']], 'furigana お金');
  same(RD.furigana('持ち帰り', 'もちかえり'), [['持', 'も'], 'ち', ['帰', 'かえ'], 'り'], 'furigana 持ち帰り');
  same(RD.furigana('日本語', 'にほんご'), [['日本語', 'にほんご']], 'furigana 日本語');
  same(RD.furigana('テレビ', ''), ['テレビ'], 'furigana kana only');
  same(RD.furigana('取り皿', 'ちがう'), [['取り皿', 'ちがう']], 'furigana fallback when it does not fit');

  // conjugation endings
  ok(RD.endingsFor('食べる', ['ichidan verb']).indexOf('ま') >= 0, 'ichidan allows ます');
  ok(RD.endingsFor('行く', ['godan verb']).indexOf('っ') >= 0, 'godan く allows って');
  ok(RD.endingsFor('高い', ['い adjective']) === 'いくかけさそ', 'i-adjective endings');
  ok(RD.endingsFor('日本', ['noun']) === '', 'nouns do not conjugate');
  ok(RD.endingsFor('とても', ['adverb']) === '', 'adverbs do not conjugate');

  // slimming a subject as the API returns it
  var slim = RD.slimVocab({ id: 9, object: 'vocabulary', data: {
    characters: '日本', level: 2, parts_of_speech: ['proper noun'],
    readings: [{ reading: 'にっぽん', primary: false }, { reading: 'にほん', primary: true }],
    meanings: [{ meaning: 'Nippon', primary: false }, { meaning: 'Japan', primary: true }],
    context_sentences: [{ ja: '日本にいきたいです。', en: 'I want to go to Japan.' }] } });
  same(slim, { id: 9, c: '日本', r: ['にほん', 'にっぽん'], m: ['Japan', 'Nippon'], l: 2, p: ['proper noun'], s: [['日本にいきたいです。', 'I want to go to Japan.']] }, 'slimVocab');

  var started = new Set([2, 5, 7, 8, 13]);
  var learned = new Set(['食', '行', '話', '日', '本', '語', '人', '高', '来', '金', '父', '一', '大']);
  var idx = RD.buildIndex({ vocab: vocab, started: started, learnedKanji: learned, book: book, bookUnit: 1 });

  function words(text) {
    return RD.analyze(text, idx).tokens.map(function (t) { return text.slice(t.start, t.end) + ':' + t.entry.word + ':' + t.reading; });
  }
  same(words('日本語を話します。'), ['日本語:日本語:にほんご', '話:話す:はな'], 'longest match and verb stem');
  same(words('話をききました。'), ['話:話:はなし'], 'noun before a particle');
  same(words('日本に行って、食べました。'), ['日本:日本:にほん', '行:行く:い', '食べ:食べる:たべ'], 'te-form and masu-form');
  same(words('日本人です。'), ['日本:日本:にほん'], 'single kanji inside a compound is left alone');
  ok(RD.analyze('日本人です。', idx).unresolved === 1, 'unresolved kanji counted');
  same(words('高くないお金'), ['高:高い:たか', 'お金:お金:おかね'], 'adjective stem, word starting with kana');
  same(words('来ます'), ['来:来る:き'], '来ます is read き');
  same(words('来ない'), ['来:来る:こ'], '来ない is read こ');
  same(words('来る'), ['来る:来る:くる'], '来る is read くる');
  same(words('銀行に行く'), ['銀行:銀行:ぎんこう', '行く:行く:いく'], '行 inside 銀行 is not the verb');
  same(words('テレビをみる'), ['テレビ:テレビ:'], 'katakana word');
  same(words('これはいくらですか'), ['いくら:いくら:'], 'hiragana word after a particle');
  same(words('大きい人'), ['大きい:大きい:おおきい', '人:人:ひと'], 'adjective in dictionary form');

  // known / unknown
  var e = {};
  ['父', '橋', '食べる', '行く', 'テレビ'].forEach(function (w) {
    var list = idx.forms.get(w);
    e[w] = list ? list[0].entry : idx.kana.get(w);
  });
  ok(e['父'].meaningKnown && !e['父'].readable, '父 is known from the book (ちち, father) but not readable yet');
  ok(!e['橋'].meaningKnown, '橋 (bridge) is not known just because the book has はし (chopsticks)');
  ok(!e['食べる'].meaningKnown && !e['食べる'].readable, '食べる not started: unknown');
  ok(e['行く'].meaningKnown && e['行く'].readable, '行く started: known and readable');
  ok(idx.kana.get('いくら').meaningKnown === false, 'book word from a later unit is not known yet');
  ok(!idx.forms.has('人') || idx.forms.get('人').length === 1, 'suffix entry 〜人 is ignored');

  // a WaniKani sentence
  var s1 = RD.prepareWaniKani('日本で食べる。', 'I eat in Japan.', vocab[0], idx, 2);
  same(s1.pieces.map(function (p) { return p.t + '|' + p.r + '|' + (p.isNew ? 'n' : ''); }),
    ['日本||', 'で||', '食|た|n', 'べる||n', '。||'], 'wk sentence pieces');
  same(s1.words, [{ word: '食べる', reading: 'たべる', meaning: 'To Eat', tag: 'WaniKani level 6' }], 'wk sentence new words');
  ok(RD.prepareWaniKani('橋をわたる。', '', vocab[11], idx, 2) === null, 'sentence with an unlearned kanji is left out');
  var s2 = RD.prepareWaniKani('父は日本にいます。', 'My father is in Japan.', vocab[10], idx, 2);
  ok(s2 && s2.words.length === 0 && s2.pieces[0].r === 'ちち', 'known from book: furigana but no vocabulary entry');
  ok(RD.prepareWaniKani('父と食べる話', '', vocab[0], idx, 2) === null, 'too many unread words is left out');

  // a book phrase: furigana only where WaniKani has not taught the word
  var unitName = 'Unit 1';
  var b1 = RD.prepareBook(book.items[4], unitName, idx);
  same(b1.pieces.map(function (p) { return p.t + '|' + p.r; }),
    ['私|わたし', 'の|', '父|ちち', 'は|', '銀行|ぎんこう', 'にいます。|'], 'book phrase pieces');
  var idx2 = RD.buildIndex({ vocab: vocab, started: new Set([11, 15]), learnedKanji: learned, book: book, bookUnit: 1 });
  var b2 = RD.prepareBook(book.items[4], unitName, idx2);
  same(b2.pieces.map(function (p) { return p.t + '|' + p.r; }),
    ['私|わたし', 'の|', '父|', 'は|', '銀行|', 'にいます。|'], 'book phrase hides furigana for learned words');
  same(b1.words.map(function (w) { return w.word; }), ['銀行'], 'book phrase new words');

  // collecting and picking
  vocab[0].s = [['日本で食べる。', 'I eat in Japan.'], ['橋で食べる。', 'x']];
  vocab[6].s = [['人がいます。', 'There is a person.'], ['日本で食べる。', 'duplicate']];
  var pool = RD.collect({ index: idx, vocab: vocab, book: book, bookUnit: 1 });
  same([pool.book.length, pool.wk.length], [1, 2], 'collect counts (unit filter, kanji filter, duplicates)');
  var pool3 = RD.collect({ index: idx, vocab: vocab, book: book, bookUnit: 3 });
  ok(pool3.book.length === 2, 'collect includes later units when allowed and skips blanks');
  var seen = {};
  seen[pool.wk[0].key] = true;
  var batch = RD.pickBatch(pool, 'wk', seen, 1);
  ok(batch.length === 1 && batch[0].key === pool.wk[1].key, 'unseen sentences come first');
  ok(RD.pickBatch(pool, 'book', {}, 10).length === 1 && RD.pickBatch(pool, 'all', {}, 10).length === 3, 'pickBatch sources');
  ok(RD.hash('abc') === RD.hash('abc') && RD.hash('abc') !== RD.hash('abd'), 'hash is stable');

  console.log('reading.js checks: ' + (failed - failedBefore === 0 ? 'all passed' : (failed - failedBefore) + ' failed'));
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
