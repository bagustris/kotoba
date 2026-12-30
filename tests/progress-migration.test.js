const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, readJSON } = require('./helpers');

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 1);

function stat(overrides = {}) {
  const s = { seen: 1, correct: 1, wrong: 0, lastSeen: T0, lastCorrect: true, confusions: {}, interval: 1, latencies: [], ...overrides };
  return { dueAt: s.lastSeen + s.interval * DAY, ...s };
}

function migrate(questions, extra = {}) {
  const app = loadApp({ version: 1, contexts: {}, questions, history: [], contextRenameVersion: 1, ...extra });
  return { app, ...app.stored() };
}

const REMOVED = [
  ['calendar-time', 'きょう', 'calendar-time', '今日'],
  ['calendar-time', '十年', 'workplace', '10年'],
  ['community-events', '祭', 'life-events', 'お祭り'],
  ['numbers-counters', '三角形', 'classroom', '三角（形）'],
  ['numbers-counters', '一位', 'economy-society', '1位'],
  ['numbers-counters', '百点', 'classroom', '100点'],
  ['classroom', '一年生', 'life-story', '1年生'],
  ['neighborhood', 'お寺', 'neighborhood', '｢お｣寺'],
];

for (const [oldContext, oldWord, context, word] of REMOVED) {
  test(`${oldWord} carries its Reading and Meaning progress to ${word}`, () => {
    const reading = stat({ seen: 4, correct: 3, wrong: 1, interval: 6.25, confusions: { あ: 1 }, latencies: [900, 1200] });
    const meaning = stat({ seen: 2, correct: 2, interval: 2.5 });
    const { app, questions, contexts } = migrate({
      [`rw:${oldContext}:${oldWord}`]: reading,
      [`mw:${oldContext}:${oldWord}`]: meaning,
    });
    assert.deepEqual(questions, { [`rw:${context}:${word}`]: reading, [`mw:${context}:${word}`]: meaning });
    assert.deepEqual(contexts, {
      [`rw:${context}`]: { answered: 4, correct: 3 },
      [`mw:${context}`]: { answered: 2, correct: 2 },
    });
    assert.ok(app.ProgressManager.isWordStudied(word));
  });
}

test('the respelled sentence keeps its progress', () => {
  const s = stat();
  const { questions } = migrate({ 'fb:calendar-time:きょうは、お客さんがたくさん来ました。': s });
  assert.deepEqual(questions, { 'fb:calendar-time:今日は、お客さんがたくさん来ました。': s });
});

// What a mode stores progress under in one context, as app.js builds it: see
// loadItemList() and withProgressText() there.
const textsByMode = new Map();
function progressTexts(id, mode) {
  const key = `${mode}:${id}`;
  if (textsByMode.has(key)) return textsByMode.get(key);
  const isDrilled = (text) => !mode.startsWith('reading-') || /[一-龯]/.test(text);
  const texts = new Set();
  if (mode.endsWith('-word')) {
    readJSON(`data/words/${id}.json`).filter((w) => isDrilled(w.word)).forEach((w) => texts.add(w.word));
  } else {
    readJSON(`data/sentences/${id}.json`).filter((s) => isDrilled(s.target))
      .forEach((s) => texts.add(texts.has(s.sentence) ? `${s.sentence}|${s.target}` : s.sentence));
  }
  textsByMode.set(key, texts);
  return texts;
}

const MODES = ['reading-word', 'meaning-word', 'reading-sentence', 'meaning-sentence', 'fillblank'];

test('every respelling leads from a dropped entry to one that exists', () => {
  const { PROGRESS_RESPELLINGS } = loadApp();
  for (const [oldContext, oldText, context, text, modes] of PROGRESS_RESPELLINGS) {
    for (const mode of modes ?? MODES) {
      assert.ok(!progressTexts(oldContext, mode).has(oldText), `${oldText} is still in ${oldContext} (${mode})`);
    }
    const isKept = (mode) => progressTexts(context, mode).has(text);
    assert.ok(modes ? modes.every(isKept) : MODES.some(isKept), `${text} is not in ${context}`);
  }
});

test('words that shared a sentence each keep their own progress', () => {
  const [first, second] = [stat({ seen: 5, correct: 5 }), stat({ seen: 2, correct: 2 })];
  const { questions } = migrate({
    'ms:disaster-prep:地震のあと、津波が発生しました。': first,
    'ms:disaster-prep:地震のあと、津波が発生しました。|波': second,
  });
  assert.deepEqual(questions, {
    'ms:disaster-prep:地震のあと、津波が発生しました。': first,
    'ms:disaster-prep:今日は海の波が高いです。': second,
  });
});

test('a respelling limited to one mode leaves the others alone', () => {
  // Reading only ever asked for 酢 here; the other modes ask for ごまだれ first.
  const [reading, meaning] = [stat({ seen: 5, correct: 5 }), stat({ seen: 2, correct: 2 })];
  const { questions } = migrate({
    'rs:cooking:たれは、ポン酢とごまだれがあります。': reading,
    'ms:cooking:たれは、ポン酢とごまだれがあります。': meaning,
  });
  assert.deepEqual(questions, {
    'rs:cooking:野菜に酢を少しかけます。': reading,
    'ms:cooking:たれは、ポン酢とごまだれがあります。': meaning,
  });
});

test('今日 can be drilled in Reading mode', () => {
  const [today, ...rest] = readJSON('data/words/calendar-time.json').filter((w) => w.reading === 'きょう');
  assert.equal(today.word, '今日');
  assert.deepEqual(rest, []);
});

const OLD = 'rw:calendar-time:十年';
const KEPT = 'rw:workplace:10年';

test('progress under both spellings is added up and the longer interval kept', () => {
  const kept = stat({ seen: 6, correct: 5, wrong: 1, interval: 39, confusions: { a: 1, b: 1 }, latencies: [1, 2, 3, 4] });
  const old = stat({ seen: 2, correct: 1, wrong: 1, lastSeen: T0 + DAY, confusions: { b: 2 }, latencies: [5, 6] });
  const { questions, contexts } = migrate({ [KEPT]: kept, [OLD]: old });
  assert.deepEqual(questions, {
    [KEPT]: {
      seen: 8, correct: 6, wrong: 2, lastSeen: old.lastSeen, lastCorrect: true, confusions: { a: 1, b: 3 },
      interval: 39, dueAt: kept.dueAt, latencies: [2, 3, 4, 5, 6],
    },
  });
  assert.deepEqual(contexts, { 'rw:workplace': { answered: 8, correct: 6 } });
});

test('a lapse on the latest answer resets the merged schedule, whichever spelling it was on', () => {
  const known = stat({ interval: 39 });
  const lapsed = stat({ correct: 0, wrong: 1, lastCorrect: false, lastSeen: T0 + DAY, interval: 0 });
  for (const questions of [{ [KEPT]: known, [OLD]: lapsed }, { [KEPT]: lapsed, [OLD]: known }]) {
    const merged = migrate(questions).questions[KEPT];
    assert.equal(merged.interval, 0);
    assert.equal(merged.dueAt, lapsed.dueAt);
    assert.equal(merged.lastCorrect, false);
  }
});

test('records from before scheduling and latency existed still merge', () => {
  const legacy = { seen: 3, correct: 2, wrong: 1, lastSeen: T0 - DAY, lastCorrect: true };
  const merged = migrate({ [KEPT]: legacy, [OLD]: stat({ latencies: [800] }) }).questions[KEPT];
  assert.equal(merged.seen, 4);
  assert.equal(merged.interval, 1);
  assert.equal(merged.dueAt, T0 + DAY);
  assert.deepEqual(merged.latencies, [800]);
});

test('older blobs go through the context renames first, then the respellings', () => {
  const s = stat();
  const { questions } = migrate({ 'mw:core-vocabulary:きょう': s }, { contextRenameVersion: 0 });
  assert.deepEqual(questions, { 'mw:calendar-time:今日': s });
});

test('a second start changes nothing, and other progress is left alone', () => {
  const first = migrate({ [OLD]: stat(), [KEPT]: stat(), 'rw:calendar-time:今日中': stat() });
  assert.deepEqual(Object.keys(first.questions).sort(), ['rw:calendar-time:今日中', KEPT].sort());
  const blob = first.app.stored();
  assert.deepEqual(loadApp(blob).stored(), blob);
});
