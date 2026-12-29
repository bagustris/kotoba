const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./helpers');

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 29);

const words = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const pool = (id, n) => ({ id, words: words(id, n) });

// `studied`: { [contextId]: how many of its first words were answered }. Not due unless given in `dueAt`.
function select(pools, roundSize, studied = {}, dueAt = {}) {
  const questions = {};
  for (const [id, n] of Object.entries(studied)) {
    words(id, n).forEach((word) => {
      questions[`rw:${id}:${word}`] = { seen: 1, correct: 1, wrong: 0, lastSeen: NOW - DAY, lastCorrect: true, interval: 5, dueAt: NOW + 4 * DAY };
    });
  }
  for (const [key, at] of Object.entries(dueAt)) questions[`rw:${key}`].dueAt = at;
  const { StudyNowSelector } = loadApp({ version: 1, contexts: {}, questions, history: [], contextRenameVersion: 1 });
  return StudyNowSelector.select(pools, roundSize, NOW);
}

test('the first context is picked when nothing has been studied', () => {
  assert.equal(select([pool('a', 30), pool('b', 90)], 10), 'a');
  assert.equal(select([pool('a', 30), pool('b', 90)], 'all'), 'a');
});

test('a sized round opens in the first context that can fill it with new words', () => {
  const pools = [pool('a', 30), pool('b', 30), pool('c', 30)];
  assert.equal(select(pools, 10, { a: 25 }), 'b');
  assert.equal(select(pools, 5, { a: 25 }), 'a');
});

test('a sized round falls back to the context with the most new words', () => {
  assert.equal(select([pool('a', 30), pool('b', 30), pool('c', 30)], 10, { a: 28, b: 24, c: 27 }), 'b');
});

test('an All round prefers an entirely new context over a partly studied one', () => {
  // a has 60 new words, but asking all of it repeats 40.
  assert.equal(select([pool('a', 100), pool('b', 20)], 'all', { a: 40 }), 'b');
});

test('an All round otherwise opens where the largest share is new', () => {
  // By count a would win (50 against 18), by share b does (50% against 90%).
  assert.equal(select([pool('a', 100), pool('b', 20)], 'all', { a: 50, b: 2 }), 'b');
});

test('the most overdue review comes before new words', () => {
  const pools = [pool('a', 30), pool('b', 30), pool('c', 30)];
  const due = { 'b:b0': NOW - DAY, 'c:c0': NOW - 2 * DAY };
  assert.equal(select(pools, 10, { b: 1, c: 1 }, due), 'c');
  assert.equal(select(pools, 'all', { b: 1, c: 1 }, due), 'c');
});

test('a word studied in another context is not new', () => {
  const shared = { id: 'b', words: words('a', 20) };
  assert.equal(select([shared, pool('c', 20)], 10, { a: 20 }), 'c');
});

test('nothing due and nothing new gives null', () => {
  assert.equal(select([pool('a', 5), { id: 'b', words: [] }], 10, { a: 5 }), null);
});
