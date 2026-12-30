// Pure helpers for Japanese text, shared by the quiz, the example finder and
// search. No DOM, no storage, no data loading.

const JapaneseText = (() => {
  // Kana spelled one way, so テレビ, ﾃﾚﾋﾞ and てれび compare equal. Keeps the length
  // of normal-width text, so positions still match.
  function toHiragana(text) {
    return text.normalize('NFKC').replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  }

  /**
   * Splits a word into its kanji and kana runs, each kanji run with its own part
   * of the reading: 焼き鳥/やきとり -> [焼 や] [き] [鳥 とり]. Short pieces are what
   * lets a long phrase wrap, since a browser never breaks a line inside one <ruby>.
   * The whole word stays one piece when the reading doesn't fit it, or fits it in
   * more than one way (母は花/ははははな: は or はは for 母?).
   *
   * @returns {Array<{text: string, reading: string|null}>} reading is null for
   *   the kana runs.
   */
  function furigana(word, reading) {
    // Between punctuation, each part has its own reading (彼女／彼), or they are
    // spellings of the same one (下ろします，降ろします/おろします).
    const [texts, readings] = [word, reading].map((text) => text.split(/([、，・／「」]+)/));
    const split = (readingOf, fallback) => texts.map((text, i) =>
      (i % 2 ? [{ text, reading: null }] : splitRuns(text, readingOf(i)) ?? fallback(text, i)));
    if (texts.length === readings.length) return split((i) => readings[i], (text, i) => [{ text, reading: readings[i] }]).flat();
    const spellings = readings.length === 1 ? split(() => reading, () => null) : [null];
    return spellings.includes(null) ? [{ text: word, reading }] : spellings.flat();
  }

  // The runs of a part without punctuation, or null when its reading doesn't fit
  // in exactly one way: then the shortest and the longest match differ.
  function splitRuns(word, reading) {
    if (!word) return [];
    const runs = word.split(/([㐀-鿿々〆0-9０-９]+)/);
    const kanaOnly = (text) => toHiragana(text).replace(/[^ぁ-ゖー]/g, '');
    const kana = reading.replace(/[^ぁ-ゖァ-ヶー]/g, '');
    const match = (group) => kanaOnly(kana)
      .match(new RegExp(`^${runs.map((run, i) => (i % 2 ? group : kanaOnly(run))).join('')}$`, 'd'));
    const [shortest, longest] = [match('(.+?)'), match('(.+)')];
    if (!shortest || shortest.slice(1).some((part, i) => part !== longest[i + 1])) return null;
    return runs
      .map((text, i) => ({ text, reading: i % 2 ? kana.slice(...shortest.indices[(i + 1) / 2]) : null }))
      .filter((run) => run.text);
  }

  // Last kana of a verb's ます stem -> last kana of its dictionary form (飲み -> 飲む).
  const GODAN = { い: 'う', き: 'く', ぎ: 'ぐ', し: 'す', ち: 'つ', に: 'ぬ', び: 'ぶ', み: 'む', り: 'る' };

  // The dictionary forms a ます form can have, by rule: 飲みます gives 飲む, but also
  // 飲みる, which doesn't exist. Good for matching only, never for display.
  function dictionaryForms(word) {
    if (!/.ます$/.test(word)) return [];
    const stem = word.slice(0, -2);
    const last = stem.slice(-1);
    const forms = [`${stem}る`];
    if (GODAN[last]) forms.push(stem.slice(0, -1) + GODAN[last]);
    if (last === 'し') forms.push(`${stem.slice(0, -1)}する`);
    if (stem === 'き') forms.push('くる');
    return forms;
  }

  // What can follow the unchanged part of a verb, by its dictionary ending. The ます
  // stem counts only before an auxiliary (焼きます, not 焼き鳥), and the え row is left
  // out: it is mostly another verb (開く/開ける).
  const afterGodan = (row, masu, sound) => `[${row}${sound}]|${masu}(?=[またてになやすつし]|そう)`;
  const AFTER_GODAN = {
    う: afterGodan('わうお', 'い', 'っ'), く: afterGodan('かくこ', 'き', 'いっ'), ぐ: afterGodan('がぐご', 'ぎ', 'い'),
    す: afterGodan('さすそ', 'し', ''), つ: afterGodan('たつと', 'ち', 'っ'), ぬ: afterGodan('なぬの', 'に', 'ん'),
    ぶ: afterGodan('ばぶぼ', 'び', 'ん'), む: afterGodan('まむも', 'み', 'ん'), る: afterGodan('らるろ', 'り', 'っ'),
  };
  const AFTER_ICHIDAN = '[るれろよてたなまらさすちやに]|そう';
  const AFTER_ADJECTIVE = '[くかけさ]|そう|すぎ';
  const AFTER_SURU = 'さ|し|す|せ|を|でき';

  /**
   * The part of a verb or adjective that stays the same in its other forms, and
   * what may come after it: 食べます -> 食べ + て, た, る...; 質問します -> 質問 + し, を...
   *
   * @returns {Array<{stem: string, next: RegExp}>} empty for other words.
   */
  function stems(word) {
    const cut = (n, after) => ({ stem: word.slice(0, -n), next: new RegExp(`^(?:${after})`) });
    if (word.endsWith('します')) return [cut(3, AFTER_SURU), cut(3, AFTER_GODAN.す)];
    if (word.endsWith('する')) return [cut(2, AFTER_SURU)];
    if (word.endsWith('です')) return [];
    if (word.endsWith('ます')) {
      const plain = GODAN[word.slice(-3, -2)];
      return [cut(2, AFTER_ICHIDAN), ...(plain ? [cut(3, AFTER_GODAN[plain])] : [])];
    }
    const last = word.slice(-1);
    if (last === 'る') return [cut(1, AFTER_ICHIDAN), cut(1, AFTER_GODAN.る)];
    if (last === 'い') return [cut(1, AFTER_ADJECTIVE)];
    return AFTER_GODAN[last] ? [cut(1, AFTER_GODAN[last])] : [];
  }

  return { toHiragana, furigana, dictionaryForms, stems };
})();
