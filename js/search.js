// Word search across all contexts: `tag:minna-no-nihongo` / `tag:dekiru-nihongo`
// filters by book/lesson origin (js/progress.js and app.js never touch this —
// it's read-only over the word pools, independent of the quiz/context flow).
//
// A plain scan over prepared text: for a few thousand words that takes a few
// milliseconds, and unlike a full-text index it matches Japanese, which has no
// spaces to split words at.
const KotobaSearch = (function () {
  'use strict';

  let index = [];

  // One spelling for comparing: kana as hiragana, half width, lower case, one kind
  // of apostrophe (What’s, What's), and hyphens as spaces (T-shirt, T shirt). ～
  // marks a pattern word (～けど).
  function fold(text) {
    return JapaneseText.toHiragana(text).toLowerCase().replace(/[‘’]/g, "'").replace(/[-‐–~〜]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // Meanings are written both ways: "Go" and "to go".
  const withoutArticle = (text) => text.replace(/^(to|an?|the) /, '');
  const stripBrackets = (text) => text.replace(/[｢｣「」()（）[\]]/g, '');
  const dropBracketed = (text) => text.replace(/｢.*?｣|「.*?」|\(.*?\)|（.*?）|\[.*?\]/g, '');

  // Everything a word can be found by, all folded. `japanese` has the spellings
  // and readings with their dictionary forms (食べます: 食べる), with and without
  // the bracketed part (｢お｣寺: お寺, 寺). `glosses` has each English meaning.
  function prepare(entry) {
    const japanese = [entry.word, entry.reading]
      .flatMap((text) => [stripBrackets(text), dropBracketed(text)])
      .flatMap((text) => [text, ...JapaneseText.dictionaryForms(text)])
      .map(fold).filter(Boolean);
    const glosses = [stripBrackets(entry.meaning), dropBracketed(entry.meaning)]
      .flatMap((text) => text.split(/[;,/]/))
      .map((gloss) => withoutArticle(fold(gloss.replace(/[.!?“”"]/g, '')))).filter(Boolean);
    return {
      entry,
      japanese: [...new Set(japanese)],
      glosses: [...new Set(glosses)],
      english: ` ${fold(stripBrackets(entry.meaning)).replace(/[^\p{L}\p{N}']+/gu, ' ')}`,
      tags: entry.tags || [],
    };
  }

  // entries: flat array of raw word objects from data/words/*.json (each
  // already carries word/reading/meaning/context, optionally tags).
  function build(entries) {
    index = entries.map(prepare);
  }

  // 0 for the word itself, 1 when a word or meaning starts with the query, 2 when
  // the query is only somewhere in it.
  function rank(item, query) {
    if (item.japanese.includes(query) || item.glosses.includes(query)) return 0;
    if ([...item.japanese, ...item.glosses].some((text) => text.startsWith(query))) return 1;
    return 2;
  }

  // `tag:foo` matches any tag *starting with* foo (so `tag:minna` finds
  // `minna-no-nihongo`); `-tag:foo` leaves those out. Every other typed term must
  // match: anywhere in the Japanese, or the start of a word in the meaning.
  function search(rawQuery) {
    const terms = rawQuery.trim().split(/\s+/);
    const isTag = (term) => /^-?tag:/.test(term);
    const tags = terms.filter(isTag).map((term) => ({ exclude: term[0] === '-', prefix: term.replace(/^-?tag:/, '') }))
      .filter(({ prefix }) => prefix);
    const query = withoutArticle(fold(stripBrackets(terms.filter((term) => !isTag(term)).join(' ')).replace(/[.,!?“”"]/g, '')));
    const words = query.split(' ').filter(Boolean);
    if (words.length === 0 && tags.length === 0) return [];

    const matches = index.filter((item) =>
      tags.every(({ exclude, prefix }) => item.tags.some((tag) => tag.startsWith(prefix)) !== exclude)
      && words.every((word) => item.japanese.some((text) => text.includes(word)) || item.english.includes(` ${word}`)));
    if (words.length === 0) return matches.map((item) => item.entry);
    // Shorter text first within a rank: closer to what was typed.
    return matches
      .map((item) => ({ item, rank: rank(item, query), length: item.entry.word.length + item.entry.meaning.length }))
      .sort((a, b) => a.rank - b.rank || a.length - b.length)
      .map(({ item }) => item.entry);
  }

  return { build, search };
})();
