// Persistent learning progress, saved as a single localStorage entry so it
// survives reloads and browser restarts (data lives in the browser, not the
// deployment).
// Shape: { version, lastUpdated, contexts: { [contextKey]: {answered, correct} },
//          questions: { [questionId]: {seen, correct, wrong, lastSeen, lastCorrect,
//                                      confusions, interval, dueAt, latencies} },
//          history: [isCorrect, ...] } (most recent last, capped length)

const ProgressManager = (() => {
  const STORAGE_KEY = 'kotoba-progress';
  const VERSION = 1;
  const HISTORY_LIMIT = 30;
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  // Answer-latency samples kept per question, newest last. A short window
  // rather than a running average, so improving fluency shows up quickly
  // instead of being anchored by how slow you were a month ago.
  const LATENCY_SAMPLE_LIMIT = 5;

  // Latencies above this are discarded rather than clamped: past ~30s the
  // learner almost certainly walked away or switched tabs, and that isn't a
  // measurement of anything. Clamping would silently record a fake 30s
  // "answer"; dropping keeps the median honest.
  const MAX_LATENCY_MS = 30000;

  // kotoba's five drillable sub-modes: Reading/Meaning each split by scope
  // (word vs. word-in-sentence), Fill-in-the-blank is sentence-only by
  // nature (see README "Modes").
  const MODE_PREFIX = {
    'reading-word': 'rw',
    'reading-sentence': 'rs',
    'meaning-word': 'mw',
    'meaning-sentence': 'ms',
    fillblank: 'fb',
  };

  // Namespaces a question's stable ID by mode+context, so the same word
  // tracks independent progress under Reading vs. Meaning vs. Fill-in-blank,
  // and under each context it appears in.
  function contextKey(mode, context) {
    return `${MODE_PREFIX[mode] || mode}:${context}`;
  }

  function questionId(mode, context, text) {
    return `${contextKey(mode, context)}:${text}`;
  }

  // Progress is keyed by an item's text, but one sentence can carry several
  // records that quiz different targets. The first keeps the bare sentence (so
  // stored progress still applies); later ones add their target to stay distinct.
  // Run after any mode filtering: a record the mode never drills must not take
  // the bare key. Keys are namespaced by mode, so they may differ between modes.
  function withProgressText(entries) {
    const seen = new Set();
    return entries.map((e) => {
      const progressText = seen.has(e.sentence) ? `${e.sentence}|${e.target}` : e.sentence;
      seen.add(e.sentence);
      return { ...e, progressText };
    });
  }

  function emptyProgress() {
    return { version: VERSION, lastUpdated: null, contexts: {}, questions: {}, history: [], contextRenameVersion: 0 };
  }

  // Local calendar date, so the daily goal resets at the learner's midnight.
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  }

  // Every word already answered in a word-scope mode, in any context: many
  // words are listed in more than one.
  function studiedWords(progress) {
    const words = new Set();
    Object.entries(progress.questions).forEach(([id, stat]) => {
      if (!(stat.seen > 0) || !/^(rw|mw):/.test(id)) return;
      words.add(id.slice(contextKeyFromQuestionId(id).length + 1));
    });
    return words;
  }

  // Defensive shaping: older stored blobs may predate any of these keys, so
  // every one is defaulted rather than assumed. Keep this pattern when
  // extending the shape — there's no migration step, old data must just load.
  function normalize(parsed) {
    return {
      version: parsed.version || VERSION,
      lastUpdated: parsed.lastUpdated || null,
      contexts: parsed.contexts || {},
      questions: parsed.questions || {},
      history: parsed.history || [],
      daily: parsed.daily || null,
      contextRenameVersion: parsed.contextRenameVersion || 0,
    };
  }

  // Always parses fresh and returns a mutable object safe to modify — used by
  // the write paths (recordAnswer/reset) and exported for the same purpose.
  // Read-only callers should use readSnapshot() instead.
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyProgress();
      return normalize(JSON.parse(raw));
    } catch {
      return emptyProgress();
    }
  }

  let snapshot = null;

  // Read-only view of stored progress, parsed once and kept until something is
  // written: every getter below needs it, and a round asks for the stats of
  // hundreds of candidates. Storage isn't even read to look for a change, since
  // that alone copies the whole record. Instead every write in this file calls
  // forgetSnapshot(), and so does a write from another tab (`storage` event).
  //
  // The returned object is SHARED and must never be mutated. Every getter
  // below hands back a copy (`{...stat}`, `.slice()`, or a derived number).
  function readSnapshot() {
    if (!snapshot) snapshot = load();
    return snapshot;
  }

  function forgetSnapshot() {
    snapshot = null;
  }

  // Not there in the Node tests.
  if (typeof addEventListener === 'function') {
    addEventListener('storage', (e) => { if (e.key === null || e.key === STORAGE_KEY) forgetSnapshot(); });
  }

  function save(progress) {
    try {
      progress.lastUpdated = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // localStorage unavailable (private mode, quota, etc.) — fail silently
    }
    forgetSnapshot();
  }

  // A qId is `${prefix}:${context}:${text}`; context ids never contain ':',
  // so its end is the second colon regardless of what's in text.
  function contextKeyFromQuestionId(qId) {
    const second = qId.indexOf(':', qId.indexOf(':') + 1);
    return qId.slice(0, second);
  }

  // Recomputes the per-context answered/correct totals from the question stats,
  // after a migration has moved questions between contexts.
  function rebuildContextTotals(progress) {
    const rebuilt = {};
    for (const qId of Object.keys(progress.questions)) {
      const cKey = contextKeyFromQuestionId(qId);
      const stat = progress.questions[qId];
      const agg = rebuilt[cKey] || { answered: 0, correct: 0 };
      agg.answered += stat.seen || 0;
      agg.correct += stat.correct || 0;
      rebuilt[cKey] = agg;
    }
    progress.contexts = rebuilt;
  }

  // One-time content migration, distinct from the shape-defaulting `normalize()`
  // does: two vocabulary reorganizations (see CHANGELOG 2026-09-22/2026-09-29)
  // moved words and sentences to new context ids without changing their
  // surface text. Progress is namespaced by mode:context:text (see
  // contextKey/questionId above), so left alone that rename would silently
  // orphan every moved word's spaced-repetition history — it'd read as
  // never-seen under its new context while the old key rots in storage.
  // PROGRESS_CONTEXT_RENAMES (js/progress-context-renames.js) records exactly
  // which (old context, text) pairs moved to which new context; this walks
  // every stored question once and re-keys it, then rebuilds the per-context
  // answered/correct aggregates from the (now current) question stats, since
  // those aggregates can't otherwise be split between an old and new context.
  const CONTEXT_RENAME_VERSION = 1;
  function migrateContextRenames() {
    const progress = load();
    if (progress.contextRenameVersion >= CONTEXT_RENAME_VERSION) return;

    const renames = typeof PROGRESS_CONTEXT_RENAMES !== 'undefined' ? PROGRESS_CONTEXT_RENAMES : {};
    let changed = false;
    for (const oldContext of Object.keys(renames)) {
      const renameMap = renames[oldContext];
      for (const prefix of Object.values(MODE_PREFIX)) {
        const oldPrefix = `${prefix}:${oldContext}:`;
        for (const qId of Object.keys(progress.questions)) {
          if (!qId.startsWith(oldPrefix)) continue;
          const text = qId.slice(oldPrefix.length);
          const newContext = renameMap[text];
          if (!newContext) continue;
          const newQId = `${prefix}:${newContext}:${text}`;
          if (!progress.questions[newQId]) {
            progress.questions[newQId] = progress.questions[qId];
          }
          delete progress.questions[qId];
          changed = true;
        }
      }
    }

    if (changed) rebuildContextTotals(progress);

    progress.contextRenameVersion = CONTEXT_RENAME_VERSION;
    save(progress);
  }

  // Combines the records of two spellings of one word. Counts add up. The longer
  // interval is kept, since it was earned on the same word, unless the latest
  // answer was wrong: that resets the interval, as in ReviewScheduler.
  function mergeStats(a, b) {
    const [older, newer] = (a.lastSeen || 0) <= (b.lastSeen || 0) ? [a, b] : [b, a];
    const lapsed = newer.lastCorrect === false;
    const schedule = lapsed || (newer.interval || 0) >= (older.interval || 0) ? newer : older;
    const confusions = { ...older.confusions };
    Object.entries(newer.confusions || {}).forEach(([answer, times]) => {
      confusions[answer] = (confusions[answer] || 0) + times;
    });
    return {
      ...older,
      ...newer,
      seen: (older.seen || 0) + (newer.seen || 0),
      correct: (older.correct || 0) + (newer.correct || 0),
      wrong: (older.wrong || 0) + (newer.wrong || 0),
      confusions,
      latencies: [...(older.latencies || []), ...(newer.latencies || [])].slice(-LATENCY_SAMPLE_LIMIT),
      interval: schedule.interval,
      dueAt: schedule.dueAt,
    };
  }

  // Moves progress stored under a dropped spelling to the kept one (see
  // PROGRESS_RESPELLINGS). Needs no version guard: the old key is gone after the
  // first run, and running every time also catches answers saved by a tab still
  // open on the previous release.
  function migrateRespellings() {
    const respellings = typeof PROGRESS_RESPELLINGS !== 'undefined' ? PROGRESS_RESPELLINGS : [];
    const progress = load();
    let changed = false;
    for (const [oldContext, oldText, keptContext, keptText, modes = Object.keys(MODE_PREFIX)] of respellings) {
      for (const mode of modes) {
        const oldId = questionId(mode, oldContext, oldText);
        const stat = progress.questions[oldId];
        if (!stat) continue;
        const keptId = questionId(mode, keptContext, keptText);
        const kept = progress.questions[keptId];
        progress.questions[keptId] = kept ? mergeStats(kept, stat) : stat;
        delete progress.questions[oldId];
        changed = true;
      }
    }
    if (!changed) return;
    rebuildContextTotals(progress);
    save(progress);
  }

  // `selectedAnswer` is the wrong answer the learner actually clicked
  // (omitted/ignored when isCorrect is true). Recorded per-question as
  // `confusions: { [answer]: timesPicked }` so DistractorGenerator can
  // prioritize resurfacing the specific wrong answers a learner keeps
  // falling for — see js/learning/distractors/DistractorGenerator.js.
  // `latencyMs` is how long the learner took to answer (null when not
  // measured). It feeds two things: the stored `latencies` window, and
  // ReviewScheduler's decision about how much to grow the interval — a
  // correct-but-slow answer is treated as weaker evidence than a fluent one.
  function recordAnswer(mode, context, text, isCorrect, selectedAnswer, latencyMs) {
    const progress = load();

    const qId = questionId(mode, context, text);
    const qStat = progress.questions[qId] || { seen: 0, correct: 0, wrong: 0, lastSeen: null, lastCorrect: null, confusions: {} };

    // Read before the counters below are mutated: the scheduler needs the
    // interval as it stood *going into* this answer.
    const previousInterval = typeof qStat.interval === 'number' ? qStat.interval : 0;

    // A word counts toward today's goal only the first time it is ever studied.
    if ((mode === 'reading-word' || mode === 'meaning-word') && !studiedWords(progress).has(text)) {
      if (progress.daily?.date !== today()) progress.daily = { date: today(), newWords: 0 };
      progress.daily.newWords += 1;
    }

    qStat.seen += 1;
    if (isCorrect) {
      qStat.correct += 1;
    } else {
      qStat.wrong += 1;
      if (selectedAnswer) {
        qStat.confusions = qStat.confusions || {};
        qStat.confusions[selectedAnswer] = (qStat.confusions[selectedAnswer] || 0) + 1;
      }
    }
    qStat.lastSeen = Date.now();
    qStat.lastCorrect = isCorrect;

    const validLatency = typeof latencyMs === 'number' && latencyMs > 0 && latencyMs <= MAX_LATENCY_MS
      ? Math.round(latencyMs)
      : null;
    if (validLatency !== null) {
      qStat.latencies = Array.isArray(qStat.latencies) ? qStat.latencies : [];
      qStat.latencies.push(validLatency);
      while (qStat.latencies.length > LATENCY_SAMPLE_LIMIT) qStat.latencies.shift();
    }

    // Guarded because the standalone test harnesses load progress.js without
    // the learning modules; without a scheduler the app still works, it just
    // stops spacing reviews (every answered question stays due immediately,
    // which is the pre-scheduling behavior).
    if (typeof ReviewScheduler !== 'undefined') {
      const interval = ReviewScheduler.nextIntervalDays(
        { interval: previousInterval },
        isCorrect,
        validLatency
      );
      qStat.interval = interval;
      qStat.dueAt = qStat.lastSeen + interval * MS_PER_DAY;
    }

    progress.questions[qId] = qStat;

    const cKey = contextKey(mode, context);
    const cStat = progress.contexts[cKey] || { answered: 0, correct: 0 };
    cStat.answered += 1;
    if (isCorrect) cStat.correct += 1;
    progress.contexts[cKey] = cStat;

    progress.history.push(isCorrect);
    if (progress.history.length > HISTORY_LIMIT) progress.history.shift();

    save(progress);
    return qStat;
  }

  function reset(mode, context) {
    const progress = load();
    const cKey = contextKey(mode, context);
    delete progress.contexts[cKey];
    const prefix = `${cKey}:`;
    Object.keys(progress.questions).forEach((id) => {
      if (id.startsWith(prefix)) delete progress.questions[id];
    });
    save(progress);
  }

  function resetAll() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // localStorage unavailable — nothing to clear
    }
    forgetSnapshot();
  }

  // 'new' -> never seen, 'learning' -> shaky, 'familiar' -> decent, 'mastered' -> solid
  function mastery(stat) {
    if (!stat || stat.seen === 0) return 'new';
    const accuracy = stat.correct / stat.seen;
    if (accuracy < 0.5) return 'learning';
    if (stat.seen >= 3 && accuracy >= 0.9) return 'mastered';
    return 'familiar';
  }

  // `interval` is in days and `dueAt` is an epoch-ms timestamp, both written
  // by ReviewScheduler via recordAnswer. Defaults leave a never-seen question
  // un-scheduled (dueAt null), which QuestionSelector reads as "no due date
  // to measure against" rather than "overdue".
  const DEFAULT_QUESTION_STAT = {
    seen: 0, correct: 0, wrong: 0, lastSeen: null, lastCorrect: null,
    interval: 0, dueAt: null, latencies: [],
  };

  // Stable per-question identifier, exposed so callers outside this module
  // (e.g. QuestionSelector) can look up stats without duplicating the
  // contextKey/questionId naming scheme.
  function getQuestionId(mode, context, text) {
    return questionId(mode, context, text);
  }

  // Raw per-question stats, never null — defaults to a zeroed, never-seen
  // record. The returned object is a fresh copy so callers can't mutate
  // stored progress by accident.
  //
  // The nested `latencies`/`confusions` are copied explicitly, not left to the
  // spread: a spread is shallow, and since readSnapshot() hands back a shared
  // memoized object, aliasing them would let a caller silently corrupt the
  // cache (and, for `latencies`, the single array literal on
  // DEFAULT_QUESTION_STAT shared by every never-seen question).
  function getQuestionStats(id) {
    const progress = readSnapshot();
    const stored = progress.questions[id];
    const stat = { ...DEFAULT_QUESTION_STAT, ...stored };
    stat.latencies = Array.isArray(stat.latencies) ? [...stat.latencies] : [];
    stat.confusions = { ...(stat.confusions || {}) };
    return stat;
  }

  function isSeen(id) {
    return getQuestionStats(id).seen > 0;
  }

  function getSeenCount(id) {
    return getQuestionStats(id).seen;
  }

  function getCorrectCount(id) {
    return getQuestionStats(id).correct;
  }

  function getWrongCount(id) {
    return getQuestionStats(id).wrong;
  }

  function getLastSeen(id) {
    return getQuestionStats(id).lastSeen;
  }

  // { [wrongAnswerPicked]: timesPicked }, {} when the question has never
  // been answered incorrectly (or never seen at all). Fresh object each
  // call — safe for callers to read without risk of mutating stored progress.
  function getConfusions(id) {
    const progress = readSnapshot();
    return { ...(progress.questions[id]?.confusions || {}) };
  }

  // wrong / seen, 0 when never seen. Range 0–1.
  function getErrorRate(id) {
    const stats = getQuestionStats(id);
    return stats.seen === 0 ? 0 : stats.wrong / stats.seen;
  }

  // correct / seen, 0 when never seen. Range 0–1. This is the numeric
  // mastery ratio used by scoring strategies — distinct from the qualitative
  // new/learning/familiar/mastered bucket returned by mastery() above, which
  // the Progress Dashboard uses.
  function getMastery(id) {
    const stats = getQuestionStats(id);
    return stats.seen === 0 ? 0 : stats.correct / stats.seen;
  }

  // A "leech": a question the learner keeps missing — seen enough times to be a
  // pattern, yet still answered right less than half the time. Callers use it to
  // give the item extra scaffolding (e.g. reveal its hint).
  const LEECH_MIN_SEEN = 3;
  const LEECH_MAX_ACCURACY = 0.5;
  function isLeech(id) {
    const stats = getQuestionStats(id);
    return stats.seen >= LEECH_MIN_SEEN && stats.correct / stats.seen < LEECH_MAX_ACCURACY;
  }

  // One-decimal accuracy percentage (e.g. 89.6), 0 when nothing answered yet.
  function getAccuracy(stats) {
    if (!stats || stats.answered === 0) return 0;
    return Math.round((stats.correct / stats.answered) * 1000) / 10;
  }

  function getAnswered(stats) {
    return stats ? stats.answered : 0;
  }

  function getContextStats(mode, context) {
    const progress = readSnapshot();
    const stats = progress.contexts[contextKey(mode, context)] || { answered: 0, correct: 0 };
    return { ...stats, accuracy: getAccuracy(stats) };
  }

  function sumContexts(progress, keyPrefix) {
    return Object.entries(progress.contexts)
      .filter(([key]) => !keyPrefix || key.startsWith(keyPrefix))
      .reduce((acc, [, c]) => ({ answered: acc.answered + c.answered, correct: acc.correct + c.correct }), { answered: 0, correct: 0 });
  }

  // Aggregate stats across every context/mode, for the home-screen summary.
  function getOverallStats() {
    const progress = readSnapshot();
    const totals = sumContexts(progress);
    return { ...totals, accuracy: getAccuracy(totals) };
  }

  // Same as getOverallStats(), scoped to a single quiz mode.
  function getOverallStatsByMode(mode) {
    const progress = readSnapshot();
    const totals = sumContexts(progress, MODE_PREFIX[mode]);
    return { ...totals, accuracy: getAccuracy(totals) };
  }

  // What each context asks in each mode isn't stored: it comes from the static
  // dataset. Callers register it once, as the progress texts of every question,
  // so completion and due reviews can be counted without ProgressManager needing
  // to fetch data. Records of questions no longer in the data are left out.
  const questionIdsByContextKey = {};

  function setQuestions(mode, context, texts) {
    questionIdsByContextKey[contextKey(mode, context)] = texts.map((text) => questionId(mode, context, text));
  }

  // Percentage of a context's question pool answered at least once so far, or
  // null when the pool is unknown (caller should hide the percentage then).
  function getContextProgressPercent(mode, context) {
    const ids = questionIdsByContextKey[contextKey(mode, context)];
    if (!ids?.length) return null;
    const { questions } = readSnapshot();
    return Math.round((ids.filter((id) => questions[id]?.seen > 0).length / ids.length) * 100);
  }

  // Answered before, and its next review date has come. Progress saved before
  // scheduling existed has no date and is due.
  function isDue(stat, now = Date.now()) {
    return stat?.seen > 0 && (stat.dueAt || 0) <= now;
  }

  // How many of a mode's questions are due, in every context.
  function getDueCount(mode) {
    const { questions } = readSnapshot();
    const now = Date.now();
    return Object.entries(questionIdsByContextKey)
      .filter(([key]) => key.startsWith(`${MODE_PREFIX[mode]}:`))
      .reduce((sum, [, ids]) => sum + ids.filter((id) => isDue(questions[id], now)).length, 0);
  }

  // Context-level status, analogous to mastery() above but computed from the
  // context's aggregate answered/correct counts rather than a single
  // question's history. Powers the context picker's per-context breakdown so
  // a learner can see which contexts are weak without opening each one.
  function getContextStatus(mode, context) {
    const stats = getContextStats(mode, context);
    if (stats.answered === 0) return 'new';
    if (stats.accuracy < 50) return 'learning';
    const percent = getContextProgressPercent(mode, context);
    if (stats.accuracy >= 90 && percent !== null && percent >= 90) return 'mastered';
    return 'familiar';
  }

  // Most recent answers (oldest first), correct/incorrect, across every
  // mode/context — used for the "recent performance" sparkline.
  function getRecentHistory(limit = 20) {
    const progress = readSnapshot();
    return progress.history.slice(-limit);
  }

  // Cached per snapshot: callers ask once for every word in a list.
  let studiedFor = null;
  let studiedCache = null;
  function isWordStudied(text) {
    const snapshot = readSnapshot();
    if (snapshot !== studiedFor) {
      studiedCache = studiedWords(snapshot);
      studiedFor = snapshot;
    }
    return studiedCache.has(text);
  }

  function getNewWordsToday() {
    const { daily } = readSnapshot();
    return daily?.date === today() ? daily.newWords : 0;
  }

  // Whether a backup's record can be loaded safely (js/backup.js). Fields that
  // may be missing are the ones every reader above already defaults.
  const isCount = (value) => Number.isFinite(value) && value >= 0;
  const optional = (test) => (value) => value === undefined || value === null || test(value);
  const isBoolean = (value) => typeof value === 'boolean';
  const isString = (value) => typeof value === 'string';
  const listOf = (test) => (value) => Array.isArray(value) && value.every(test);
  const mapOf = (test) => (value) => Backup.isRecord(value) && Object.values(value).every(test);
  const shapeOf = (shape) => (value) => Backup.isRecord(value)
    && Object.entries(shape).every(([field, test]) => test(value[field]));

  const isValidRecord = shapeOf({
    version: optional((version) => version === VERSION),
    lastUpdated: optional(isString),
    contexts: optional(mapOf(shapeOf({ answered: isCount, correct: isCount }))),
    questions: mapOf(shapeOf({
      seen: isCount, correct: isCount, wrong: isCount,
      lastSeen: optional(isCount), lastCorrect: optional(isBoolean),
      interval: optional(isCount), dueAt: optional(isCount),
      latencies: optional(listOf(isCount)), confusions: optional(mapOf(isCount)),
    })),
    history: optional(listOf(isBoolean)),
    daily: optional(shapeOf({ date: isString, newWords: isCount })),
    contextRenameVersion: optional(isCount),
  });

  const backup = {
    key: STORAGE_KEY,
    read: load,
    isValid: isValidRecord,
    count: (record) => Object.values(record.questions).filter((stat) => stat.seen > 0).length,
    write(record) {
      const undo = Backup.replaceRecord(STORAGE_KEY, record);
      forgetSnapshot();
      return () => { undo(); forgetSnapshot(); };
    },
  };

  // Run before any other module reads progress — readSnapshot()'s cache is still
  // empty at this point, so it's guaranteed to see the migrated data below.
  // Renames (once per stored blob, guarded by contextRenameVersion above) go
  // first: they move old entries into the contexts the respellings start from.
  migrateContextRenames();
  migrateRespellings();

  return {
    load,
    save,
    backup,
    recordAnswer,
    reset,
    resetAll,
    mastery,
    withProgressText,
    isDue,
    getQuestionId,
    getQuestionStats,
    isWordStudied,
    getNewWordsToday,
    isSeen,
    getSeenCount,
    getCorrectCount,
    getWrongCount,
    getLastSeen,
    getConfusions,
    getErrorRate,
    getMastery,
    isLeech,
    getContextStats,
    getContextStatus,
    getOverallStats,
    getOverallStatsByMode,
    getAccuracy,
    getAnswered,
    setQuestions,
    getDueCount,
    getContextProgressPercent,
    getRecentHistory,
  };
})();
