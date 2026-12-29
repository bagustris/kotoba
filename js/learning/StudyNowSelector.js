// Picks which context a Study now round opens in. Reads progress through
// ProgressManager; owns no state, DOM or data loading (see studyNow in app.js).

const StudyNowSelector = (() => {
  /**
   * The context holding the most overdue review, otherwise the one whose round
   * would have the largest share of words not studied yet (first wins a tie).
   * Judging by share rather than count is what keeps an 'all' round, which asks
   * the whole context, from opening in a mostly studied one.
   *
   * @param {Array<{id: string, words: string[]}>} pools - each context's
   *   Reading/word pool, in display order.
   * @param {number|'all'} roundSize
   * @param {number} [now=Date.now()]
   * @returns {string|null} context id, or null when nothing is due or new.
   */
  function select(pools, roundSize, now = Date.now()) {
    let overdue = null;
    let fresh = null;
    pools.forEach(({ id, words }) => {
      let newWords = 0;
      words.forEach((word) => {
        const stats = ProgressManager.getQuestionStats(ProgressManager.getQuestionId('reading-word', id, word));
        if (stats.seen > 0 && stats.dueAt <= now) {
          if (!overdue || stats.dueAt < overdue.dueAt) overdue = { id, dueAt: stats.dueAt };
        } else if (!ProgressManager.isWordStudied(word)) {
          newWords++;
        }
      });
      if (newWords === 0) return;
      const roundLength = roundSize === 'all' ? words.length : Math.min(roundSize, words.length);
      const share = Math.min(newWords / roundLength, 1);
      if (!fresh || share > fresh.share) fresh = { id, share };
    });
    return (overdue || fresh)?.id ?? null;
  }

  return { select };
})();
