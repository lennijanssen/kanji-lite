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

// a verb typed without "to"
const verb = { object: 'vocabulary', data: {
  meanings: [{ meaning: 'To Meet', primary: true, accepted_answer: true }, { meaning: 'To Be Born', primary: false, accepted_answer: true },
    { meaning: 'To Understand', primary: false, accepted_answer: true }],
  auxiliary_meanings: [{ meaning: 'To See', type: 'blacklist' }], readings: [{ reading: 'あう', primary: true, accepted_answer: true }] } };
eq(M(verb, 'to meet'), 'correct', 'verb with to');
eq(M(verb, 'meet'), 'invalid', 'verb without to -> reminder, not wrong');
eq(check.evaluateMeaning(verb, 'meet').message, 'This is a verb.', 'reminder text');
eq(M(verb, 'Meet '), 'invalid', 'capitals and spaces do not matter');
eq(M(verb, 'meat'), 'invalid', 'one typo in the bare verb still gets the reminder');
eq(M(verb, 'be born'), 'correct', 'longer answers are within the usual typo allowance anyway');
eq(M(verb, 'understand'), 'correct', 'long verbs already passed without to, and still do');
eq(M(verb, 'greet'), 'incorrect', 'a different word is wrong');
eq(M(verb, 'to walk'), 'incorrect', 'a different verb is wrong');
eq(M(verb, 'see'), 'incorrect', 'a wrong verb without to is wrong');
eq(M(verb, 'chat', ['to chat']), 'invalid', 'works for your own synonyms');
eq(M(kanji, 'to person'), 'incorrect', 'nouns are not affected');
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
// ---- review order ----
(function () {
  var ok = function (cond, label) { eq(!!cond, true, label); };
  var mk = function (id, stage) { return { id: id, data: { srs_stage: stage } }; };
  var list = [mk(1, 7), mk(2, 2), mk(3, 5), mk(4, 1), mk(5, 8), mk(6, 2), mk(7, 4), mk(8, 6), mk(9, 1), mk(10, 5)];
  var stages = function (l) { return l.map(function (a) { return a.data.srs_stage; }).join(''); };
  var ids = function (l) { return l.map(function (a) { return a.id; }).join(','); };
  var seeded = function () { var x = 7; return function () { x = (x * 16807) % 2147483647; return x / 2147483647; }; };

  eq(stages(check.orderReviews(list, 'srs')), '1122455678', 'srs: lowest stage first');
  eq(ids(check.orderReviews(list, 'levels')), '1,2,3,4,5,6,7,8,9,10', 'levels: delivery order kept');
  var app = check.orderReviews(list, 'apprentice');
  ok(app.slice(0, 5).every(function (a) { return a.data.srs_stage <= 4; }) && app.slice(5).every(function (a) { return a.data.srs_stage > 4; }), 'apprentice: stages 1-4 first');
  eq(check.orderReviews(list, 'shuffled').length, 10, 'shuffled keeps every item');
  eq(ids(check.orderReviews(list, 'shuffled').slice().sort(function (a, b) { return a.id - b.id; })), '1,2,3,4,5,6,7,8,9,10', 'shuffled loses and repeats nothing');
  eq(ids(list), '1,2,3,4,5,6,7,8,9,10', 'the list passed in is not changed');
  ok(ids(check.orderReviews(list, 'shuffled', seeded())) !== ids(list), 'shuffled really reorders');
  // same stage is random, not always in delivery order
  var firsts = {};
  for (var n = 0; n < 40; n++) firsts[check.orderReviews(list, 'srs')[0].id] = true;
  ok(firsts[4] && firsts[9] && Object.keys(firsts).length === 2, 'srs: items of one stage come in random order');
  var rest = {};
  for (n = 0; n < 60; n++) rest[check.orderReviews(list, 'apprentice')[5].data.srs_stage] = true;
  ok(Object.keys(rest).length > 1, 'apprentice: the rest is shuffled, not sorted');

  eq(check.orderFromSetting('shuffled'), 'shuffled', 'setting: shuffled');
  eq(check.orderFromSetting('lower_levels_first'), 'levels', 'setting: lower levels');
  eq(check.orderFromSetting('lower_srs_stages_first'), 'srs', 'setting: srs by name');
  eq(check.orderFromSetting('apprentice_first'), 'apprentice', 'setting: apprentice by name');
  eq(check.orderFromSetting(undefined), 'shuffled', 'setting: missing means shuffled');
  eq(check.orderFromSetting('something_new'), 'shuffled', 'setting: unknown means shuffled');
})();

eq(check.nextSrsStage(4, 0), 5, 'srs up');
eq(check.nextSrsStage(4, 1), 3, 'srs down apprentice');
eq(check.nextSrsStage(5, 1), 3, 'srs down guru 1 wrong');
eq(check.nextSrsStage(8, 3), 4, 'srs down enlightened 3 wrong');
eq(check.nextSrsStage(1, 5), 1, 'srs floor');
eq(check.nextSrsStage(8, 0), 9, 'burn');
eq([1, 4, 5, 6, 7, 8, 9].map(check.srsName).join(','), 'Apprentice,Apprentice,Guru,Guru,Master,Enlightened,Burned', 'srs names are categories without numbers');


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

  // ---- which reading each kanji of a word uses ----
  var on = function (r) { return { reading: r, type: 'onyomi' }; };
  var kun = function (r) { return { reading: r, type: 'kunyomi' }; };
  var KR = {
    '谷': [on('こく'), kun('たに'), kun('や')],
    '人': [on('にん'), on('じん'), kun('ひと')],
    '口': [on('こう'), on('く'), kun('くち')],
    '学': [on('がく'), kun('まな')],
    '校': [on('こう')],
    '一': [on('いち'), on('いつ'), kun('ひと')],
    '本': [on('ほん'), kun('もと')],
    '食': [on('しょく'), kun('た'), kun('く')],
    '今': [on('こん'), kun('いま')],
    '日': [on('にち'), on('じつ'), kun('ひ'), kun('か')],
    '金': [on('きん'), on('こん'), kun('かね')],
    '手': [on('しゅ'), kun('て')],
    '紙': [on('し'), kun('かみ')],
    '大': [on('たい'), on('だい'), kun('おお')]
  };
  var split = function (w, r) { return RD.splitByKanji(w, r, KR); };
  var kinds = function (w, r) { var p = split(w, r); return p ? p.map(function (x) { return x.used + ':' + x.type; }).join(' ') : null; };

  eq(kinds('谷', 'たに'), 'たに:kunyomi', 'single kanji word, kun reading');
  eq(split('谷', 'たに')[0].others.map(function (o) { return o.reading; }).join(','), 'こく,や', 'the kanji\'s other readings are listed');
  eq(kinds('人口', 'じんこう'), 'じん:onyomi こう:onyomi', 'two on readings');
  eq(kinds('食べる', 'たべる'), 'た:kunyomi', 'kana after the kanji is matched as kana');
  eq(kinds('お金', 'おかね'), 'かね:kunyomi', 'kana before the kanji');
  eq(kinds('手紙', 'てがみ'), 'て:kunyomi がみ:kunyomi', 'voiced second part (かみ to がみ)');
  ok(split('手紙', 'てがみ')[1].changed && split('手紙', 'てがみ')[1].base === 'かみ' && !split('手紙', 'てがみ')[0].changed, 'the sound change is reported with its source');
  eq(kinds('人々', 'ひとびと'), 'ひと:kunyomi びと:kunyomi', 'repeat mark takes the previous kanji');
  eq(kinds('学校', 'がっこう'), 'がっ:onyomi こう:onyomi', 'small っ in place of く');
  eq(kinds('一本', 'いっぽん'), 'いっ:onyomi ぽん:onyomi', 'small っ and ほ to ぽ together');
  eq(split('一本', 'いっぽん')[0].base, '', 'no source named when two readings fit (いち and いつ)');
  eq(kinds('大人', 'おとな'), null, 'special reading is not divided');
  eq(kinds('今日', 'きょう'), null, 'special reading is not divided (2)');
  eq(kinds('一人', 'ひとり'), null, 'only part of the reading fits: not divided');
  eq(kinds('谷', 'たにし'), null, 'left-over sound: not divided');
  eq(RD.splitByKanji('鬱', 'うつ', KR), null, 'unknown kanji: not divided');
  eq(kinds('人', 'にん'), 'にん:onyomi', 'exact reading preferred');
  eq(kinds('日', 'ひ'), 'ひ:kunyomi', 'word-initial kanji is never voiced');
  eq(kinds('今日', 'こんにち'), 'こん:onyomi にち:onyomi', 'same word, regular reading');

  console.log('reading.js checks: ' + (failed - failedBefore === 0 ? 'all passed' : (failed - failedBefore) + ' failed'));
})();

// ---- level progress and look-alike kanji
(function () {
  const C = globalThis.WK.check;
  const subj = (id, object, extra) => ({ id: id, object: object, data: Object.assign({ characters: 'x' }, extra || {}) });
  const asg = (sid, passed) => ({ data: { subject_id: sid, passed_at: passed ? '2026-01-05T00:00:00Z' : null } });
  const subjects = [subj(1, 'radical'), subj(2, 'radical'), subj(3, 'vocabulary')];
  for (let i = 10; i < 43; i++) subjects.push(subj(i, 'kanji'));
  const assignments = [asg(1, true), asg(2, false), asg(3, true)];
  for (let i = 10; i < 31; i++) assignments.push(asg(i, true));
  for (let i = 31; i < 36; i++) assignments.push(asg(i, false));
  const p = C.levelProgress(subjects, assignments);
  eq(p.kanji.total + ':' + p.kanji.passed, '33:21', 'level progress counts kanji, locked ones included');
  eq(p.radical.total + ':' + p.radical.passed, '2:1', 'level progress counts radicals');
  eq(p.needed, 30, '90% of 33 kanji, rounded up');
  eq(p.toGo, 9, 'kanji still needed to level up');
  eq(C.levelProgress(subjects, assignments.concat([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21].map(i => asg(i + 21, true)))).toGo, 0, 'never below zero');
  eq(C.levelProgress([subj(1, 'kanji', { hidden_at: '2026-01-01' }), subj(2, 'kanji')], []).kanji.total, 1, 'hidden items are left out');
  eq(C.levelProgress([], []).needed, 0, 'empty level');

  eq([0, 0.3, 0.5999].map(C.pickFont).join(','), 'hira,hira,hira', 'main font for the first 60%');
  eq([0.6, 0.7999].map(C.pickFont).join(','), 'noto,noto', 'Noto Sans JP for the next 20%');
  eq([0.8, 0.8999].map(C.pickFont).join(','), 'mincho,mincho', 'old-style print for the next 10%');
  eq([0.9, 0.9999].map(C.pickFont).join(','), 'brush,brush', 'brush for the last 10%');
  (function () {
    const n = { noto: 0, mincho: 0, brush: 0, hira: 0 };
    for (let i = 0; i < 1000; i++) n[C.pickFont(i / 1000)]++;
    eq(n.hira + ':' + n.noto + ':' + n.mincho + ':' + n.brush, '600:200:100:100', 'shares are 60/20/10/10');
  })();

  require(path.join(web, 'render.js'));
  const R = globalThis.WK.render;
  const store = {
    20: subj(20, 'kanji', { characters: '谷', visually_similar_subject_ids: [21, 22], meanings: [{ meaning: 'Valley', primary: true }], readings: [{ reading: 'たに', primary: true }] }),
    21: subj(21, 'kanji', { characters: '合', visually_similar_subject_ids: [], meanings: [{ meaning: 'Suit', primary: true }], readings: [{ reading: 'ごう', primary: true }] }),
    23: subj(23, 'kanji', { characters: '人', visually_similar_subject_ids: [24], meanings: [{ meaning: 'Person', primary: true }], readings: [{ reading: 'じん', primary: true }] })
  };
  const get = id => (id in store ? store[id] : (id === 22 ? null : undefined));
  const word = subj(30, 'vocabulary', { characters: '谷人', component_subject_ids: [20, 23], meanings: [{ meaning: 'x', primary: true }], readings: [{ reading: 'x', primary: true }] });
  eq(R.lookalikeIds(store[20], get).join(','), '21,22', 'look-alikes of a kanji');
  eq(R.lookalikeIds(word, get).join(','), '21,22,24', 'look-alikes of every kanji in a word');
  eq(R.lookalikeIds(word, () => undefined).length, 0, 'none until the word\'s kanji are loaded');
  eq(R.lookalikeIds(subj(40, 'radical'), get).length, 0, 'radicals have none');
  const html = R.subjectInfo(store[20], { getSubject: get });
  const last = html.lastIndexOf('<section');
  eq(html.slice(last).indexOf('Look-alike kanji') > 0, true, 'look-alike section is the last one');
  eq(html.indexOf('Visually similar') < 0, true, 'no longer listed inside Context');
  eq(/合/.test(html.slice(last)), true, 'shows the look-alike');
  const afterReading = R.subjectInfo(word, { first: 'reading', getSubject: get });
  eq(afterReading.slice(afterReading.lastIndexOf('<section')).indexOf('谷 looks like') > 0, true, 'for a word, grouped per kanji, still last after a question');
  eq(R.subjectInfo(store[21], { getSubject: get }).indexOf('Look-alike') < 0, true, 'no section without look-alikes');
  // Everything is shown after either half; the asked half is first, the other below the context.
  const order = h => (h.match(/<section class="[^"]*"/g) || []).map(m => (/sec-(meaning|reading|context|similar)/.exec(m) || [])[1]).join(',');
  const afterMeaning = R.subjectInfo(word, { first: 'meaning', getSubject: get });
  eq(order(afterMeaning), 'meaning,context,reading,similar', 'after a meaning question');
  eq(order(afterReading), 'reading,context,meaning,similar', 'after a reading question');
  eq(order(R.subjectInfo(word, { getSubject: get })), 'meaning,reading,context,similar', 'lessons keep their order');
  eq(afterMeaning.indexOf('info-note') < 0 && afterReading.indexOf('info-note') < 0, true, 'nothing is held back any more');
  eq(order(R.subjectInfo(subj(41, 'radical', { meanings: [{ meaning: 'x', primary: true }] }), { first: 'meaning', getSubject: get })).indexOf('reading') < 0, true, 'a radical has no reading section');
})();

// daily lesson limit and the due-now bar
(function () {
  const C = globalThis.WK.check;
  const midnight = Date.parse('2026-12-30T00:00:00Z');
  const asg = (id, started, stage) => ({ id: id, data: { started_at: started, srs_stage: stage === undefined ? 1 : stage } });
  const fromApi = [
    asg(1, '2026-12-30T08:00:00Z'), asg(2, '2026-12-30T00:00:00Z'),
    asg(3, '2026-12-29T23:59:59Z'),   // yesterday: only shows up because it was reviewed today
    asg(4, '2026-11-02T10:00:00Z'), asg(5, null)
  ];
  eq(C.lessonsToday(fromApi, [], midnight), 2, 'counts lessons started since midnight only');
  eq(C.lessonsToday(fromApi, [1, 9], midnight), 3, 'adds what this device started, without counting one twice');
  eq(C.lessonsToday(null, [7, 8], midnight), 2, 'works from the device alone');
  eq(C.lessonsToday([], [], midnight), 0, 'nothing done yet');

  let a = C.lessonAllowance(20, 5, 75);
  eq([a.capped, a.left, a.waiting].join(), 'true,15,60', 'limit 20, 5 done, 75 unlocked');
  a = C.lessonAllowance(20, 20, 55);
  eq([a.capped, a.left, a.waiting].join(), 'true,0,55', 'limit reached');
  a = C.lessonAllowance(20, 26, 55);
  eq(a.left, 0, 'never below zero when more were done elsewhere');
  a = C.lessonAllowance(20, 5, 8);
  eq([a.capped, a.left, a.waiting].join(), 'false,8,0', 'fewer unlocked than the limit leaves room for');
  a = C.lessonAllowance(0, 50, 75);
  eq([a.capped, a.left, a.waiting].join(), 'false,75,0', 'no limit');
  eq(C.lessonAllowance('', 3, 10).left, 10, 'an empty setting is no limit');
  eq(C.lessonAllowance('12', 2, 40).left, 10, 'the setting may arrive as text');
  eq(C.lessonAllowance(20, 0, 0).capped, false, 'nothing unlocked');

  const due = C.dueByGroup([asg(1, 'x', 1), asg(2, 'x', 4), asg(3, 'x', 5), asg(4, 'x', 6), asg(5, 'x', 7), asg(6, 'x', 8), asg(7, 'x', 8), asg(8, 'x', 9), asg(9, 'x', 0)]);
  eq([due.apprentice, due.guru, due.master, due.enlightened, due.total].join(), '2,2,1,2,7', 'due reviews per stage group, burned and unstarted left out');
  eq(C.dueByGroup([]).total, 0, 'no due reviews');
})();

console.log(passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
