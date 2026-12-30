const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./helpers');

const { ExampleFinder } = loadApp();

const record = (sentence, target, fullReading) => ({ sentence, target, fullReading });
const find = (word, reading, ...records) => [...ExampleFinder.find({ word, reading }, records)].map((r) => r.sentence);

test('sentences written for the word come first, then the ones that contain it', () => {
  const contains = record('駅の前で会いましょう。', '前', 'えきのまえであいましょう。');
  const exact = record('駅はどこですか。', '駅', 'えきはどこですか。');
  assert.deepEqual(find('駅', 'えき', contains, exact), [exact.sentence, contains.sentence]);
});

test('other forms of a verb or adjective count', () => {
  const eats = record('パンを食べています。', 'パン', 'パンをたべています。');
  assert.deepEqual(find('食べます', 'たべます', eats), [eats.sentence]);
  assert.deepEqual(find('食べる', 'たべる', eats), [eats.sentence]);
  const drank = record('水を飲んだ。', '水', 'みずをのんだ。');
  assert.deepEqual(find('飲みます', 'のみます', drank), [drank.sentence]);
  const asks = record('先生に質問しました。', '先生', 'せんせいにしつもんしました。');
  assert.deepEqual(find('質問します', 'しつもんします', asks), [asks.sentence]);
  const cold = record('きのうは寒かったです。', 'きのう', 'きのうはさむかったです。');
  assert.deepEqual(find('寒い', 'さむい', cold), [cold.sentence]);
});

test('a piece of a longer word is not an example', () => {
  assert.deepEqual(find('トラ', 'とら', record('レストランへ行きます。', '行きます', 'レストランへいきます。')), []);
  assert.deepEqual(find('上', 'うえ', record('歌が上手です。', '歌', 'うたがじょうずです。')), []);
  assert.deepEqual(find('焼きます', 'やきます', record('焼き鳥を食べます。', '食べます', 'やきとりをたべます。')), []);
  assert.deepEqual(find('開ける', 'あける', record('店が開きます。', '店', 'みせがあきます。')), []);
  assert.deepEqual(find('立ちます', 'たちます', record('薬が役に立ちました。', '役に立ちました', 'くすりがやくにたちました。')), []);
});

test('the reading must match as well', () => {
  const people = record('店に人がいます。', '店', 'みせにひとがいます。');
  assert.deepEqual(find('人', 'ひと', people), [people.sentence]);
  assert.deepEqual(find('人', 'じん', people), []);
});

test('two records of one sentence give one example', () => {
  const [a, b] = ['水', '飲みます'].map((target) => record('水を飲みます。', target, 'みずをのみます。'));
  assert.deepEqual(find('水', 'みず', a, b), [a.sentence]);
});
