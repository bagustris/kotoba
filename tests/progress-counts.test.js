const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./helpers');

const DAY = 24 * 60 * 60 * 1000;
const stat = (overrides) => ({ seen: 1, correct: 1, wrong: 0, lastSeen: 1, lastCorrect: true, interval: 1, dueAt: Date.now() + DAY, ...overrides });
const blob = (questions) => ({ version: 1, contexts: {}, questions, history: [], contextRenameVersion: 1 });

test('a context is as far as the different questions answered, however often', () => {
  const { ProgressManager } = loadApp();
  ProgressManager.setQuestions('reading-word', 'home', ['家', '窓', '机', '椅子']);
  assert.equal(ProgressManager.getContextProgressPercent('reading-word', 'home'), 0);
  for (let i = 0; i < 10; i++) ProgressManager.recordAnswer('reading-word', 'home', '家', true, 'いえ', 900);
  assert.equal(ProgressManager.getContextProgressPercent('reading-word', 'home'), 25);
  assert.equal(ProgressManager.getContextProgressPercent('reading-word', 'office'), null);
});

test('answers to questions that are gone from the data do not count', () => {
  const { ProgressManager } = loadApp(blob({ 'rw:home:家': stat(), 'rw:home:廃止': stat({ dueAt: 1 }) }));
  ProgressManager.setQuestions('reading-word', 'home', ['家', '窓']);
  assert.equal(ProgressManager.getContextProgressPercent('reading-word', 'home'), 50);
  assert.equal(ProgressManager.getDueCount('reading-word'), 0);
});

test('reviews due are counted over every context, for one mode', () => {
  const { ProgressManager } = loadApp(blob({
    'rw:home:家': stat({ dueAt: Date.now() - 1 }),
    'rw:home:窓': stat(),
    'rw:health:薬': stat({ dueAt: undefined }), // saved before scheduling existed
    'mw:home:家': stat({ dueAt: 1 }),
  }));
  assert.equal(ProgressManager.getDueCount('reading-word'), 0, 'nothing registered yet');
  for (const mode of ['reading-word', 'meaning-word']) {
    ProgressManager.setQuestions(mode, 'home', ['家', '窓', '机']);
    ProgressManager.setQuestions(mode, 'health', ['薬']);
  }
  assert.equal(ProgressManager.getDueCount('reading-word'), 2);
  assert.equal(ProgressManager.getDueCount('meaning-word'), 1);
});

test('answers, resets and another tab are seen at once', () => {
  const { ProgressManager, writeFromOtherTab } = loadApp();
  const seen = () => ProgressManager.getQuestionStats('rw:home:家').seen;
  assert.equal(seen(), 0);
  ProgressManager.recordAnswer('reading-word', 'home', '家', true, 'いえ', 900);
  assert.equal(seen(), 1);
  writeFromOtherTab('kotoba-progress', JSON.stringify(blob({ 'rw:home:家': stat({ seen: 7 }) })));
  assert.equal(seen(), 7);
  ProgressManager.resetAll();
  assert.equal(seen(), 0);
});
