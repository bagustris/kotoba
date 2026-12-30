// Orchestrates adaptive distractor generation: the only file in this module
// that assembles the candidate pool, touches ProgressManager, and invokes a
// strategy (mirroring how QuestionSelector is the only file in the
// question-selection module that touches ProgressManager). Feature
// extraction is delegated to SimilarityFeatures, scoring to whichever
// strategy is configured in DistractorConfig (DistractorGenerator never
// depends on a specific strategy implementation, only on the
// DistractorStrategy contract).
//
// Flow: DistractorGenerator.generate(question, itemList)
//         -> build candidate pool (every other item's readings, excluding
//            the correct answer and any that share a gloss with it), tagging
//            each candidate with how many times this learner has actually
//            picked that reading wrong for this question before
//            (ProgressManager.getConfusions), and in Fill-in-the-blank with
//            whether its word would be right too (alsoFits)
//         -> SimilarityFeatures.compute(question, candidate) per candidate
//         -> config.strategy.score(features, config)
//         -> rank candidates, those that also fit last
//         -> take the highest-scoring, skipping duplicate reading strings
//         -> return up to config.selection.distractorCount reading strings
//
// Answer-order shuffling stays the caller's responsibility (app.js), same
// as before — this module only decides *which* distractors to use.

const DistractorGenerator = (() => {
  // Word entries use `word`, sentence entries use `sentence` — same shape
  // otherwise.
  function itemText(entry) {
    return entry.word ?? entry.sentence;
  }

  // An answer can list alternatives ("duty; obligation"), and a candidate that
  // shares any of them is a correct answer too. Splits an answer into those
  // alternatives, dropping case, bracketed notes and a leading article/"to".
  // Kana readings rarely have separators, so for them this is in effect an
  // exact comparison.
  const glossCache = new Map();

  function answerGlosses(answer) {
    let glosses = glossCache.get(answer);
    if (!glosses) {
      glosses = answer.toLowerCase().replace(/[(（][^)）]*[)）]/g, '').split(/[;,/]/)
        .map((part) => part.trim().replace(/^(to be|to|an?|the) /, '').replace(/[.!]$/, ''))
        .filter(Boolean);
      glossCache.set(answer, glosses);
    }
    return glosses;
  }

  // In Fill-in-the-blank the answers are the words themselves, and only their own
  // meaning and reading tell that another one is right too: 値段 and 価格, 三人 and
  // 3人, しまう and しまいます. Always false in the other modes, whose items have no
  // targetMeaning.
  function alsoFits(question, entry) {
    if (!question.targetMeaning || !entry.targetMeaning) return false;
    const forms = ({ hintReading: reading }) =>
      (reading ? [reading, ...JapaneseText.dictionaryForms(reading)].map(JapaneseText.toHiragana) : []);
    const own = forms(question);
    if (forms(entry).some((form) => own.includes(form))) return true;
    const correct = new Set(answerGlosses(question.targetMeaning));
    return answerGlosses(entry.targetMeaning).some((gloss) => correct.has(gloss));
  }

  // Every reading of every other item is a candidate, tagged with its
  // source item's metadata so SimilarityFeatures can compare against it,
  // plus how many times this learner has mistakenly picked that exact
  // reading for this exact question before. `frequency` comes from the
  // data's `frequencyRank` (see data/words/<context>.json); `grade` has no
  // kotoba equivalent and is left undefined — SimilarityFeatures treats that
  // as "unavailable" and scores it 0 rather than throwing. `confusions` is
  // `{}` when `question.id` isn't supplied (e.g. a caller/test that doesn't
  // need history-aware scoring) or when ProgressManager has no history for
  // this question yet.
  function buildCandidatePool(question, itemList, confusions) {
    const candidates = [];
    const correct = new Set(answerGlosses(question.reading));
    const fitting = new Set(itemList.filter((entry) => alsoFits(question, entry)).flatMap((entry) => entry.readings));
    itemList.forEach((entry) => {
      const text = itemText(entry);
      if (text === question.text) return;
      entry.readings.forEach((reading) => {
        if (reading === question.reading) return;
        if (answerGlosses(reading).some((gloss) => correct.has(gloss))) return;
        candidates.push({
          text,
          reading,
          meaning: entry.meaning,
          frequency: entry.frequencyRank,
          confusionCount: confusions[reading] || 0,
          alsoFits: fitting.has(reading),
        });
      });
    });
    return candidates;
  }

  // Walks candidates highest-score-first, keeping the first (best) occurrence
  // of each distinct reading string and stopping once `count` are collected —
  // this is what guarantees no duplicate readings/answer choices and that
  // the correct answer (already excluded from the pool) can't reappear.
  function selectTopDistractors(rankedCandidates, count) {
    const picked = [];
    const usedReadings = new Set();
    for (const { candidate } of rankedCandidates) {
      if (picked.length >= count) break;
      if (usedReadings.has(candidate.reading)) continue;
      usedReadings.add(candidate.reading);
      picked.push(candidate.reading);
    }
    return picked;
  }

  /**
   * Generates plausible multiple-choice distractors for one question.
   *
   * @param {{text: string, reading: string, meaning: string,
   *   frequency?: number, id?: string, targetMeaning?: string,
   *   hintReading?: string}} question - the target being quizzed; `reading` is
   *   the correct answer, and Fill-in-the-blank adds that word's own meaning and
   *   reading (see alsoFits). `id` (ProgressManager's stable
   *   question ID, e.g. from `ProgressManager.getQuestionId(mode, context,
   *   text)`) is optional — when present, past mistakes on this exact
   *   question boost matching candidates via `confusionSimilarity`.
   * @param {Array<Object>} itemList - the full context/mode item pool (word
   *   or sentence entries) to draw candidate distractors from.
   * @param {Object} [options]
   * @param {Object} [options.config=DistractorConfig] - override config (mainly for tests).
   * @returns {string[]} up to config.selection.distractorCount unique reading
   *   strings, never including the correct answer or a duplicate of each other.
   */
  function generate(question, itemList, options = {}) {
    const config = options.config || DistractorConfig;

    if (!DistractorStrategy.isValid(config.strategy)) {
      throw new Error('DistractorConfig.strategy does not conform to DistractorStrategy');
    }

    const confusions = question.id ? ProgressManager.getConfusions(question.id) : {};
    const pool = buildCandidatePool(question, itemList, confusions).slice(0, config.selection.maxCandidates);

    const ranked = pool
      .map((candidate) => ({
        candidate,
        score: config.strategy.score(SimilarityFeatures.compute(question, candidate), config),
      }))
      .sort((a, b) => a.candidate.alsoFits - b.candidate.alsoFits || b.score - a.score);

    return selectTopDistractors(ranked, config.selection.distractorCount);
  }

  return { generate };
})();
