// The backup file (Settings -> バックアップ): saving, checking and restoring.
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp } = require('./helpers');

const PROGRESS = 'kotoba-progress';
const SETTINGS = 'kotoba-settings';

// An app with something of everything stored, and its backup.
function studied() {
  const app = loadApp();
  const { ProgressManager, SettingsManager, Backup, storage } = app;
  ProgressManager.recordAnswer('reading-word', 'home', '家', true, 'いえ', 900);
  ProgressManager.recordAnswer('reading-word', 'home', '窓', false, 'いえ', 1200);
  ProgressManager.recordAnswer('fillblank', 'home', '窓を開けます。|窓', true);
  SettingsManager.set('roundSize', 'all');
  const stores = [ProgressManager.backup, SettingsManager.backup];
  return {
    ...app,
    stores,
    text: Backup.create(stores, new Date(2026, 11, 30, 23, 59)),
    saved: () => Object.fromEntries(storage.store),
    restore: (text) => Backup.restore(Backup.parse(text, stores), stores),
  };
}

const edit = (text, change) => { const file = JSON.parse(text); change(file.data); return JSON.stringify(file); };

// Progress as the first versions stored it, without schedule, history or daily goal.
const old = (text) => edit(text, (data) => {
  data[PROGRESS] = { version: 1, questions: { 'rw:home:机': { seen: 3, correct: 2, wrong: 1 } } };
  data[SETTINGS] = { showHint: false, playAudio: null };
});

test('the file holds everything stored, under the local date', () => {
  const { Backup, text, saved } = studied();
  assert.equal(Backup.fileName(new Date(2026, 0, 5, 0, 1)), 'kotoba-backup-2026-01-05.json');
  const file = JSON.parse(text);
  assert.deepEqual([file.app, file.format, file.savedAt], ['kotoba', 1, new Date(2026, 11, 30, 23, 59).toISOString()]);
  assert.deepEqual(Object.keys(file.data), [PROGRESS, SETTINGS]);
  assert.deepEqual(file.data[PROGRESS], JSON.parse(saved()[PROGRESS]));
  assert.equal(file.data[SETTINGS].roundSize, 'all');
});

test('a file that is not a complete backup of this app is refused, and nothing changes', () => {
  const { Backup, stores, text, saved } = studied();
  const before = saved();
  const refused = (contents, message) => {
    assert.throws(() => Backup.parse(contents, stores), (err) => message.test(err.message), contents.slice(0, 80));
    assert.deepEqual(saved(), before);
  };
  for (const contents of ['', '水,みず', text.slice(0, -20)]) refused(contents, /not a backup file/);
  for (const contents of ['null', '[1]', '{"questions":{}}', text.replace('"app":"kotoba"', '"app":"kanji-drill"')]) {
    refused(contents, /not a Kotoba backup/);
  }
  refused(text.replace('"format":1', '"format":2'), /another version/);
  refused(JSON.stringify({ ...JSON.parse(text), data: undefined }), /damaged/);
  for (const change of [
    (d) => { delete d[PROGRESS]; },
    (d) => { delete d[SETTINGS]; },
    (d) => { d.other = {}; },
    (d) => { d[PROGRESS] = []; },
    (d) => { delete d[PROGRESS].questions; },
    (d) => { d[PROGRESS].version = 2; },
    (d) => { d[PROGRESS].questions['rw:home:家'] = null; },
    (d) => { d[PROGRESS].questions['rw:home:家'].seen = '3'; },
    (d) => { d[PROGRESS].questions['rw:home:家'].dueAt = 'soon'; },
    (d) => { d[PROGRESS].questions['rw:home:窓'].confusions = ['いえ']; },
    (d) => { d[PROGRESS].contexts['rw:home'] = 5; },
    (d) => { d[PROGRESS].history = [1, 0]; },
    (d) => { d[SETTINGS].roundSize = 0; },
    (d) => { d[SETTINGS].autoNext = 'yes'; },
  ]) refused(edit(text, change), /damaged/);
});

test('restoring replaces everything and keeps what was there, once', () => {
  const { ProgressManager: progress, SettingsManager: settings, text, saved, restore } = studied();
  const before = saved();
  assert.equal(progress.backup.count(progress.backup.read()), 3);
  assert.equal(restore(old(text)), true);
  assert.equal(progress.getQuestionStats('rw:home:机').seen, 3);
  assert.equal(progress.getQuestionStats('rw:home:家').seen, 0);
  assert.deepEqual([settings.get('showHint'), settings.get('roundSize')], [false, 10]);
  assert.equal(saved()[`${PROGRESS}.before-restore`], before[PROGRESS]);
  assert.equal(saved()[`${SETTINGS}.before-restore`], before[SETTINGS]);

  const second = saved();
  assert.equal(restore(text), true);
  assert.deepEqual(JSON.parse(saved()[PROGRESS]), JSON.parse(before[PROGRESS]));
  assert.equal(settings.get('roundSize'), 'all');
  assert.equal(saved()[`${PROGRESS}.before-restore`], second[PROGRESS]);
  assert.equal(Object.keys(saved()).length, 4);
});

test('a restored record from an older version goes through the renames at the next start', () => {
  const { text, saved, restore } = studied();
  restore(edit(text, (data) => { data[PROGRESS] = { version: 1, questions: { 'mw:core-vocabulary:きょう': { seen: 3, correct: 2, wrong: 1 } } }; }));
  const { questions } = loadApp(JSON.parse(saved()[PROGRESS])).stored();
  assert.deepEqual(Object.keys(questions), ['mw:calendar-time:今日']);
});

test('with full storage everything is put back, wherever the room runs out', () => {
  // Once without an earlier copy, and once with one that has to come back too.
  for (const hasCopy of [false, true]) {
    const { ProgressManager, storage, text, saved, restore } = studied();
    if (hasCopy) restore(text);
    const large = edit(old(text), (data) => {
      for (let i = 0; i < 40; i++) data[PROGRESS].questions[`rw:home:${i}`] = { seen: 1, correct: 1, wrong: 0 };
    });
    const before = saved();
    const start = storage.used();
    let failures = 0;
    for (storage.room = start; !restore(large); storage.room += 25) {
      failures += 1;
      assert.deepEqual(saved(), before, `${storage.room - start} characters free`);
      assert.equal(ProgressManager.getQuestionStats('rw:home:家').seen, 1);
      assert.ok(failures < 1000);
    }
    assert.ok(failures > 5, 'storage was full at more than one step');
    assert.equal(ProgressManager.getQuestionStats('rw:home:机').seen, 3, 'and with enough room it works');
  }
});

test('a device with nothing saved keeps nothing when the file does not fit', () => {
  const { storage, text, saved, restore } = studied();
  storage.store.clear();
  storage.room = 100;
  assert.equal(restore(text), false);
  assert.deepEqual(saved(), {});
  storage.room = Infinity;
  assert.equal(restore(text), true);
  assert.deepEqual(Object.keys(saved()).sort(), [PROGRESS, SETTINGS]);
});
