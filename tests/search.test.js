const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, readJSON } = require('./helpers');

const { KotobaSearch } = loadApp();
const words = readJSON('data/contexts.json').flatMap(({ id }) => readJSON(`data/words/${id}.json`));
KotobaSearch.build(words);
const search = (query) => [...KotobaSearch.search(query)];
const first = (query) => search(query)[0]?.word;

test('English finds the word that means it, before the ones that only mention it', () => {
  for (const query of ['go', 'Go', 'to go']) assert.equal(first(query), '行きます', query);
  for (const query of ['eat', 'to eat']) assert.equal(first(query), '食べます', query);
  assert.equal(first('post office'), '郵便局');
  assert.equal(first('t-shirt'), 'Tシャツ');
  assert.equal(first('Thank you.'), 'ありがとう');
  for (const query of ["what's that", 'what’s that']) assert.equal(first(query), 'それ、何ですか？', query);
});

test('every typed word must match', () => {
  assert.ok(search('go out').every((entry) => /\bgo/i.test(entry.meaning) && /\bout/i.test(entry.meaning)));
  assert.deepEqual(search('飲む zebra'), []);
});

test('Japanese is found in any kana, width and form, with or without the bracketed part', () => {
  assert.equal(first('食べる'), '食べます');
  assert.equal(first('たべる'), '食べます');
  for (const query of ['テレビ', 'てれび', 'ﾃﾚﾋﾞ']) assert.equal(first(query), 'テレビ', query);
  assert.deepEqual(search('お寺').map((entry) => entry.word), ['｢お｣寺']);
  assert.equal(first('｢お｣寺'), '｢お｣寺');
  assert.ok(search('寺').some((entry) => entry.word === '｢お｣寺'));
});

test('tags filter exactly, by prefix, and can be left out', () => {
  const tagged = (prefix) => words.filter((entry) => (entry.tags || []).some((tag) => tag.startsWith(prefix)));
  for (const tag of ['minna-no-nihongo', 'minna-', 'minna', 'dekiru-nihongo', '5000']) {
    assert.deepEqual(search(`tag:${tag}`), tagged(tag), tag);
  }
  assert.ok(search('tag:minna water').every((entry) => entry.tags.includes('minna-no-nihongo') && /water/i.test(entry.meaning)));
  const without = search('-tag:minna water');
  assert.ok(without.length > 0 && !without.some((entry) => entry.tags?.includes('minna-no-nihongo')));
});

test('a hyphen or an unfinished tag never matches everything', () => {
  for (const query of ['', ' ', '-', '- -', '～', 'tag:', '-tag:']) assert.deepEqual(search(query), [], query);
  for (const query of ['e-', 'semi-']) assert.deepEqual(search(query), search(query.slice(0, -1)), query);
});
