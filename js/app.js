const OPTIONS_COUNT = 4;

const INSTRUCTIONS = {
  'reading-word': ['正しい読み方は？', 'Choose the correct reading'],
  'reading-sentence': ['緑字の読み方は？', 'Choose the reading for the highlighted word'],
  'meaning-word': ['正しい意味は？', 'Choose the correct meaning'],
  'meaning-sentence': ['緑字の意味は？', 'Choose the meaning of the highlighted word'],
  fillblank: ['空欄に入る言葉は？', 'Choose the word that fits the blank'],
};

const state = {
  mode: 'reading', // 'reading' | 'meaning' | 'fillblank'
  scope: 'word', // 'word' | 'sentence' — irrelevant (always 'sentence') for fillblank
  context: null,
  itemList: [],
  picks: [], // the round's items, in order; a missed one is in again (see handleAnswer)
  questions: [], // what buildQuestion made of each pick, empty until it's shown
  round: null, // the { mode, scope, context } those belong to
  isRepeat: false, // もう一回: the questions of the round before (see repeatRound)
  index: 0,
  score: 0,
  missed: [],
  correctItems: [],
  // performance.now() stamp taken when the current question finished
  // rendering; nulled once consumed so a re-render can't double-count.
  questionShownAt: null,
  screen: 'home',
};

let CONTEXTS = [];

const el = {
  screens: {
    home: document.getElementById('screen-home'),
    quiz: document.getElementById('screen-quiz'),
    summary: document.getElementById('screen-summary'),
  },
  modeButtons: document.querySelectorAll('#mode-toggle .toggle-btn'),
  scopeToggleRow: document.getElementById('scope-toggle'),
  scopeButtons: document.querySelectorAll('#scope-toggle .toggle-btn'),
  contextGrid: document.getElementById('context-grid'),
  contextProgressList: document.getElementById('context-progress-list'),
  btnQuit: document.getElementById('btn-quit'),
  btnRetry: document.getElementById('btn-retry'),
  btnHome: document.getElementById('btn-home'),
  btnHomeTitle: document.getElementById('btn-home-title'),
  quizProgress: document.getElementById('quiz-progress'),
  quizWord: document.getElementById('quiz-word'),
  quizPitch: document.getElementById('quiz-pitch'),
  quizHint: document.getElementById('quiz-hint'),
  quizInstruction: document.getElementById('quiz-instruction'),
  quizOptions: document.getElementById('quiz-options'),
  quizExamples: document.getElementById('quiz-examples'),
  quizContinue: document.getElementById('quiz-continue'),
  quizLeechBadge: document.getElementById('quiz-leech-badge'),
  summaryScore: document.getElementById('summary-score'),
  summaryGoal: document.getElementById('summary-goal'),
  dailyGoalText: document.getElementById('daily-goal-text'),
  searchResults: document.getElementById('search-results'),
  btnStudyNow: document.getElementById('btn-study-now'),
  btnSummaryStudy: document.getElementById('btn-summary-study'),
  summaryMissed: document.getElementById('summary-missed'),
  summaryCorrect: document.getElementById('summary-correct'),
  fileWarning: document.getElementById('file-protocol-warning'),
  loadError: document.getElementById('load-error-banner'),
  btnSettings: document.getElementById('btn-settings'),
  btnSettingsClose: document.getElementById('btn-settings-close'),
  settingsOverlay: document.getElementById('settings-overlay'),
  settingShowHint: document.getElementById('setting-show-hint'),
  settingFurigana: document.getElementById('setting-furigana'),
  settingPitchAccent: document.getElementById('setting-pitch-accent'),
  settingAutoNext: document.getElementById('setting-auto-next'),
  settingPlayAudio: document.getElementById('setting-play-audio'),
  settingShowExamples: document.getElementById('setting-show-examples'),
  settingRoundSizeButtons: document.querySelectorAll('#setting-round-size .segmented-btn'),
  installButton: document.getElementById('btn-install'),
  installHint: document.getElementById('settings-install-hint'),
  updateRow: document.getElementById('settings-update-row'),
  updateButton: document.getElementById('btn-update'),
  updateHint: document.getElementById('settings-update-hint'),
  aboutVersion: document.getElementById('about-version'),
  btnBackupSave: document.getElementById('btn-backup-save'),
  btnBackupRestore: document.getElementById('btn-backup-restore'),
  backupFile: document.getElementById('backup-file'),
  backupHint: document.getElementById('settings-backup-hint'),
};

function showScreen(name) {
  state.screen = name;
  Object.entries(el.screens).forEach(([key, section]) => {
    section.classList.toggle('hidden', key !== name);
  });
  // Cancels handleAnswer's pending advance-to-next-question timer whenever
  // navigation happens — otherwise quitting mid-question leaves it ticking,
  // and it later fires against whatever round is active by then (see
  // advanceTimer's comment above startRound). A no-op once the timer has
  // already fired on its own.
  clearAdvanceTimer();
  // Also abandon any manual "continue" wait and stop any spoken reading so
  // neither carries into the next screen.
  cancelContinue();
  AudioPlayer.stop();
  if (name === 'home') {
    ProgressView.renderAll();
    renderContextProgressList();
    renderDailyGoal();
  }
}

function shuffle(array) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path} (HTTP ${res.status})`);
  return res.json();
}

// Word entries use `word`, sentence entries use `sentence` — same identity
// scheme DistractorGenerator uses (see js/learning/distractors/DistractorGenerator.js).
function itemText(entry) {
  return entry.word ?? entry.sentence;
}

// Whether a string contains at least one kanji character — furigana over a
// kana-only word (メニュー, ノート, ...) would just repeat the word itself,
// so ruby rendering is skipped for those (see wordMarkup/handleAnswer).
function hasKanji(str) {
  return /[一-龯]/.test(str || '');
}

// One <ruby> per kanji run, so a long phrase can wrap (see JapaneseText.furigana).
function rubyHTML(word, reading) {
  return JapaneseText.furigana(word, reading)
    .map((run) => (run.reading === null ? run.text : `<ruby>${run.text}<rt>${run.reading}</rt></ruby>`))
    .join('');
}

// Escapes text before it's written into innerHTML. Quiz text is data-file
// sourced (trusted, validated by tools/check_data.py), but any renderer that
// interpolates raw strings into HTML must escape first — otherwise a stray
// `<`/`&`/`"` in a sentence would be parsed as markup instead of shown as
// text (and any compromised data source could inject script). Secondary
// renderers (e.g. renderExamples) escape; the primary question renderers keep
// the historical raw-insert behavior because they additionally build markup.
const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}

// Wraps just the target word in a highlight span so sentence-scope questions
// show which word is being quizzed. `innerHTML` overrides what's rendered
// inside the highlight (e.g. plain text vs. a ruby reading).
function highlightTarget(sentence, target, innerHTML) {
  const start = sentence.indexOf(target);
  if (start === -1) return sentence;
  const end = start + target.length;
  return `${sentence.slice(0, start)}<span class="quiz-sentence-target">${innerHTML ?? target}</span>${sentence.slice(end)}`;
}

// Fill-in-the-blank replaces the target word with a placeholder instead of
// highlighting it — the whole point of this mode is that the word isn't
// visible until answered. `revealHTML` swaps the placeholder for the actual
// word (optionally with furigana) once the question has been answered.
function blankSentence(sentence, target, revealHTML) {
  const start = sentence.indexOf(target);
  if (start === -1) return sentence;
  const end = start + target.length;
  const inner = revealHTML
    ? `<span class="quiz-sentence-target">${revealHTML}</span>`
    : `<span class="quiz-blank">${'＿'.repeat(target.length)}</span>`;
  return `${sentence.slice(0, start)}${inner}${sentence.slice(end)}`;
}

// Meaning mode's hint is the word's reading — shown as furigana above the
// word itself (kanji-drill style) rather than as separate text, and only
// when there's a kanji to annotate. Returns plain text otherwise, so the
// caller can set it via innerHTML uniformly either way.
function wordMarkup(q) {
  const word = q.target ?? q.text;
  if (state.mode === 'meaning' && furiganaEnabled() && hasKanji(word)) return rubyHTML(word, q.meaning);
  return word;
}

// Master switch for reading annotations (ruby) over kanji: the meaning-mode
// hint furigana and the post-answer reveal furigana. Off means plain text
// everywhere; spoken readings (playAudio) are independent of this.
function furiganaEnabled() {
  return SettingsManager.get('furigana') !== false;
}

// Pitch accent: opt-in (see SettingsManager DEFAULTS), word scope only,
// shown after the answer is revealed (see handleAnswer) since the pattern
// is derived from the reading — showing it earlier would leak the reading
// answer in Reading mode before the learner has answered.
function pitchAccentEnabled() {
  return SettingsManager.get('pitchAccent') === true;
}

// One dot per mora, high pitch drawn higher than low pitch, dots joined by
// straight lines — the standard pitch-accent-diagram convention (as used by
// most pitch accent dictionaries/tools), built fresh here as plain SVG.
function pitchAccentSVG(pattern) {
  const stepX = 18;
  const padX = 8;
  const highY = 6;
  const lowY = 20;
  const r = 3;
  const width = padX * 2 + stepX * Math.max(pattern.length - 1, 0);
  const points = pattern.map((level, i) => ({ x: padX + i * stepX, y: level === 'H' ? highY : lowY }));
  const lines = points.slice(1).map((p, i) =>
    `<line x1="${points[i].x}" y1="${points[i].y}" x2="${p.x}" y2="${p.y}" />`
  ).join('');
  const dots = points.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${r}" />`).join('');
  return `<svg class="pitch-svg" viewBox="0 0 ${width} 26" width="${width}" height="26" aria-hidden="true">${lines}${dots}</svg>`;
}

// Looks up (word, reading) in the pitch-accent table and renders/hides
// #quiz-pitch accordingly. No-op (hidden) when the setting is off or there's
// no data for this exact word+reading pair — most words don't have an entry
// (see data/pitch-accent.json), so silent absence is the expected case.
function renderPitchAccent(word, reading) {
  if (!pitchAccentEnabled()) {
    el.quizPitch.classList.add('hidden');
    el.quizPitch.innerHTML = '';
    return;
  }
  const entry = PitchAccent.lookup(word, reading);
  if (!entry) {
    el.quizPitch.classList.add('hidden');
    el.quizPitch.innerHTML = '';
    return;
  }
  el.quizPitch.innerHTML = pitchAccentSVG(entry.pattern);
  el.quizPitch.classList.remove('hidden');
}

// The combined ProgressManager mode key for the current selection — Reading
// and Meaning fork on scope, Fill-in-blank doesn't.
function progressModeKey() {
  return state.mode === 'fillblank' ? 'fillblank' : `${state.mode}-${state.scope}`;
}

async function registerQuestions() {
  await Promise.all(CONTEXTS.map(async ({ id }) => {
    const [words, sentences] = await Promise.all([
      fetchJSON(`data/words/${id}.json`),
      fetchJSON(`data/sentences/${id}.json`),
    ]);
    // The same items as loadItemList asks.
    const wordTexts = words.map((entry) => entry.word);
    const sentenceTexts = (entries) => ProgressManager.withProgressText(entries).map((entry) => entry.progressText);
    ProgressManager.setQuestions('reading-word', id, wordTexts.filter(hasKanji));
    ProgressManager.setQuestions('reading-sentence', id, sentenceTexts(sentences.filter((entry) => hasKanji(entry.target))));
    ProgressManager.setQuestions('meaning-word', id, wordTexts);
    ProgressManager.setQuestions('meaning-sentence', id, sentenceTexts(sentences));
    ProgressManager.setQuestions('fillblank', id, sentenceTexts(sentences));
  }));
}

// A context may restrict which modes it's meaningful in (e.g. "particle"
// is Meaning/Fill-in-blank only — reading a bare kana particle is trivial).
// No `modes` field means all three modes apply, as before.
function contextAllowsMode(ctx, mode) {
  return !ctx.modes || ctx.modes.includes(mode);
}

function renderContextGrid() {
  el.contextGrid.innerHTML = '';
  CONTEXTS.filter((c) => contextAllowsMode(c, state.mode)).forEach(({ id, label, labelEn }, i) => {
    const btn = document.createElement('button');
    btn.className = 'context-btn';
    btn.dataset.context = id;
    const shortcut = i < 9 ? `<span class="key-badge key-badge-corner">${i + 1}</span>` : '';
    btn.innerHTML = `${shortcut}${label}<span>${labelEn}</span>`;
    btn.addEventListener('click', () => selectContext(id));
    el.contextGrid.appendChild(btn);
  });
}

function renderContextProgressList() {
  const contexts = CONTEXTS.filter((c) => contextAllowsMode(c, state.mode));
  ProgressView.renderContextList(progressModeKey(), contexts.map((c) => ({ id: c.id, name: c.label })));
}

el.contextProgressList.addEventListener('click', (e) => {
  const btn = e.target.closest('.context-row-reset');
  if (!btn) return;
  const contextId = btn.dataset.context;
  const ctx = CONTEXTS.find((c) => c.id === contextId);
  if (!confirm(`${ctx.label}の成績をリセットしますか？\nReset progress for ${ctx.label}?`)) return;
  ProgressManager.reset(progressModeKey(), contextId);
  renderContextProgressList();
});

// Mode and scope are both plain toggles on the front page (like kanji-drill's
// mode toggle sitting above its grade grid) — picking one just relabels the
// context grid/progress list below rather than navigating to another screen.
function selectMode(mode) {
  state.mode = mode;
  el.modeButtons.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));

  // Fill-in-blank is sentence-only by nature (see README "Modes") — there's
  // nothing to choose, so the scope toggle has no reason to be shown.
  el.scopeToggleRow.classList.toggle('hidden', mode === 'fillblank');
  if (mode === 'fillblank') {
    state.scope = 'sentence';
  } else if (state.scope !== 'word' && state.scope !== 'sentence') {
    state.scope = 'word';
  }
  el.scopeButtons.forEach((b) => b.classList.toggle('active', b.dataset.scope === state.scope));

  renderContextGrid();
  renderContextProgressList();
}

function selectScope(scope) {
  state.scope = scope;
  el.scopeButtons.forEach((b) => b.classList.toggle('active', b.dataset.scope === scope));
  renderContextProgressList();
}

function selectContext(id) {
  state.context = id;
  startSession();
}

el.modeButtons.forEach((btn) => btn.addEventListener('click', () => selectMode(btn.dataset.mode)));
el.scopeButtons.forEach((btn) => btn.addEventListener('click', () => selectScope(btn.dataset.scope)));
el.btnQuit.addEventListener('click', () => showScreen('home'));
el.btnHome.addEventListener('click', () => showScreen('home'));
el.btnHomeTitle.addEventListener('click', () => showScreen('home'));
el.btnRetry.addEventListener('click', () => repeatRound());

// The only way to advance past a wrong answer, or any answer when autoNext is
// off — tapping elsewhere on the page (including the word/sentence, see below) no
// longer advances. A single listener that only acts while armContinue() has
// set awaitingContinue, so nothing to add/remove per question.
el.quizContinue.addEventListener('click', () => {
  if (awaitingContinue) advanceQuestion();
});

// Tapping the word/sentence while awaiting a manual continue replays the
// revealed reading instead of advancing (see replayReading/armContinue) — a
// no-op before answering or while a right answer moves on by itself
// (awaitingContinue is only ever true during the manual-continue wait).
el.quizWord.addEventListener('click', () => {
  if (awaitingContinue) replayReading();
});

function progressTextOf(item) {
  return item.progressText ?? itemText(item);
}

// Reshapes the raw data/*.json entries into a uniform shape the learning
// engine understands: `readings` holds the correct-answer string(s) being
// quizzed, `meaning` holds whatever secondary text is used as a togglable
// hint. Which raw field lands in which uniform field flips between Reading
// (answer = reading, hint = English meaning) and Meaning (answer = English
// meaning, hint = reading, rendered as furigana — see wordMarkup).
async function loadItemList(mode, scope, context) {
  const { withProgressText } = ProgressManager;
  if (mode === 'fillblank') {
    const entries = withProgressText(await fetchJSON(`data/sentences/${context}.json`));
    return entries.map((e) => ({ progressText: e.progressText, sentence: e.sentence, target: e.target, readings: [e.target], meaning: e.translation, targetMeaning: e.meaning, hintReading: e.reading, fullReading: e.fullReading }));
  }
  if (scope === 'word') {
    // Word-only scope has no sentence of its own, but the context's sentences
    // serve as the optional post-answer example (see renderExamples). They are
    // an extra: failing to load them must not take down the word quiz itself.
    const [entries, sentences] = await Promise.all([
      fetchJSON(`data/words/${context}.json`),
      fetchJSON(`data/sentences/${context}.json`).catch(() => []),
    ]);
    const findExamples = (e) => () => ExampleFinder.find(e, sentences);
    if (mode === 'reading') {
      // Kana-only words (メニュー, ノート, ...) read identically to their
      // surface form, so quizzing their reading is trivial — the correct answer
      // is just the word already on screen. Dropped from Reading; they're still
      // drilled in Meaning (non-trivial gloss) and Fill-in-blank (word hidden).
      return entries
        .filter((e) => hasKanji(e.word))
        .map((e) => ({ word: e.word, readings: [e.reading], meaning: e.meaning, frequencyRank: e.frequencyRank, findExamples: findExamples(e) }));
    }
    return entries.map((e) => ({ word: e.word, readings: [e.meaning], meaning: e.reading, frequencyRank: e.frequencyRank, findExamples: findExamples(e) }));
  }
  const entries = await fetchJSON(`data/sentences/${context}.json`);
  // Reading-scope-sentence's hint is the sentence's full translation (not
  // just the target word's meaning) — the question already highlights the
  // target, so the hint's job is to help the reader understand the whole
  // sentence. fullReading (the whole sentence's kana reading) rides along for
  // the spoken reading only (see readingToSpeak) — furigana is now shown over
  // the target word alone, never the whole sentence.
  if (mode === 'reading') {
    // Same reasoning as word scope: a kana-only target reads identically to
    // itself, so its reading isn't worth quizzing (see the filter above).
    return withProgressText(entries.filter((e) => hasKanji(e.target)))
      .map((e) => ({ progressText: e.progressText, sentence: e.sentence, target: e.target, readings: [e.reading], meaning: e.translation, fullReading: e.fullReading }));
  }
  return withProgressText(entries).map((e) => ({ progressText: e.progressText, sentence: e.sentence, target: e.target, readings: [e.meaning], meaning: e.reading, fullReading: e.fullReading }));
}

// Due reviews come first (most overdue first). Remaining slots go to words not
// studied yet, then to anything else. QuestionSelector ranks within each group.
function pickQuestions(itemList, pMode, context, count) {
  const candidates = itemList.map((entry) => ({ id: ProgressManager.getQuestionId(pMode, context, progressTextOf(entry)), entry }));
  const now = Date.now();
  const due = candidates
    .map((c) => ({ c, stats: ProgressManager.getQuestionStats(c.id) }))
    .filter(({ stats }) => ProgressManager.isDue(stats, now))
    .sort((a, b) => (a.stats.dueAt || 0) - (b.stats.dueAt || 0))
    .slice(0, count)
    .map(({ c }) => c);

  const isFresh = (c) => !ProgressManager.isSeen(c.id)
    && !(pMode.endsWith('-word') && ProgressManager.isWordStudied(progressTextOf(c.entry)));
  const rest = candidates.filter((c) => !due.includes(c));

  const picked = [...due];
  [rest.filter(isFresh), rest.filter((c) => !isFresh(c))].forEach((pool) => {
    while (picked.length < count && pool.length > 0) {
      const choice = QuestionSelector.select(pool);
      if (!choice) break;
      picked.push(choice);
      pool.splice(pool.findIndex((c) => c.id === choice.id), 1);
    }
  });
  return picked.map((c) => c.entry);
}

// --- Daily goal ---

const DAILY_NEW_WORDS = 10;

function renderDailyGoal() {
  const done = ProgressManager.getNewWordsToday();
  const met = done >= DAILY_NEW_WORDS;
  // Study now asks these before any new word.
  const due = ProgressManager.getDueCount('reading-word');
  let text = met
    ? `今日の目標達成！ 新しい単語 ${done}語`
    : `今日はあと${DAILY_NEW_WORDS - done}語！ 新しい単語 ${done} / ${DAILY_NEW_WORDS}`;
  // Shorter, to stay on one line on a phone.
  if (due > 0) text = `${met ? '今日の目標達成！' : `新しい単語はあと${DAILY_NEW_WORDS - done}語！`} 復習 ${due} due`;
  el.dailyGoalText.textContent = text;
  el.summaryGoal.textContent = text;
  el.btnStudyNow.textContent = met ? 'もっと勉強する Study more' : '勉強する Study now';
  // Retry asks the same questions again, so new words need this button.
  el.btnSummaryStudy.classList.toggle('hidden', met);
}

// Starts a Reading/word round in the context StudyNowSelector picks: reviews
// that are due first, otherwise wherever the round has the fewest repeats.
let studyNowPending = false;

async function studyNow() {
  if (studyNowPending) return;
  studyNowPending = true;
  const from = state.screen;
  try {
    const contexts = CONTEXTS.filter((c) => contextAllowsMode(c, 'reading'));
    const lists = await Promise.all(contexts.map((c) => fetchJSON(`data/words/${c.id}.json`)));
    // The learner moved elsewhere while the lists were loading.
    if (state.screen !== from) return;
    const pools = contexts.map((c, i) => ({ id: c.id, words: lists[i].map((w) => w.word).filter(hasKanji) }));
    selectMode('reading');
    selectScope('word');
    state.context = StudyNowSelector.select(pools, SettingsManager.get('roundSize')) || CONTEXTS[0].id;
    await startSession();
  } catch (err) {
    console.error(err);
    el.loadError.textContent = '読み込みに失敗しました。ページを再読み込みしてください。';
    el.loadError.classList.remove('hidden');
  } finally {
    studyNowPending = false;
  }
}

// Distractor selection is delegated to the Adaptive Learning Engine's
// DistractorGenerator (js/learning/distractors/), ported from kanji-drill.
function buildQuestion(target, itemList, pMode, context) {
  const correctAnswer = target.readings[0];
  const question = {
    id: ProgressManager.getQuestionId(pMode, context, progressTextOf(target)),
    text: itemText(target),
    reading: correctAnswer,
    meaning: target.meaning,
    frequency: target.frequencyRank,
    targetMeaning: target.targetMeaning, // fillblank only, like hintReading
    hintReading: target.hintReading,
  };
  const distractors = DistractorGenerator.generate(question, itemList);
  const options = shuffle([correctAnswer, ...distractors]);
  return {
    text: question.text,
    progressText: progressTextOf(target),
    sentence: target.sentence,
    target: target.target,
    meaning: target.meaning,
    hintReading: target.hintReading, // fillblank only; undefined otherwise
    fullReading: target.fullReading, // sentence scope and fillblank; undefined otherwise
    examples: target.findExamples?.(), // word scope only
    correctAnswer,
    options,
  };
}

async function startSession() {
  const { mode, scope, context, screen } = state;
  // On a slow connection the learner can pick something else while this loads:
  // then this round is dropped, or it would run, and be saved, as the other one.
  const isCurrent = () => state.mode === mode && state.scope === scope && state.context === context && state.screen === screen;
  el.loadError.classList.add('hidden');
  try {
    const itemList = await loadItemList(mode, scope, context);
    if (!isCurrent()) return;
    state.itemList = itemList;
    startRound();
  } catch (err) {
    console.error(err);
    if (!isCurrent()) return;
    el.loadError.textContent = location.protocol === 'file:'
      ? '読み込みに失敗しました。サーバー経由で開いてください（上の注意を参照）。'
      : '読み込みに失敗しました。ページを再読み込みしてください。';
    el.loadError.classList.remove('hidden');
  }
}

// The delayed state.index++/renderQuestion() scheduled by handleAnswer
// below. Tracked so it can be cancelled if the learner quits or starts a new
// round before it fires — otherwise a stale timer from an abandoned
// question fires later against whatever round happens to be active by then
// (state.questions/state.index are shared, mutable module state), silently
// skipping a question or corrupting the display of an unrelated round.
let advanceTimer = null;

// Bumped every time a question renders. An audio-gated auto-advance captures
// the value at answer time and only fires if it still matches — so a spoken
// reading that finishes (or is cancelled) after the learner has already moved
// on, quit, or started a new round can't trigger a stray skip.
let renderGen = 0;

function clearAdvanceTimer() {
  if (advanceTimer !== null) {
    clearTimeout(advanceTimer);
    advanceTimer = null;
  }
}

// True between an answer being graded and the next question appearing, when
// it was wrong or autoNext is off — the learner advances manually by tapping
// つづける or a key (Enter/Space/→). See armContinue(). While true, tapping
// the word/sentence itself replays the revealed reading instead of advancing
// (see the quizWord click listener below) — advancing is つづける's job alone.
let awaitingContinue = false;

// Advances past the current question — the single exit point for both the
// autoNext timer and a manual continue, so timer/continue state is always
// cleared exactly once.
function advanceQuestion() {
  if (state.screen !== 'quiz') return; // guards a late audio callback after quitting
  clearAdvanceTimer();
  cancelContinue();
  el.quizContinue.classList.add('hidden');
  state.index++;
  if (state.index < state.picks.length) renderQuestion();
  else showSummary();
}

function armContinue() {
  awaitingContinue = true;
  el.quizContinue.classList.remove('hidden');
  // Marks the word/sentence as tap-to-replay for the duration of the manual
  // continue wait (see the quizWord click listener and its CSS rule).
  el.quizWord.classList.add('replayable');
}

function cancelContinue() {
  awaitingContinue = false;
  // Hide the hint here (not only in advanceQuestion) so quitting mid-reveal
  // and starting a new round doesn't leave "つづける →" showing on question 1.
  el.quizContinue.classList.add('hidden');
  el.quizWord.classList.remove('replayable');
}

// Resolves the tri-state playAudio preference (see settings.js): explicit
// choice wins; `null` falls back to off in an installed/standalone PWA, on in a
// browser tab.
function audioEnabled() {
  const pref = SettingsManager.get('playAudio');
  return pref === null ? !isStandaloneDisplay() : pref;
}

// The Japanese reading to speak for a question. Sentence-based questions
// (sentence scope or fill-in-blank) speak the WHOLE sentence's reading so the
// learner hears the target word in natural context — this is why furigana over
// every kanji is no longer necessary. Word-only questions have no sentence, so
// they fall back to the word's own reading, which lives in a different field
// per mode: Reading quizzes the reading itself (the answer); Meaning quizzes the
// English gloss, so the reading is the swapped hint in q.meaning; Fill-in-blank
// carries it as hintReading. Never speaks the English meaning.
function readingToSpeak(q) {
  if (q.fullReading && (state.scope === 'sentence' || state.mode === 'fillblank')) {
    return q.fullReading;
  }
  if (state.mode === 'reading') return q.correctAnswer;
  if (state.mode === 'meaning') return q.meaning;
  return q.hintReading || q.correctAnswer; // fillblank without fullReading
}

// Drops the okurigana dot, a display marker that isn't pronounced, but keeps a
// decimal point (5.5ごう must not be read as 55ごう).
function speechText(reading) {
  return (reading || '').replace(/(?<!\d)\.|\.(?!\d)/g, '');
}

// Speaks a reading when audio is enabled and supported; a silent no-op
// otherwise. `onEnd`,
// if given, is called once when speech finishes — and also when audio is off
// so an audio-gated caller never waits forever.
function speakReading(reading, onEnd) {
  const text = speechText(reading);
  if (text && audioEnabled() && AudioPlayer.isSupported()) {
    AudioPlayer.speak(text, onEnd);
  } else if (onEnd) {
    onEnd();
  }
}

// Speaks a reading the learner tapped — a deliberate, explicit request, so
// unlike speakReading() it ignores the playAudio setting (which only gates the
// automatic speech-on-reveal) and only needs Web Speech support.
function playReading(reading) {
  const text = speechText(reading);
  if (text && AudioPlayer.isSupported()) AudioPlayer.speak(text);
}

// Tapping the revealed word/sentence while awaiting a manual continue.
function replayReading() {
  const q = state.questions[state.index];
  if (q) playReading(readingToSpeak(q));
}

// How long a right answer stays on screen before auto-advancing, scaled to how
// much there is to read: a short word needs less time than a long compound word
// or a full sentence. `text` is the reading being shown/spoken, and the result is
// clamped so nothing is instant or interminable. With audio on this is only the
// floor — the actual advance also waits for the utterance to finish (see
// handleAnswer).
function advanceDelayMs(text) {
  const ms = 650 + (text || '').length * 120;
  return Math.min(6000, Math.max(700, ms));
}

// Auto-advance's floor while the example-sentence panel is on screen (see
// handleAnswer) — long enough to actually read it regardless of how short the
// word/answer itself is.
const EXAMPLES_READ_MS = 5000;

// Whether q's example sentence(s) will actually be shown on the answer
// reveal — Word-only scope, Reading or Meaning mode (sentence scope already
// shows its own sentence as the question), q carries example data, and the
// setting is on. `force` shows them even when it's off (after a wrong answer).
// Shared by renderExamples and handleAnswer's auto-advance delay.
function hasVisibleExamples(q, force = false) {
  return state.scope === 'word' && (state.mode === 'reading' || state.mode === 'meaning')
    && Array.isArray(q.examples) && q.examples.length > 0 && (force || SettingsManager.get('showExamples'));
}

// Renders the answer-reveal example-sentence panel: existing sentences from
// data/sentences/ whose target matches this word (see ExampleFinder). A
// no-op — hiding the panel — when there's nothing to show, so words with no
// matching sentence simply show nothing.
function renderExamples(q, force = false) {
  if (!hasVisibleExamples(q, force)) {
    el.quizExamples.innerHTML = '';
    el.quizExamples.classList.add('hidden');
    return;
  }
  // Cap how many sentences are shown: the auto-advance floor (EXAMPLES_READ_MS)
  // assumes a quick read, and a single word can match many sentences (日本語
  // matches 26). Anything beyond the cap collapses into a "+N more" line.
  const MAX_EXAMPLES = 2;
  const shown = q.examples.slice(0, MAX_EXAMPLES);
  const rest = q.examples.length - shown.length;
  // Sentence/translation are escaped before hitting innerHTML (see escapeHtml)
  // — the highlight span is built afterward, so escaping can't corrupt it.
  const rows = shown.map((ex) =>
    `<li><button type="button" class="ex-sentence" aria-label="例文を読み上げる Play example sentence">${highlightTarget(escapeHtml(ex.sentence), escapeHtml(q.text))}</button>` +
    `<span class="ex-gloss">${escapeHtml(ex.translation || '')}</span></li>`
  ).join('');
  const more = rest > 0 ? `<li class="ex-more">ほか ${rest} 文<span>+${rest} more</span></li>` : '';
  const label = q.examples.length > 1 ? 'れい文<span>Example sentences</span>' : 'れい文<span>Example sentence</span>';
  el.quizExamples.innerHTML = `<div class="quiz-examples-label">${label}</div><ul>${rows}${more}</ul>`;
  el.quizExamples.classList.remove('hidden');
  // Tap-to-hear: an explicit tap on a sentence speaks it aloud, so like
  // replayReading it ignores the playAudio setting (which only gates the
  // automatic speech-on-reveal) and needs Web Speech support alone. The
  // speaker affordance is likewise shown only when audio is actually usable.
  el.quizExamples.classList.toggle('has-audio', AudioPlayer.isSupported());
  // Bound per-render via closure — the panel is rebuilt every reveal, so the
  // old node and its listeners are discarded with innerHTML replacement.
  el.quizExamples.querySelectorAll('.ex-sentence').forEach((span, i) => {
    const example = shown[i];
    if (!example) return;
    span.addEventListener('click', () => {
      const text = speechText(example.fullReading || example.sentence);
      if (text) AudioPlayer.speak(text);
    });
  });
}

function startRound() {
  const configuredSize = SettingsManager.get('roundSize');
  const roundSize = configuredSize === 'all' ? state.itemList.length : configuredSize;
  const count = Math.min(roundSize, state.itemList.length);
  playRound(pickQuestions(state.itemList, progressModeKey(), state.context, count));
}

// もう一回: the same questions as the round just finished, in a new order.
function repeatRound() {
  // A Study now that is still loading, or that failed, has already changed these.
  const { mode, scope, context } = state.round;
  selectMode(mode);
  selectScope(scope);
  state.context = context;
  el.loadError.classList.add('hidden');
  playRound(shuffle(state.picks.filter((pick, i) => !state.questions[i].isRetry)), true);
}

function playRound(picks, isRepeat = false) {
  clearAdvanceTimer();
  state.round = { mode: state.mode, scope: state.scope, context: state.context };
  state.isRepeat = isRepeat;
  // Only picked so far: choosing the wrong options for a whole context at once
  // would freeze the page, so renderQuestion builds each question when it's due.
  state.picks = picks;
  state.questions = new Array(picks.length);
  state.index = 0;
  state.score = 0;
  state.missed = [];
  state.correctItems = [];
  showScreen('quiz');
  renderQuestion();
}

// Governs the optional secondary help: Reading's English meaning, Fill-in-
// blank's full-sentence translation, and Meaning's reading furigana (above
// the word via .hide-hint — see wordMarkup and the CSS rule for it). The
// Fill-in-blank translation provides context without revealing its target.
function applyHintVisibility() {
  const showHint = SettingsManager.get('showHint');
  const textHintVisible = showHint && (state.mode === 'reading' || state.mode === 'fillblank');
  el.quizHint.classList.toggle('hidden', !textHintVisible);

  const q = state.questions[state.index];
  if (!q) return;
  const rubyActive = state.mode === 'meaning' && furiganaEnabled() && hasKanji(q.target ?? q.text);
  el.quizWord.classList.toggle('hide-hint', rubyActive && !showHint);
}

function renderQuestion() {
  renderGen++; // invalidates any pending audio-gated advance from a prior question
  // Kept once built: a re-render must show the same options.
  const q = state.questions[state.index]
    ??= buildQuestion(state.picks[state.index], state.itemList, progressModeKey(), state.context);
  // Cut off any reading still being spoken from the previous reveal.
  AudioPlayer.stop();
  const counter = `${state.index + 1} / ${state.picks.length}`;
  el.quizProgress.textContent = counter;

  // Pitch is only ever shown post-answer (see handleAnswer) — reset it here
  // so it doesn't carry over from the previous question.
  el.quizPitch.classList.add('hidden');
  el.quizPitch.innerHTML = '';

  const isSentenceDisplay = state.scope === 'sentence' || state.mode === 'fillblank';
  el.quizWord.classList.toggle('is-sentence', isSentenceDisplay);

  if (state.mode === 'fillblank') {
    el.quizWord.innerHTML = blankSentence(q.sentence, q.target);
  } else if (state.scope === 'sentence') {
    el.quizWord.innerHTML = highlightTarget(q.sentence, q.target, wordMarkup(q));
  } else {
    el.quizWord.innerHTML = wordMarkup(q);
  }

  el.quizHint.textContent = q.meaning || '';
  applyHintVisibility();

  // Reset the answer-reveal example-sentence panel so it doesn't carry over
  // from the previous question — renderExamples() shows it again on answer.
  el.quizExamples.innerHTML = '';
  el.quizExamples.classList.add('hidden');

  // A leech (an item this learner keeps missing) gets extra scaffolding: a
  // "weak spot" marker, plus its hint revealed even when the setting is off —
  // except in fill-in-blank, where the hint would give the answer away before
  // it's answered.
  const leech = ProgressManager.isLeech(ProgressManager.getQuestionId(progressModeKey(), state.context, q.progressText));
  el.quizLeechBadge.classList.toggle('hidden', !leech);
  if (leech && state.mode !== 'fillblank') {
    if (state.mode === 'reading') el.quizHint.classList.remove('hidden');
    el.quizWord.classList.remove('hide-hint'); // reveal meaning-mode furigana
  }

  const [instructionMain, instructionSub] = INSTRUCTIONS[progressModeKey()];
  el.quizInstruction.innerHTML = `${instructionMain}<span>${instructionSub}</span>`;

  el.quizOptions.innerHTML = '';
  q.options.forEach((answer, i) => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    if (state.mode === 'meaning') btn.lang = 'en'; // lets long words be hyphenated
    btn.innerHTML = `<span class="key-badge key-badge-corner">${i + 1}</span>${answer}`;
    btn.dataset.answer = answer;
    btn.addEventListener('click', () => handleAnswer(answer, btn));
    el.quizOptions.appendChild(btn);
  });

  // Stamped last, once the options are actually on screen, so the measured
  // latency is time-to-answer rather than time-to-answer plus render.
  state.questionShownAt = performance.now();
}

function handleAnswer(selected, btnEl) {
  const q = state.questions[state.index];
  const isCorrect = selected === q.correctAnswer;

  const latencyMs = state.questionShownAt === null ? null : performance.now() - state.questionShownAt;
  state.questionShownAt = null;

  [...el.quizOptions.children].forEach((btn) => {
    btn.disabled = true;
    if (btn.dataset.answer === q.correctAnswer) btn.classList.add('correct');
    else if (btn === btnEl) btn.classList.add('incorrect');
  });

  // Reveal the reading as furigana over the TARGET word only — never the whole
  // sentence: the spoken reading (see readingToSpeak) now carries the full
  // sentence, and a single <rt> stretched over the whole base was only ever a
  // rough approximation. Gated by the furigana master switch; off shows plain
  // text. The target's reading lives in a different field per mode: Reading
  // quizzes it as the answer (q.correctAnswer), Meaning carries it as the
  // swapped hint (q.meaning), Fill-in-blank as q.hintReading.
  const showFurigana = furiganaEnabled() && hasKanji(q.target);

  // Once answered, the reading is no longer a giveaway — drop hide-hint so the
  // revealed furigana shows even when the pre-answer hint was toggled off.
  el.quizWord.classList.remove('hide-hint');

  if (state.mode === 'fillblank') {
    const revealHTML = showFurigana && q.hintReading ? rubyHTML(q.target, q.hintReading) : q.target;
    el.quizWord.innerHTML = blankSentence(q.sentence, q.target, revealHTML);
  } else if (state.scope === 'sentence') {
    const targetReading = state.mode === 'reading' ? q.correctAnswer : q.meaning;
    const revealInner = showFurigana ? rubyHTML(q.target, targetReading) : q.target;
    el.quizWord.innerHTML = highlightTarget(q.sentence, q.target, revealInner);
  }

  if (state.scope === 'word' && state.mode !== 'fillblank') {
    const targetReading = state.mode === 'reading' ? q.correctAnswer : q.meaning;
    renderPitchAccent(q.text, targetReading);
  }

  // Word-only Reading/Meaning questions reveal an example sentence that uses
  // this word, reinforcing it in context (see hasVisibleExamples/renderExamples).
  renderExamples(q, !isCorrect);

  // Misses are relearned as in kanji-drill. A repeat within the round is practice
  // only: a right answer seconds after seeing it says little, and must not clear
  // the lapse.
  if (!q.isRetry) {
    // Right again in もう一回, minutes after being right: recording that would
    // only stretch the interval. A miss, or a word that was missed, still counts.
    const id = ProgressManager.getQuestionId(progressModeKey(), state.context, q.progressText);
    const alreadyCounted = state.isRepeat && isCorrect && ProgressManager.getQuestionStats(id).dueAt > Date.now();
    if (!alreadyCounted) ProgressManager.recordAnswer(progressModeKey(), state.context, q.progressText, isCorrect, selected, latencyMs);
    if (isCorrect) { state.score++; state.correctItems.push(q); }
    else state.missed.push(q);
  }
  // Ask a miss again three questions later (or at the end), until it is right.
  if (!isCorrect) {
    const at = state.index + 4;
    state.picks.splice(at, 0, state.picks[state.index]);
    state.questions.splice(at, 0, { ...q, options: shuffle(q.options), isRetry: true });
  }

  ProgressView.renderAll();

  // The reading to speak now that the answer is revealed: the whole sentence in
  // sentence modes, the word otherwise (never the English meaning — see
  // readingToSpeak).
  const spokenText = readingToSpeak(q);

  clearAdvanceTimer();
  // A miss always waits for the learner, even with autoNext on.
  if (SettingsManager.get('autoNext') && isCorrect) {
    // Length-adaptive pause so longer words/sentences get more reading time,
    // floored to EXAMPLES_READ_MS when the example-sentence panel is also on
    // screen, since that needs its own reading time the length formula doesn't
    // know about.
    const delay = Math.max(advanceDelayMs(spokenText), hasVisibleExamples(q) ? EXAMPLES_READ_MS : 0);
    const willSpeak = audioEnabled() && AudioPlayer.isSupported() && !!spokenText;
    if (willSpeak) {
      // With audio on, don't cut the spoken sentence off: advance only once
      // BOTH the minimum reading pause has elapsed AND the utterance has
      // finished. renderGen + the screen check keep a late speech callback
      // (from quitting or retrying mid-reading) from triggering a stray skip.
      const gen = renderGen;
      let waited = false;
      let spoken = false;
      const maybeAdvance = () => {
        if (waited && spoken && gen === renderGen && state.screen === 'quiz') advanceQuestion();
      };
      advanceTimer = setTimeout(() => { advanceTimer = null; waited = true; maybeAdvance(); }, delay);
      speakReading(spokenText, () => { spoken = true; maybeAdvance(); });
    } else {
      advanceTimer = setTimeout(advanceQuestion, delay);
    }
  } else {
    // Manual advance: speak the reading in full, then wait for a tap/click or
    // → / Enter / Space.
    speakReading(spokenText);
    armContinue();
  }
}

function itemDisplay(q) {
  return (state.mode === 'fillblank' || state.scope === 'sentence') ? highlightTarget(q.sentence, q.target) : q.text;
}

// A results row doubles as a play button. Like replayReading, a tap is an
// explicit request, so it ignores the playAudio setting and needs Web Speech
// support alone; without it the row stays plain text. It is a div with a button
// role, not a <button>, so its text can still be selected and copied.
function summaryRow(q) {
  const row = document.createElement('div');
  row.className = 'missed-item';
  if (AudioPlayer.isSupported()) {
    row.setAttribute('role', 'button');
    row.tabIndex = 0;
    row.title = '読み上げる Play';
    const play = () => AudioPlayer.speak(speechText(readingToSpeak(q)));
    row.addEventListener('click', () => {
      // A drag to copy ends in a click: don't speak over it.
      const selection = window.getSelection();
      if (!selection.isCollapsed && selection.containsNode(row, true)) return;
      play();
    });
    row.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      play();
    });
  }
  // Fill-in-the-blank already shows the target word (in accent green) inside
  // the sentence column, so the separate answer column would just repeat it.
  const answerCol = state.mode === 'fillblank' ? '' : `<span>${q.correctAnswer}</span>`;
  // The middle column holds an English gloss in Reading mode but the YOMIGANA
  // in Meaning mode (the swapped hint) and a full English translation in
  // sentence scopes. Italic is fine for Latin text, but browsers fake-slant
  // kana/kanji glyphs, which reads badly — so Japanese content gets the
  // is-japanese modifier and stays upright.
  const jpMeaning = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/.test(q.meaning || '');
  const meaningClass = jpMeaning ? 'missed-item-meaning is-japanese' : 'missed-item-meaning';
  row.innerHTML = `<span>${itemDisplay(q)}</span><span class="${meaningClass}">${q.meaning || ''}</span>${answerCol}`;
  return row;
}

function showSummary() {
  showScreen('summary');
  renderDailyGoal();
  const asked = state.questions.filter((q) => !q.isRetry).length;
  const label = document.createElement('span');
  label.textContent = 'Correct';
  el.summaryScore.replaceChildren(`${state.score} / ${asked} 正解`, label);

  el.summaryMissed.innerHTML = '';
  if (state.missed.length > 0) {
    const heading = document.createElement('h3');
    heading.textContent = 'まちがえたもの';
    el.summaryMissed.appendChild(heading);
    state.missed.forEach((q) => el.summaryMissed.appendChild(summaryRow(q)));
  }

  el.summaryCorrect.innerHTML = '';
  if (state.correctItems.length > 0) {
    const details = document.createElement('details');
    details.className = 'summary-correct-details';
    const summary = document.createElement('summary');
    summary.textContent = `せいかいしたもの（${state.correctItems.length}）`;
    details.appendChild(summary);
    state.correctItems.forEach((q) => details.appendChild(summaryRow(q)));
    el.summaryCorrect.appendChild(details);
  }
}

// --- Settings dialog ---

function isSettingsOpen() {
  return !el.settingsOverlay.classList.contains('hidden');
}

function openSettings() {
  el.settingsOverlay.classList.remove('hidden');
  renderInstallRow();
  el.btnSettingsClose.focus();
}

function closeSettings() {
  el.settingsOverlay.classList.add('hidden');
  el.btnSettings.focus();
}

// --- PWA install ---
// Chrome/Edge/Android fire `beforeinstallprompt`, which is stashed until the
// user taps the Settings button. Browsers with no such event (iOS Safari,
// desktop Safari/Firefox) get manual "Add to Home Screen" instructions
// instead, since there's no install API to call there.
let deferredInstallPrompt = null;

function isStandaloneDisplay() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function renderInstallRow() {
  if (isStandaloneDisplay()) {
    el.installButton.classList.add('hidden');
    el.installHint.textContent = 'インストール済み — Already installed';
    el.installHint.classList.remove('hidden');
    return;
  }
  if (deferredInstallPrompt) {
    el.installButton.classList.remove('hidden');
    el.installHint.classList.add('hidden');
    return;
  }
  el.installButton.classList.add('hidden');
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  el.installHint.textContent = isIOS
    ? '共有ボタン → ホーム画面に追加 — Share button → Add to Home Screen'
    : 'ブラウザメニューの「インストール」から追加できます — Use your browser menu → Install app';
  el.installHint.classList.remove('hidden');
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  renderInstallRow();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  renderInstallRow();
});

// --- "check for updates" (same behaviour as kanji-drill and dekiru-nihongo) ---
// The service worker serves the cache first, so a new release normally shows up only on the visit after the one
// that fetched it. This forces the check: re-fetch sw.js (its CACHE_VERSION changes every release), wait for the
// new worker to take over, then reload so the page runs the new files. Only caches change: progress and settings
// live in localStorage and are kept.
function initUpdateButton() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) {
    el.updateRow.classList.add('hidden');
    return;
  }
  const say = (text) => { el.updateHint.textContent = text; el.updateHint.classList.remove('hidden'); };
  const idle = () => { el.updateButton.disabled = false; };
  let reloading = false;
  const finish = () => {
    if (reloading) return;
    reloading = true;
    say('更新しました。Updated, reloading…');
    setTimeout(() => location.reload(), 400);
  };
  const fail = () => { say('更新できませんでした。もう一度お試しください。Update failed, try again.'); idle(); };

  // sw.js skips waiting and claims clients, so an update found on page load can take over while this page still
  // runs the old files: then reloading is the update. (The first install also fires this, but the page is current.)
  let staleBehindWorker = false;
  const pageWorker = navigator.serviceWorker.controller;   // the worker whose files this page runs
  let hadController = !!pageWorker;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) staleBehindWorker = true;
    hadController = true;
  });

  el.updateButton.addEventListener('click', async () => {
    el.updateButton.disabled = true;
    say('確認中… Checking…');
    // One limit for the whole check, download included. After it the user may be doing something else, so a late
    // worker must not reload the page; the next click does (staleBehindWorker).
    let expired = false;
    const giveUp = setTimeout(() => { expired = true; fail(); }, 30000);
    try {
      if (staleBehindWorker) { clearTimeout(giveUp); finish(); return; }
      // No registration: the one at page load failed or is not done yet. Try again; if it fails, say so (catch).
      const reg = await navigator.serviceWorker.getRegistration() || await navigator.serviceWorker.register('sw.js');
      if (expired) return;
      await reg.update();
      if (expired) return;
      const worker = reg.installing || reg.waiting;
      if (!worker) {   // nothing new, unless it activated already (its controllerchange event may still be on the way)
        clearTimeout(giveUp);
        if (staleBehindWorker || (pageWorker && reg.active !== pageWorker)) finish();
        else { say('最新バージョンです。Already up to date.'); idle(); }
        return;
      }
      say('更新中… Updating…');
      const check = () => {
        if (expired) return;
        if (worker.state === 'activated') { clearTimeout(giveUp); finish(); }
        else if (worker.state === 'redundant') { clearTimeout(giveUp); fail(); }
      };
      worker.addEventListener('statechange', check);
      check();
    } catch {
      if (expired) return;
      clearTimeout(giveUp);
      say('更新を確認できませんでした。Could not check (offline?).');
      idle();
    }
  });
}

// Saves all progress and settings to a file, and reads them back (js/backup.js).
function initBackup() {
  const stores = [ProgressManager.backup, SettingsManager.backup];
  const say = (text) => {
    el.backupHint.textContent = text;
    el.backupHint.classList.remove('hidden');
    el.backupHint.scrollIntoView({ block: 'nearest' }); // it's the last line of a long panel
  };

  el.btnBackupSave.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([Backup.create(stores)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = Backup.fileName();
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });

  el.btnBackupRestore.addEventListener('click', () => {
    el.backupHint.classList.add('hidden'); // what it says is about the last file
    el.backupFile.value = ''; // so choosing the same file again counts as a change
    el.backupFile.click();
  });

  el.backupFile.addEventListener('change', async () => {
    const [file] = el.backupFile.files;
    if (!file) return;
    let data;
    try {
      data = Backup.parse(await file.text(), stores);
    } catch (err) {
      say(err.message);
      return;
    }
    const { key, read, count } = ProgressManager.backup;
    const [held, current] = [count(data[key]), count(read())];
    if (!confirm(`このファイルの記録は${held}問です。いまの記録${current}問と設定を置きかえますか？\n`
      + `This file holds ${held} items. Replace the ${current} items and the settings on this device?`)) return;
    // Reloading runs the migrations in progress.js on the restored record.
    if (Backup.restore(data, stores)) location.reload();
    else say('空き容量が足りません。記録は元のままです — Not enough storage. Nothing was changed');
  });
}

function initSettingsPanel() {
  el.settingShowHint.checked = SettingsManager.get('showHint');

  const roundSize = String(SettingsManager.get('roundSize'));
  el.settingRoundSizeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.value === roundSize);
  });

  el.settingShowHint.addEventListener('change', () => {
    SettingsManager.set('showHint', el.settingShowHint.checked);
    applyHintVisibility();
  });

  el.settingFurigana.checked = furiganaEnabled();
  el.settingFurigana.addEventListener('change', () => {
    SettingsManager.set('furigana', el.settingFurigana.checked);
    // Re-render an in-progress, not-yet-answered question so the change to the
    // meaning-mode hint furigana shows immediately; a revealed answer keeps its
    // reveal (the setting applies to the next question). Otherwise no-op.
    if (state.screen === 'quiz' && state.questionShownAt !== null) renderQuestion();
  });

  el.settingAutoNext.checked = SettingsManager.get('autoNext');
  el.settingAutoNext.addEventListener('change', () => {
    SettingsManager.set('autoNext', el.settingAutoNext.checked);
  });

  el.settingPitchAccent.checked = SettingsManager.get('pitchAccent');
  el.settingPitchAccent.addEventListener('change', () => {
    SettingsManager.set('pitchAccent', el.settingPitchAccent.checked);
    // Pitch is only ever shown post-answer (see renderPitchAccent), so a
    // toggle mid-question has nothing to re-render until the next answer.
  });

  // Init from the resolved default (audioEnabled()), not the raw tri-state
  // preference, so a never-chosen `null` renders on/off per context.
  el.settingPlayAudio.checked = audioEnabled();
  el.settingPlayAudio.addEventListener('change', () => {
    SettingsManager.set('playAudio', el.settingPlayAudio.checked);
  });

  el.settingShowExamples.checked = SettingsManager.get('showExamples');
  el.settingShowExamples.addEventListener('change', () => {
    SettingsManager.set('showExamples', el.settingShowExamples.checked);
    // Only re-render if this question was already answered (options
    // disabled) — toggling the setting on before answering must not reveal
    // the example sentence early and give away the answer.
    const answered = state.screen === 'quiz' && el.quizOptions.children[0] && el.quizOptions.children[0].disabled;
    // A wrong answer keeps its example, whatever the setting.
    if (answered) renderExamples(state.questions[state.index], !!el.quizOptions.querySelector('.incorrect'));
  });

  el.settingRoundSizeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      el.settingRoundSizeButtons.forEach((b) => b.classList.toggle('active', b === btn));
      SettingsManager.set('roundSize', btn.dataset.value === 'all' ? 'all' : Number(btn.dataset.value));
    });
  });

  el.btnSettings.addEventListener('click', openSettings);
  el.btnSettingsClose.addEventListener('click', closeSettings);
  el.settingsOverlay.addEventListener('click', (e) => {
    if (e.target === el.settingsOverlay) closeSettings();
  });

  el.installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    renderInstallRow();
  });

  renderInstallRow();
}

// --- Keyboard navigation ---
// Arrow-key navigation: each screen exposes an ordered list of button
// groups (each with a column count matching its on-screen grid/row/stack
// layout). Left/Right move within a group's row; Up/Down move within a
// group's column and, at a group's top/bottom edge, jump to the
// neighboring group in the same column. Buttons are real <button>
// elements, so once focused, Enter/Space activate them via native
// browser behavior — no extra handling needed here.
function getNavGroups() {
  if (state.screen === 'home') {
    const groups = [
      { items: [el.btnStudyNow], cols: 1 },
      { items: [...el.searchResults.querySelectorAll('.search-result, .search-example:not(.hidden) button')], cols: 1 },
      { items: [...el.modeButtons], cols: el.modeButtons.length },
    ];
    if (state.mode !== 'fillblank') groups.push({ items: [...el.scopeButtons], cols: el.scopeButtons.length });
    groups.push({ items: [...el.contextGrid.children], cols: 2 });
    return groups;
  }
  if (state.screen === 'quiz') {
    return [
      { items: [el.btnQuit], cols: 1 },
      { items: [...el.quizOptions.children], cols: 2 },
    ];
  }
  if (state.screen === 'summary') {
    // Only rows on screen: the correct-answer list is collapsed by default.
    const rows = [...el.screens.summary.querySelectorAll('.missed-item[role="button"], summary')]
      .filter((node) => !node.closest('details:not([open]) > :not(summary)'));
    const actions = [el.btnSummaryStudy, el.btnRetry, el.btnHome].filter((b) => !b.classList.contains('hidden'));
    return [{ items: rows, cols: 1 }, { items: actions, cols: 1 }];
  }
  return [];
}

function findFocusPosition(groups) {
  for (let g = 0; g < groups.length; g++) {
    const i = groups[g].items.indexOf(document.activeElement);
    if (i !== -1) return { g, i };
  }
  return null;
}

function navigate(dRow, dCol) {
  const groups = getNavGroups().filter((grp) => grp.items.length > 0);
  if (groups.length === 0) return;

  const pos = findFocusPosition(groups);
  if (!pos) {
    // On the results screen start at Retry, not the first playable row.
    (state.screen === 'summary' ? el.btnRetry : groups[0].items[0]).focus();
    return;
  }

  const { g, i } = pos;
  const group = groups[g];
  const row = Math.floor(i / group.cols);
  const col = i % group.cols;

  if (dCol !== 0) {
    const newCol = col + dCol;
    if (newCol < 0 || newCol >= group.cols) return;
    const newIndex = row * group.cols + newCol;
    if (newIndex >= group.items.length) return;
    group.items[newIndex].focus();
    return;
  }

  const newRow = row + dRow;
  const withinIndex = newRow * group.cols + col;
  if (newRow >= 0 && withinIndex < group.items.length) {
    group.items[withinIndex].focus();
    return;
  }

  const targetGroupIndex = g + dRow;
  if (targetGroupIndex < 0 || targetGroupIndex >= groups.length) return;
  const targetGroup = groups[targetGroupIndex];
  let targetIndex;
  if (dRow > 0) {
    targetIndex = Math.min(col, targetGroup.cols - 1, targetGroup.items.length - 1);
  } else {
    const lastRow = Math.floor((targetGroup.items.length - 1) / targetGroup.cols);
    const candidate = lastRow * targetGroup.cols + Math.min(col, targetGroup.cols - 1);
    targetIndex = candidate < targetGroup.items.length ? candidate : targetGroup.items.length - 1;
  }
  targetGroup.items[targetIndex].focus();
}

const ARROW_DELTAS = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

// Keyboard shortcuts, mirrored by the on-screen key-badges: r/m/f switch
// mode, w/s switch scope, 1-9 pick a context and start a round, 0 quits a
// quiz, 1-4 pick a quiz option, 1/2 retry or start over on the summary
// screen. Arrow keys move focus between on-screen buttons on every screen.
document.addEventListener('keydown', (e) => {
  if (isSettingsOpen()) {
    if (e.key === 'Escape') closeSettings();
    return;
  }

  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // Typing in the search box is not a shortcut.
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;

  // While a revealed answer waits for a manual continue (see armContinue()),
  // →/Enter/Space move on and 0 still quits; other keys are swallowed (the
  // options are already disabled). Checked before arrow-nav so → advances.
  if (state.screen === 'quiz' && awaitingContinue) {
    if (e.key === '0') { el.btnQuit.click(); return; }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar' || e.key === 'ArrowRight') {
      e.preventDefault();
      advanceQuestion();
    }
    return;
  }

  if (ARROW_DELTAS[e.key]) {
    e.preventDefault();
    navigate(...ARROW_DELTAS[e.key]);
    return;
  }

  if (state.screen === 'home') {
    const key = e.key.toLowerCase();
    if (key === 'r') { document.querySelector('.toggle-btn[data-mode="reading"]').click(); return; }
    if (key === 'm') { document.querySelector('.toggle-btn[data-mode="meaning"]').click(); return; }
    if (key === 'f') { document.querySelector('.toggle-btn[data-mode="fillblank"]').click(); return; }
    if (state.mode !== 'fillblank') {
      if (key === 'w') { document.querySelector('.toggle-btn[data-scope="word"]').click(); return; }
      if (key === 's') { document.querySelector('.toggle-btn[data-scope="sentence"]').click(); return; }
    }
    const contextIndex = Number(e.key) - 1;
    const btn = Number.isInteger(contextIndex) && contextIndex >= 0 && contextIndex < 9
      ? el.contextGrid.children[contextIndex]
      : null;
    if (btn) btn.click();
    return;
  }

  if (state.screen === 'quiz') {
    if (e.key === '0') { el.btnQuit.click(); return; }
    const index = Number(e.key) - 1;
    if (!(index >= 0 && index < OPTIONS_COUNT)) return;
    const btn = el.quizOptions.children[index];
    if (!btn || btn.disabled) return;
    btn.click();
    return;
  }

  if (state.screen === 'summary') {
    if (e.key === '1') el.btnRetry.click();
    else if (e.key === '2') el.btnHome.click();
  }
});

// --- Init ---

// The About panel's version is read from CHANGELOG.md (the single source of
// truth — see its header) rather than duplicated here: parse the newest
// release (`YYYY-MM-DD.N`, or the older `YYYY.MM.DD` / `x.y.z`) heading and
// show it. The static value in index.html is the offline/pre-fetch fallback.
async function loadAppVersion() {
  try {
    const res = await fetch('CHANGELOG.md');
    if (!res.ok) return;
    const text = await res.text();
    const match = text.match(/^##\s*\[(\d{4}-\d{2}-\d{2}\.\d+|\d{4}\.\d{2}\.\d{2}|\d+\.\d+\.\d+)\]/m);
    if (match) el.aboutVersion.textContent = `v${match[1]}`;
  } catch {
    // offline / fetch blocked — keep the static fallback from index.html
  }
}

async function init() {
  initSettingsPanel();
  loadAppVersion();
  initUpdateButton();
  initBackup();
  ProgressView.init();
  ProgressView.renderAll();
  renderDailyGoal();
  el.btnStudyNow.addEventListener('click', studyNow);
  el.btnSummaryStudy.addEventListener('click', studyNow);
  // An installed app can stay open across midnight.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) renderDailyGoal();
  });

  if (location.protocol === 'file:') {
    el.fileWarning.classList.remove('hidden');
  }

  try {
    CONTEXTS = await fetchJSON('data/contexts.json');
    await registerQuestions();
    renderDailyGoal(); // the reviews due are known now
    renderContextGrid();
    renderContextProgressList();
    el.btnStudyNow.disabled = false;
    el.searchResults.classList.toggle('has-audio', AudioPlayer.isSupported());
    SearchUI.init(CONTEXTS, fetchJSON, playReading);
    PitchAccent.load(fetchJSON);
  } catch (err) {
    console.error(err);
    el.loadError.textContent = location.protocol === 'file:'
      ? '状況データの読み込みに失敗しました。サーバー経由で開いてください（上の注意を参照）。'
      : '状況データの読み込みに失敗しました。ページを再読み込みしてください。';
    el.loadError.classList.remove('hidden');
  }
}

init();
