// Loads the app's plain <script> files into a fresh context, the way
// index.html does, with an in-memory localStorage. No dependencies.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const readJSON = (file) => JSON.parse(read(file));

// index.html is the single source for script order. The DOM-bound files are left out.
const SCRIPTS = [...read('index.html').matchAll(/<script src="(js\/[^"]+)"/g)]
  .map((m) => m[1])
  .filter((src) => /^js\/(learning\/|(progress|progress-context-renames|japanese-text|examples|search|backup|settings)\.js)/.test(src));

// `progress` is the stored blob the app finds at startup, if any. The returned
// `storage` has the raw `store` and its `room`, the characters that fit in it.
function loadApp(progress) {
  const store = new Map();
  const storage = {
    store,
    room: Infinity,
    used: () => [...store].reduce((sum, [key, value]) => sum + key.length + value.length, 0),
  };
  if (progress) store.set('kotoba-progress', JSON.stringify(progress));
  const listeners = {};
  const context = vm.createContext({
    localStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => {
        const held = store.has(key) ? key.length + store.get(key).length : 0;
        if (storage.used() - held + key.length + String(value).length > storage.room) throw new Error('QuotaExceededError');
        store.set(key, String(value));
      },
      removeItem: (key) => store.delete(key),
    },
    addEventListener: (type, listener) => { listeners[type] = listener; },
  });
  SCRIPTS.forEach((src) => vm.runInContext(read(src), context, { filename: src }));
  const app = vm.runInContext(
    '({ ProgressManager, SettingsManager, Backup, JapaneseText, ExampleFinder, KotobaSearch, DistractorGenerator, '
    + 'DistractorConfig, SimilarityFeatures, StudyNowSelector, PROGRESS_RESPELLINGS })', context
  );
  app.storage = storage;
  // What the browser does after another tab wrote `key`.
  app.writeFromOtherTab = (key, value) => { store.set(key, value); listeners.storage({ key }); };
  // Copied into this realm so deepStrictEqual can compare it.
  app.stored = () => JSON.parse(store.get('kotoba-progress'));
  return app;
}

const hasKanji = (text) => /[一-龯]/.test(text);

// { [progress mode]: [progress text of every question] } for one context, like
// registerQuestions in js/app.js.
function progressTexts({ ProgressManager }, id) {
  const words = readJSON(`data/words/${id}.json`).map((w) => w.word);
  const sentences = readJSON(`data/sentences/${id}.json`);
  const texts = (entries) => [...ProgressManager.withProgressText(entries)].map((e) => e.progressText);
  return {
    'reading-word': words.filter(hasKanji),
    'meaning-word': words,
    'reading-sentence': texts(sentences.filter((s) => hasKanji(s.target))),
    'meaning-sentence': texts(sentences),
    fillblank: texts(sentences),
  };
}

module.exports = { loadApp, readJSON, hasKanji, progressTexts };
