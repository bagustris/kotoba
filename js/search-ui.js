// DOM glue for KotobaSearch: loads every context's words the first time the
// search box is used, renders results as the user types, and plays a tapped
// result and opens its example. Read-only — it never touches ProgressManager or
// the quiz flow, only data/words/*.json and data/sentences/*.json.
const SearchUI = (function () {
  'use strict';

  const MAX_RESULTS = 50;

  // `say(reading)` speaks a reading, or does nothing where there is no speech.
  function init(contexts, fetchJSON, say) {
    const input = document.getElementById('search-input');
    const results = document.getElementById('search-results');
    if (!input || !results) return;
    const contextLabels = new Map(contexts.map((c) => [c.id, c.label]));
    let state = 'idle'; // idle, loading, ready, failed
    let shown = [];

    async function load() {
      if (state === 'loading' || state === 'ready') return;
      state = 'loading';
      try {
        const lists = await Promise.all(contexts.map(({ id }) => fetchJSON(`data/words/${id}.json`)));
        KotobaSearch.build(lists.flat());
        state = 'ready';
      } catch (err) {
        console.error('search load failed', err);
        state = 'failed'; // the next focus or key tries again
      }
      update();
    }

    function update() {
      const query = input.value.trim();
      results.classList.toggle('hidden', !query);
      shown = [];
      if (!query) results.innerHTML = '';
      else if (state === 'failed') results.innerHTML = status('読み込めませんでした', 'Could not load the words');
      else if (state !== 'ready') results.innerHTML = status('読み込み中…', 'Loading…');
      else {
        const matches = KotobaSearch.search(query);
        shown = matches.slice(0, MAX_RESULTS);
        const more = matches.length - shown.length;
        results.innerHTML = shown.map(row).join('')
          + (more ? status(`+${more} more`, 'もっとあります') : '')
          || status('見つかりません', 'No matches');
      }
    }

    function row(entry) {
      const meta = [contextLabels.get(entry.context) || entry.context, (entry.tags || []).join(', ')].filter(Boolean).join(' · ');
      return `<div class="search-item">
        <button type="button" class="search-result" aria-expanded="false">
          <span class="search-result-word">${escapeHtml(entry.word)}</span>
          <span class="search-result-reading">${escapeHtml(entry.reading)}</span>
          <span class="search-result-meaning">${escapeHtml(entry.meaning)}</span>
          <span class="search-result-meta">${escapeHtml(meta)}</span>
        </button>
        <div class="search-example hidden"></div>
      </div>`;
    }

    // Opens or closes a result's example, filling it the first time.
    async function toggleExample(button, entry) {
      const panel = button.nextElementSibling;
      const open = panel.classList.toggle('hidden') === false;
      button.setAttribute('aria-expanded', String(open));
      if (!open || panel.innerHTML) return;
      const sentences = await fetchJSON(`data/sentences/${entry.context}.json`).catch(() => []);
      const [example] = ExampleFinder.find(entry, sentences);
      if (!example) {
        panel.innerHTML = '<span class="ex-gloss">例文はありません No example sentence</span>';
        return;
      }
      panel.innerHTML = `<button type="button" class="ex-sentence" aria-label="例文を読み上げる Play example sentence">${escapeHtml(example.sentence)}</button>
        <span class="ex-gloss">${escapeHtml(example.translation || '')}</span>`;
      panel.firstElementChild.addEventListener('click', () => say(example.fullReading || example.sentence));
    }

    input.addEventListener('focus', load);
    input.addEventListener('input', () => { load(); update(); });
    results.addEventListener('click', (e) => {
      const button = e.target.closest('.search-result');
      if (!button) return;
      const entry = shown[[...results.querySelectorAll('.search-result')].indexOf(button)];
      say(entry.reading);
      toggleExample(button, entry);
    });
    // Typed before the contexts were loaded, or kept by the browser on reload.
    if (input.value.trim()) { load(); update(); }
  }

  function status(main, sub) {
    return `<p class="search-status">${main}<span>${sub}</span></p>`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  return { init };
})();
