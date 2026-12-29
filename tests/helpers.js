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
  .filter((src) => /^js\/(learning\/|progress\.js|progress-context-renames\.js)/.test(src));

// `progress` is the stored blob the app finds at startup, if any.
function loadApp(progress) {
  const store = new Map();
  if (progress) store.set('kotoba-progress', JSON.stringify(progress));
  const context = vm.createContext({
    localStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
  });
  SCRIPTS.forEach((src) => vm.runInContext(read(src), context, { filename: src }));
  const app = vm.runInContext(
    '({ ProgressManager, DistractorGenerator, DistractorConfig, SimilarityFeatures, StudyNowSelector, PROGRESS_RESPELLINGS })', context
  );
  // Copied into this realm so deepStrictEqual can compare it.
  app.stored = () => JSON.parse(store.get('kotoba-progress'));
  return app;
}

module.exports = { loadApp, readJSON };
