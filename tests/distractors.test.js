const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, readJSON } = require('./helpers');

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
  const hasKanji = (s) => /[一-龯]/.test(s);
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
      fillblank: sentences.map((s) => ({ sentence: s.sentence, readings: [s.target] })),
    };
    for (const [mode, pool] of Object.entries(pools)) {
      for (const entry of pool) {
        const [answer] = entry.readings;
        const text = entry.word ?? entry.sentence;
        const options = generator.generate({ text, reading: answer }, pool, { config });
        const right = glosses(answer);
        const clash = options.find((o) => o === answer || [...glosses(o)].some((g) => right.has(g)));
        if (clash !== undefined || options.length < 3) {
          assert.fail(`${mode} ${id} ${text}: ${answer} / ${clash ?? `only ${options.length} options`}`);
        }
        asked++;
      }
    }
  }
  assert.ok(asked > 25000, `only ${asked} questions checked`);
});
