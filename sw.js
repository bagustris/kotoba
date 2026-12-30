const CACHE_VERSION = 'kotoba-v2026-12-30.6';
// Every app on this origin shares CacheStorage: only ever delete our own caches.
const CACHE_PREFIX = 'kotoba-';

const CORE_ASSETS = [
  '.',
  'index.html',
  'style.css',
  'manifest.json',
  'CHANGELOG.md',
  'js/japanese-text.js',
  'js/examples.js',
  'js/search.js',
  'js/search-ui.js',
  'js/backup.js',
  'js/settings.js',
  'js/audio.js',
  'js/pitch-accent.js',
  'js/progress-context-renames.js',
  'js/progress.js',
  'js/progress-view.js',
  'js/learning/QuestionSelectionStrategy.js',
  'js/learning/review/ReviewSchedulerConfig.js',
  'js/learning/review/ReviewScheduler.js',
  'js/learning/strategies/WeightedScoreStrategy.js',
  'js/learning/strategies/SpacedRepetitionStrategy.js',
  'js/learning/QuestionSelectorConfig.js',
  'js/learning/QuestionSelector.js',
  'js/learning/StudyNowSelector.js',
  'js/learning/distractors/DistractorStrategy.js',
  'js/learning/distractors/features/SimilarityFeatures.js',
  'js/learning/distractors/strategies/WeightedDistractorStrategy.js',
  'js/learning/distractors/DistractorConfig.js',
  'js/learning/distractors/DistractorGenerator.js',
  'js/app.js',
  'data/contexts.json',
  'data/pitch-accent.json',
  'data/words/restaurant.json',
  'data/words/hospital.json',
  'data/words/station.json',
  'data/words/airport.json',
  'data/words/classroom.json',
  'data/words/home.json',
  'data/sentences/restaurant.json',
  'data/sentences/hospital.json',
  'data/sentences/station.json',
  'data/sentences/airport.json',
  'data/sentences/classroom.json',
  'data/sentences/home.json',
  'data/words/workplace.json',
  'data/sentences/workplace.json',
  'data/words/hobby.json',
  'data/words/weather.json',
  'data/sentences/hobby.json',
  'data/sentences/weather.json',
  'data/words/neighborhood.json',
  'data/sentences/neighborhood.json',
  'data/words/shopping.json',
  'data/sentences/shopping.json',
  'data/words/streets-traffic.json',
  'data/sentences/streets-traffic.json',
  'data/words/outings.json',
  'data/sentences/outings.json',
  'data/words/travel-trip.json',
  'data/sentences/travel-trip.json',
  'data/words/community-events.json',
  'data/sentences/community-events.json',
  'data/words/japanese-study.json',
  'data/sentences/japanese-study.json',
  'data/words/cooking.json',
  'data/sentences/cooking.json',
  'data/words/work-communication.json',
  'data/sentences/work-communication.json',
  'data/words/health.json',
  'data/sentences/health.json',
  'data/words/relationships.json',
  'data/sentences/relationships.json',
  'data/words/life-story.json',
  'data/sentences/life-story.json',
  'data/words/life-events.json',
  'data/sentences/life-events.json',
  'data/words/errands.json',
  'data/sentences/errands.json',
  'data/words/disaster-prep.json',
  'data/sentences/disaster-prep.json',
  'data/words/people-pronouns.json',
  'data/sentences/people-pronouns.json',
  'data/words/numbers-counters.json',
  'data/sentences/numbers-counters.json',
  'data/words/calendar-time.json',
  'data/sentences/calendar-time.json',
  'data/words/question-grammar.json',
  'data/sentences/question-grammar.json',
  'data/words/descriptive-qualities.json',
  'data/sentences/descriptive-qualities.json',
  'data/words/emotions-reactions.json',
  'data/sentences/emotions-reactions.json',
  'data/words/daily-actions.json',
  'data/sentences/daily-actions.json',
  'data/words/nature-world.json',
  'data/sentences/nature-world.json',
  'data/words/directions-position.json',
  'data/sentences/directions-position.json',
  'data/words/everyday-objects.json',
  'data/sentences/everyday-objects.json',
  'data/words/everyday-expressions.json',
  'data/sentences/everyday-expressions.json',
  'data/words/news-media.json',
  'data/words/science-medicine.json',
  'data/words/economy-society.json',
  'data/words/particle.json',
  'data/sentences/news-media.json',
  'data/sentences/science-medicine.json',
  'data/sentences/economy-society.json',
  'data/sentences/particle.json',
];

const CORE_URLS = new Set(CORE_ASSETS.map((url) => new URL(url, self.location).href));

self.addEventListener('install', (event) => {
  event.waitUntil(
    // cache: 'reload' skips the HTTP cache, so a new release never precaches stale copies of its own files.
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(CORE_ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_VERSION).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

// Core files are cache-first and replaced only as a complete set, by the install of a new release, so the version
// shown in About matches the code that is running. Everything else is stale-while-revalidate: served from cache
// instantly, refreshed in the background.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached && CORE_URLS.has(url.origin + url.pathname)) return cached;
      const network = fetch(event.request)
        .then((response) => {
          if (response.ok) cache.put(event.request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
