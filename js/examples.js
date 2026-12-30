// Finds a word's example sentences among the ones its context already has (they
// are reused, never invented: see CLAUDE.md "Data conventions"). Pure: the
// caller loads the data.

const ExampleFinder = (() => {
  const KANA = /^[ぁ-ゖー]+$/;
  const KANJI = /[㐀-鿿々〆]/;
  const SAME_SCRIPT = [KANJI, /[ァ-ヺー]/, /[0-9０-９]/];

  // Whether `text` at `start` is a word there, not a piece of a longer one: トラ in
  // レストラン, 上 in 上手, 通り in 通ります. `isStem` means `text` is the unchanged part
  // of a verb or adjective, whose ending was checked already.
  function standsAlone(text, sentence, start, isStem) {
    const before = sentence.slice(0, start).slice(-1);
    const rest = sentence.slice(start + text.length);
    if (KANA.test(text)) {
      // Kana runs into its neighbours, so only the clearest borders count.
      return !/[ぁ-ゖー㐀-鿿々〆]/.test(before.replace(/[はがをにでとの]/, ''))
        && (isStem || !/^[ぁ-ゖー]/.test(rest.replace(/^[がを]/, '')));
    }
    if (SAME_SCRIPT.some((script) => script.test(before) && script.test(text[0]))) return false;
    if (isStem) return true;
    if (SAME_SCRIPT.some((script) => script.test(text.slice(-1)) && script.test(rest.slice(0, 1)))) return false;
    // A noun made from a verb (通り, 思い) is not in 通ります or 思い出.
    if (!/[ぁ-ゖ]$/.test(text)) return true;
    return !(JapaneseText.stems(text).length ? /^(?:ま[すしせ]|出)/ : /^(?:ま[すしせ]|[てた]|[㐀-鿿])/).test(rest);
  }

  // Whether fullReading has `reading` where `sentence` has the text at `start`.
  // Kana around it must match; kanji and digits stand for any reading.
  function readsAs(reading, { sentence, fullReading }, start, length) {
    const spoken = (text) => JapaneseText.toHiragana(text).replace(/[^ぁ-ゖー㐀-鿿々〆0-9a-z]/gi, '');
    const around = (text) => spoken(text).replace(/[^ぁ-ゖー]+/g, '.+?');
    return new RegExp(`^${around(sentence.slice(0, start))}${spoken(reading)}${around(sentence.slice(start + length))}$`)
      .test(spoken(fullReading));
  }

  // `next` is what may follow a stem; without it `text` is a whole word.
  function occursIn(text, reading, record, next) {
    const { sentence, target } = record;
    // 立つ is not in 役に立つ, a phrase with its own meaning.
    if (/[にをが]$/.test(target.slice(0, Math.max(0, target.indexOf(text))))) return false;
    for (let at = sentence.indexOf(text); at !== -1; at = sentence.indexOf(text, at + 1)) {
      if (next && !next.test(sentence.slice(at + text.length))) continue;
      if (standsAlone(text, sentence, at, Boolean(next)) && readsAs(reading, record, at, text.length)) return true;
    }
    return false;
  }

  /**
   * Best first: sentences written for this very word, then ones that contain it,
   * then ones with another form of it (食べます -> 食べて).
   *
   * @param {{word: string, reading: string}} entry - from data/words.
   * @param {Array<Object>} sentences - the same context's data/sentences.
   * @returns {Array<Object>} matching sentence records, each sentence once.
   */
  function find({ word, reading }, sentences) {
    // Two kana (ひく, そば) are too often a different word.
    const isDistinct = !KANA.test(word) || word.length > 2;
    // The unchanged part of the word, when the reading ends in the same kana.
    const forms = JapaneseText.stems(word).flatMap(({ stem, next }) => {
      const ending = word.slice(stem.length);
      if (!reading.endsWith(ending) || (stem.length < 2 && !KANJI.test(stem))) return [];
      return [{ stem, next, reading: reading.slice(0, -ending.length) }];
    });
    const seen = new Set();
    return [
      (record) => record.target === word,
      (record) => isDistinct && occursIn(word, reading, record),
      (record) => forms.some((form) => occursIn(form.stem, form.reading, record, form.next)),
    ].flatMap((matches) => sentences.filter((record) => {
      if (seen.has(record.sentence) || !matches(record)) return false;
      seen.add(record.sentence);
      return true;
    }));
  }

  return { find };
})();
