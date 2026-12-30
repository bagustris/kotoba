const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, readJSON, hasKanji } = require('./helpers');

const { DistractorGenerator } = loadApp();

const item = (word, answer) => ({ word, readings: [answer], meaning: '' });
const generate = (target, list) => [...DistractorGenerator.generate(
  { text: target.word, reading: target.readings[0], meaning: '' }, list
)];

test('a wrong option never shares a gloss with the answer', () => {
  const duty = item('義務', 'duty; obligation; responsibility');
  const others = [item('責務', 'duty; obligation'), item('水', 'water'), item('山', 'mountain'), item('川', 'river')];
  assert.deepEqual(generate(duty, [duty, ...others]).sort(), ['mountain', 'river', 'water']);
});

test('glosses match across case, articles, "to", brackets and separators', () => {
  const pairs = [
    ['Today', 'today; this day'],
    ['to finish', 'finish, end'],
    ['a temple', 'the temple'],
    ['to be late', 'late (time)'],
    ['festival / feast', 'Feast'],
    ['Thank you.', 'thank you'],
  ];
  for (const [answer, synonym] of pairs) {
    const target = item('甲', answer);
    assert.deepEqual(generate(target, [target, item('乙', synonym), item('水', 'water')]), ['water'], `${answer} / ${synonym}`);
  }
});

test('glosses that only share a word stay available', () => {
  const target = item('甲', 'first place');
  assert.deepEqual(generate(target, [target, item('乙', 'first-year student')]), ['first-year student']);
});

test('a pool with too few usable options returns only those', () => {
  const target = item('甲', 'duty');
  const synonym = item('乙', 'duty; obligation');
  assert.deepEqual(generate(target, [target]), []);
  assert.deepEqual(generate(target, [target, synonym]), []);
  // Two words with one answer give one option, not a repeated one.
  assert.deepEqual(generate(target, [target, synonym, item('水', 'water'), item('お水', 'water')]), ['water']);
});

// A Fill-in-the-blank record as loadItemList in js/app.js makes it.
const blank = (target, meaning, reading, sentence = `${target}です。`) =>
  ({ sentence, target, readings: [target], meaning: '', targetMeaning: meaning, hintReading: reading });
const fillIn = (target, list) => [...DistractorGenerator.generate(
  { text: target.sentence, reading: target.target, targetMeaning: target.targetMeaning, hintReading: target.hintReading }, list
)];

test('a word that would fill the blank as well is not offered', () => {
  const others = [blank('水', 'water', 'みず'), blank('山', 'mountain', 'やま'), blank('川', 'river', 'かわ')];
  const price = blank('値段', 'price', 'ねだん');
  assert.deepEqual(fillIn(price, [price, blank('価格', 'price; cost', 'かかく'), ...others]).sort(), ['山', '川', '水']);
  const three = blank('3人', 'three people', '3にん');
  const people = blank('三人', 'a group of three', '３ニン');
  assert.deepEqual(fillIn(three, [three, people, ...others]).sort(), ['山', '川', '水']);
  // Another form of the word, whatever its record says it means.
  const [plain, polite] = [blank('しまう', 'put away', 'しまう'), blank('しまいます', 'tidy up', 'しまいます')];
  assert.deepEqual(fillIn(plain, [plain, polite, ...others]).sort(), ['山', '川', '水']);
  assert.deepEqual(fillIn(polite, [plain, polite, ...others]).sort(), ['山', '川', '水']);
  // Also when another record gives the same word a different meaning.
  const cost = blank('価格', 'cost', 'かかく', '価格が上がりました。');
  assert.deepEqual(fillIn(price, [price, cost, blank('価格', 'price', 'かかく'), ...others]).sort(), ['山', '川', '水']);
});

test('it is offered when there are too few others to fill four options', () => {
  const price = blank('値段', 'price', 'ねだん');
  assert.deepEqual(fillIn(price, [price, blank('価格', 'price', 'かかく'), blank('水', 'water', 'みず')]), ['水', '価格']);
});

// Scoring only orders the options, and is far too slow for every pair in the
// data. Without it, asking for all of them checks more than the three shown.
test('every question in the data has three wrong options or more, none also right', () => {
  const { DistractorGenerator: generator, SimilarityFeatures, DistractorConfig } = loadApp();
  SimilarityFeatures.compute = () => ({});
  const config = {
    ...DistractorConfig,
    strategy: { ...DistractorConfig.strategy, score: () => 0 },
    selection: { ...DistractorConfig.selection, distractorCount: Infinity },
  };
  const cache = new Map();
  const glosses = (answer) => {
    if (!cache.has(answer)) cache.set(answer, new Set(answer.toLowerCase().split(';').map((s) => s.trim())));
    return cache.get(answer);
  };
  let asked = 0;
  for (const { id } of readJSON('data/contexts.json')) {
    const words = readJSON(`data/words/${id}.json`);
    const sentences = readJSON(`data/sentences/${id}.json`);
    // The same pools as loadItemList in js/app.js.
    const pools = {
      'reading-word': words.filter((w) => hasKanji(w.word)).map((w) => ({ word: w.word, readings: [w.reading] })),
      'meaning-word': words.map((w) => ({ word: w.word, readings: [w.meaning] })),
      'reading-sentence': sentences.filter((s) => hasKanji(s.target)).map((s) => ({ sentence: s.sentence, readings: [s.reading] })),
      'meaning-sentence': sentences.map((s) => ({ sentence: s.sentence, readings: [s.meaning] })),
      fillblank: sentences.map((s) => blank(s.target, s.meaning, s.reading, s.sentence)),
    };
    for (const [mode, pool] of Object.entries(pools)) {
      for (const entry of pool) {
        const [answer] = entry.readings;
        const text = entry.word ?? entry.sentence;
        const options = generator.generate({ ...entry, text, reading: answer }, pool, { config });
        const right = glosses(answer);
        const clash = options.find((o) => o === answer || [...glosses(o)].some((g) => right.has(g)));
        if (clash !== undefined || options.length < 3) {
          assert.fail(`${mode} ${id} ${text}: ${answer} / ${clash ?? `only ${options.length} options`}`);
        }
        if (mode === 'fillblank') {
          const correct = glosses(entry.targetMeaning);
          const shown = options.slice(0, 3);
          const fits = pool.find((e) => shown.includes(e.target)
            && (e.hintReading === entry.hintReading || [...glosses(e.targetMeaning)].some((g) => correct.has(g))));
          if (fits) assert.fail(`${id} ${text}: ${fits.target} fits as well as ${answer}`);
        }
        asked++;
      }
    }
  }
  assert.ok(asked > 25000, `only ${asked} questions checked`);
});
