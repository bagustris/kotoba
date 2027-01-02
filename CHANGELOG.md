# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and releases are versioned by date, `YYYY-MM-DD.N` (Asia/Tokyo date; `N` counts
that day's releases from 1). Older entries keep the numbers they were released with.

The version shown in the app's Settings → About panel is read from the latest
entry below (see `loadAppVersion()` in `js/app.js`), so this file is the single
source of truth for the app version.

## [2027-01-02.2]

### Added
- A missed question comes back three questions later in the same round, until you
  answer it right, as in kanji-drill. Repeats are practice only: they change neither
  your progress nor the round's score.

### Changed
- A wrong answer waits for つづける, even with 自動で次へ on, and shows the word's
  example sentence even when examples are switched off. The button stays in view at
  the bottom of a small screen.
- もう一回 (Try again) asks the same questions as the round you just finished, in a new
  order, instead of picking new ones. Words you already got right aren't counted twice.

## [2027-01-02.1]

### Added
- MIT License for the code; the data keeps the terms of its sources (see README, License).

## [2026-12-30.6]

### Added
- Search finds words the way you would type them: "go" and "to eat" list 行きます and
  食べます first, and 食べる, てれび and お寺 find 食べます, テレビ and ｢お｣寺. Tap a result to
  hear it and see an example sentence.
- バックアップ Backup in Settings: save progress and settings to a file, and restore
  them from it, for example on another phone.
- The daily goal line shows how many reviews are due.

### Changed
- Search needs every typed word to match and no longer looks at context names. Its
  data loads on first use instead of at every start.
- A context's percentage now counts the different questions answered, not the
  number of answers, so some percentages go down. Saved progress is unchanged.

### Fixed
- 25 more sentences quizzed a word that is not in them or means something else there,
  such as はし "chopsticks" in 晩酌はしないよ。 Now 23 have a sentence that uses the word
  itself, and two quiz a word that is in them.
- 弱い means "weak" (not "break"), 髪 "hair", 旅行者 "traveler" and 麦 "barley"; four
  more meanings, six translations and four readings are corrected, and 生肉 is 牛肉
  where the translation says beef. Progress on all changed sentences is kept.
- `tools/check_data.py` also finds quizzed words cut out of a longer word, readings
  that differ from the word list or the full reading, and typical scanning errors.
- Typing in the search box no longer starts a quiz or changes the mode.
- `tag:minna-no-nihongo` finds only words with that tag, and a query with a
  hyphen no longer freezes the page.
- Fill in the blank no longer offers a second right answer (価格 for 値段, しまいます
  for しまう).
- Long phrases and long English options fit a phone screen.
- Pitch accent is shown again.
- Starting an All round no longer freezes the page.
- Picking another context or mode while one is loading no longer mixes the two.
- The example sentence after an answer is no longer one for a different word (トラ
  in レストラン), and more words have one (質問します).

## [2026-12-30.5]

### Fixed
- 皆様にお願いいたします means "We have a request for everyone". It had read "We would
  like to request everyone", which sounds unfinished.

## [2026-12-30.4]

### Fixed
- Six meanings that stopped mid-sentence are complete again, for example "halal
  (ingredients and dishes that Muslims are allowed to consume)" for ハラル. The others
  are バインセオ, 大事に, そうだなあ, それ、何ですか？ and お世話になりました.
- 大事に in the Health word list is read だいじに, not おだいじに, and 便秘をする is read
  べんぴをする, not べんびをする.
- 菓子 was misspelled 貸子, and よんぶんのいち is gone because 4分の1 is the same word.
  Progress on both carries over.

## [2026-12-30.3]

### Fixed
- 128 sentences quizzed a word that is not really in them, such as 話します in
  電話します or いつ in いつも. Each now has a new sentence that uses the word itself.
- Repaired 61 sentences garbled by scanning errors (楽を飲んで for 薬を飲んで) and
  removed 26 garbled or cut-off copies of a sentence that was already there.
- Corrected about 100 readings that are spoken aloud, such as 角 (かど, not かく), 人
  (ひと, not にん) and 38度5分 (ごぶ, not ごふん).
- 得 is glossed as "good deal, advantageous", not "good at", いいです in questions no
  longer as "No thank you", and stray characters are gone from 16 translations.
- 41 whole-sentence questions offered "source example sentence" as the right meaning.
  They now give the English meaning of the sentence.
- Progress on the changed and removed sentences carries over to what replaced them.

## [2026-12-30.2]

### Fixed
- Removed stray text ("@ 65-2 Same here.") from the translation of
  今日はごちそうさまでした。楽しかったです。 in two contexts.
- 772 sentences had kanji in the reading that is spoken aloud, leaving the
  pronunciation to the device's voice. They now have full kana readings.
- Corrected 今日はこうされましたか? to 今日はどうされましたか?, mismatched brackets in
  two sentences, the reading of もみじ庵 (もみじあん), and the garbled translation of
  「ぼご」は、どういう意味ですか? Progress on the corrected sentences is kept.

## [2026-12-30.1]

### Fixed
- 今日は is read aloud as きょうは in seven sentences where it was spoken as こんにちは.

## [2026-12-29.2]

### Fixed
- Meaning questions no longer offer a wrong option that shares a meaning with the
  correct answer ("duty; obligation" for 義務 "duty; obligation; responsibility").
- Study now picks a context with enough new words to fill the round, instead of
  the first one with any new word left. With the round size set to All, it picks
  the one where the largest share of words is new.
- Eight words were listed twice in different spellings and are now listed once: 今日
  (was also きょう), 10年, お祭り, 三角（形）, 1位, 100点, 1年生 and ｢お｣寺. Progress saved
  under the dropped spelling moves to the kept one, review schedule included.

## [2026-12-29.1]

### Added
- 1,698 words met in elementary-school kanji study (grades 1-6), spread over the
  existing contexts. Readings and meanings are from JMdict. They have no example
  sentences yet, so they appear in word-only Reading and Meaning.

## [2026-12-24.1]

### Added
- **Check for updates** button in Settings, below Install: looks for a new release, installs it and reloads, instead of waiting for the next visit (#5).

### Changed
- Versions are now `YYYY-MM-DD.N`, the same as Kanji Drill, stamped automatically on every merge to `main`.
- App files are only replaced as a complete set when a new release installs, so the version in About matches what is running.

## [2026.12.23]

### Added
- Daily goal of 10 new words, shown on the home and おわり screens, with a
  勉強する (Study now) button.

### Fixed
- Due reviews are now asked before new words.

## [2026.12.14]

### Added
- Tap any row on the おわり screen, correct or wrong, to hear it read aloud.

### Fixed
- Updating this app no longer deletes the offline caches of other apps on the same
  site; only this app's old caches are removed.
- A one-character answer in fill-in-the-blank showed two underlines; the blank
  now has one per character.
- Decimals are read correctly: 5.5ごう was spoken as 55ごう.
- Removed stray text (あしたご。&.そうたい) from the start of one sentence.
- Words on the おわり screen can be selected and copied without starting audio.

## [2026.12.13]

### Added
- 1,894 words from the English translation lists of できる日本語 初級, 初中級
  and 中級 that were not yet in kotoba (tagged `dekiru-nihongo`). Full example
  sentences, dialogue lines and `～X（例：…）` pattern rows are not imported as
  such; pattern rows are represented by their concrete example.
- 466 words and set phrases from the per-lesson vocabulary tables of the
  companion `minna-no-nihongo` repository that were still missing, mostly
  katakana words, countries, verb phrases and greetings (tagged
  `minna-no-nihongo`). Obvious typos in those tables were corrected on import.
- Three contexts for the intermediate book's later lessons: `news-media`
  (ニュースと情報), `science-medicine` (科学と医療) and `economy-society`
  (経済と社会).
- 188 example records: most reuse existing kotoba sentences that literally
  contain a new word, and the three new contexts also get newly written ones. The other new words are word-only, so they do not appear
  in sentence-scope or fill-in-the-blank drills.

### Fixed
- Two sentence records sharing one sentence in a context shared one progress
  entry, so a round could repeat a question and both targets shared mastery.
  The first record keeps the old key; later ones now have their own.
- Older data typos: wrong readings (住所, 大統領, 脱ぎます, 留学生 and others),
  misspelled headwords (とうぶつ, 卒魚祝い, 働きすき and others) and their
  misspelled or duplicate twins. Progress saved under a corrected headword
  starts over.

## [2026.09.29]

### Changed
- Split the two contexts that had grown into outliers (`neighborhood` 381
  words, `outings` 427 words — the previous entry's migration had appended
  onto already-large lesson-derived contexts) into finer-grained contexts by
  scene:
  - `neighborhood` (381 → 109) → new `shopping` (210: department store
    floors, electronics/clothing retail, price/discount phrases, lost &
    found) and `streets-traffic` (48: road types, traffic signs,
    direction-giving), plus 14 haircut/salon words folded into the existing
    `errands` context (which already covered barbershops).
  - `outings` (427 → 197) → new `travel-trip` (133: trains, hotels,
    sightseeing, trip-planning) and `community-events` (95: festivals,
    community-center announcements, contest/registration phrases), plus one
    word each folded into `errands` (市役所) and `disaster-prep` (防災).
  - `frequencyRank` renumbered per context; no words or (non-duplicate)
    sentences dropped.

## [2026.09.22]

### Changed
- Split the oversized `core-vocabulary` context (2,071 words, ~440KB) into
  its 20 situational contexts by meaning, plus 11 new concept contexts for
  vocabulary that isn't tied to any place or situation: `people-pronouns`,
  `numbers-counters`, `calendar-time`, `question-grammar`,
  `descriptive-qualities`, `emotions-reactions`, `daily-actions`,
  `nature-world`, `directions-position`, `everyday-objects`, and
  `everyday-expressions`. Word/reading/meaning, `frequencyRank` (renumbered
  per context), `tags` (book provenance preserved), and paired example
  sentences all moved together; no words were dropped.

## [2026.09.07]

### Fixed
- Settings dialog: scrolling it on a phone no longer reloads the page. The
  overlay is now its own scroll container (`overflow-y: auto` +
  `overscroll-behavior: contain`), so a swipe over the settings panel stops
  at the dialog instead of chaining to the document and triggering Android
  Chrome's pull-to-refresh; `overscroll-behavior-y: contain` on the page
  itself suppresses the same gesture on every other screen. The panel is
  also centred with `margin: auto` rather than flex `align-items: center`,
  so its top is reachable when it is taller than the viewport instead of
  being clipped off screen.

## [2026.09.03]

### Added
- New `particle` (助詞) context: 26 core Japanese particles (は, が, を, に,
  で, と, も, の, や, から, まで, より, へ, ば, ても, けど, ので, し, か, ね,
  よ, な, だけ, しか, ぐらい, など) as words, plus one example sentence each
  reusing an existing kotoba sentence with the particle itself as the
  fill-in-blank/highlight target instead of the sentence's usual headword.
  Meaning and Fill-in-the-blank only — `data/contexts.json` gained an
  optional per-context `modes` field (`tools/check_data.py` validates it;
  `js/app.js`'s `contextAllowsMode`/`renderContextGrid` hide a context's
  button when the active mode isn't in its list) since reading a bare kana
  particle in isolation isn't a meaningful drill.
- Cross-context word search on the home screen (`js/search.js` +
  `js/search-ui.js`, vendored `js/vendor/lunr.js`). Supports plain
  word/reading/meaning lookup and `tag:` filters (e.g. `tag:minna-no-nihongo`,
  prefix-matched so `tag:minna` also works).
- `tags` field on word entries (`data/words/*.json`), independent of
  `context` — records a word's source book/lesson so it stays searchable by
  origin after being filed under a differently-themed context.
- `5000` tag on the 1,662 words (across all contexts) whose surface form
  matches [Wiktionary's 5000 most frequent Japanese
  words](https://en.wiktionary.org/wiki/Wiktionary:Frequency_lists/Japanese/5000_Most_Frequent_Words)
  (CC BY-SA), searchable via `tag:5000`.
- Pitch accent setting (ピッチアクセント, off by default): draws a high/low
  line under the word once the answer is revealed, word scope only. Backed
  by `data/pitch-accent.json`, a 1,217-entry (word, reading) → pattern table
  derived from [Kanjium](https://github.com/mifunetoshiro/kanjium) (CC BY-SA
  4.0), cross-referenced against kotoba's own word lists. New
  `js/pitch-accent.js` (pure lookup + mora segmentation) and
  `renderPitchAccent`/`pitchAccentSVG` in `js/app.js` (orchestration +
  rendering).

### Changed
- Merged the `minna-no-nihongo` and `dekiru-nihongo` contexts into a single
  new `core-vocabulary` context (2,120 → 2,072 words after deduping 48
  same-headword spelling variants; all sentences carried over unchanged).
  Both books' words are tagged `minna-no-nihongo` / `dekiru-nihongo`
  respectively and remain fully findable via `tag:` search. 241 words whose
  English gloss collided with another word in the merged pool (breaking
  Meaning-mode distractors) were disambiguated; two mistranslated glosses
  found in the process (弱い "Weak", mislabeled "Break"; 旅行者 "Traveler",
  mislabeled "Travel agency") were corrected.
- `tools/check_data.py` now accepts the optional `tags` word field and
  reports (non-blocking) any context with duplicate word meanings, since
  `DistractorGenerator` requires per-context meaning uniqueness.
- Search box moved from below the context grid to above the はじめましょう
  heading — it was previously off-screen below ~21 context buttons on
  mobile, and being mode-independent (it searches every context regardless
  of the mode/scope/context picked below it) it reads better as a utility
  above the drill flow than a step inside it.

### Fixed
- 12 word/reading typos, mostly in the minna-no-nihongo import into
  `core-vocabulary`: dropped long vowels (掃除します そじします →
  そうじします; 修理します しゅりします → しゅうりします; 入学祝い
  にゅがくいわい → にゅうがくいわい; 申し込みます もしこみます →
  もうしこみます), other garbled kana (専門 せんもｎ → せんもん, a literal
  Latin `n`; 活動 だつどう → かつどう; 警察官 けんさつかん → けいさつかん,
  also had an unconverted `fullReading` left as raw kanji; いつ いつか → いつ,
  いつか was a different word "someday"; 学校に入ります had its kanji
  sentence copy-pasted into the reading field instead of がっこうにはいります;
  のどが渇きます was missing its のどが prefix; お元気でいてください was
  missing its leading お). `ころくらい` (reading このくらい) was a typo'd
  duplicate of the already-existing word `このくらい` — merged into it
  (tagged both `minna-no-nihongo` and `dekiru-nihongo`) rather than renamed,
  since renaming would have collided. Found via a heuristic scan for words
  whose reading doesn't start with a shorter word they contain as a prefix.
- `tools/check_data.py` now runs that same heuristic as a standing
  (non-blocking) note, so future imports surface likely reading typos for
  review instead of silently teaching a wrong reading.

## [2026.09.01]

### Added
- New できる日本語 "Dekiru Nihongo" context with 543 vocabulary items absent
  from Kotoba, extracted from `resource/7024084_list_English.pdf`. The PDF
  audit found 997 vocabulary surfaces, of which 445 were already covered.
  It includes 340 literal reusable examples found in existing Kotoba or JED
  sentence data; no new Japanese sentences were authored. PDF pattern rows
  such as `～放題（例：飲み放題）` are represented by their concrete examples
  (e.g. 飲み放題), rather than malformed cut-off pattern text.
- New みんなの日本語 "Minna no Nihongo" context containing the 1,578
  vocabulary items absent from the existing contexts, imported from the
  companion repository's general vocabulary, verb, and adjective CSV files.
  Together with existing entries, Kotoba now covers all 2,099 valid unique
  source surfaces.
- 949 literal, reusable example records for the imported words: 427 reuse
  sentences already in Kotoba and 522 reuse suitable matches from JED's
  openly licensed sentence data. No Japanese example sentences were written
  for this import; the 637 terms with no literal match remain word-only.

### Changed
- Sentence records may intentionally reuse the same sentence text for
  different targets when that sentence contains each target. The data
  validator now rejects only duplicate sentence/target pairs, preserving the
  single-occurrence target constraint needed by highlighting and blanks.
- Added the Minna no Nihongo datasets to the service worker's offline cache
  and credited the Minna no Nihongo and JED sources in the README.

## [2026.08.29]

### Added
- New Settings toggle "Show example sentence after answering" (on by default):
  for Word-only scope in Reading and Meaning mode, reveals an existing
  sentence from the context's `data/sentences/` that uses the word, once the
  question is answered — reusing data already in the app rather than writing
  new example sentences.
- New IRODORI contexts, built from the bundled Lesson 5–18 word pages with
  their distinct authentic example sentences and provenance: 私の町 "My Town"
  (`neighborhood`, Lessons 5–6; 99 words / 73 sentences), 一緒に出かける
  "Going Out Together" (`outings`, 7–8; 78 / 59), 日本語学習 "Japanese Study"
  (`japanese-study`, 9–10; 125 / 91), 料理 "Cooking" (`cooking`, 11–12; 142 /
  101), 仕事の連絡 "Work Communication" (`work-communication`, 13–14; 147 /
  95), 健康な生活 "Healthy Living" (`health`, 15–16; 191 / 129), and 交際
  "Social Relationships" (`relationships`, 17–18; 126 / 115).
- The 天気 "Weather & Seasons" context now includes IRODORI Lesson 4's 34
  vocabulary entries and 27 unique example sentences, tagged
  `source: "irodori-l4"` with their official English glosses.

### Changed
- Tapping a revealed example sentence now reads it aloud (its whole-sentence
  kana reading), like tapping the quizzed word — an explicit tap works
  regardless of the 読み上げ auto-speak setting, and only needs a Web Speech
  voice. A small speaker mark appears on each sentence when audio is available.
- With auto-advance off, only tapping つづける (or Enter/Space/→) now moves to
  the next question — tapping elsewhere no longer advances. Tapping the
  revealed word/sentence instead replays its reading aloud, regardless of the
  読み上げ auto-speak setting.

### Fixed
- Word-scope example sentences are now HTML-escaped before rendering, so a
  sentence containing markup (e.g. `<`, `&`) displays as text instead of being
  parsed as HTML; a word's example list is also capped at two sentences with a
  "+N more" line (日本語 matched 26), keeping the panel readable within the
  reveal timing.
- Corrected OCR-corrupted sentences across several contexts (a `/(ラル`→`ハラル`
  misread in a cooking halal sentence, a garbled Japanese-study pronunciation
  sentence, work-communication copy/leave-day sentences, health sick-visit and
  二日酔い lines, `こここに`→`ここに` form entries, and a few relationships
  karaoke/お茶/Tシャツ lines) and removed 36 redundant/duplicate sentences
  (mostly `A:`/`B:`-prefixed dialog copies), so the same sentence no longer
  appears twice in one round.
- Context progress now uses each fetched dataset's actual item count instead
  of assuming every context has 15 questions, preventing expanded contexts
  such as 天気 from appearing complete prematurely.
- Audited all sentence drills and corrected a malformed Japanese sentence plus
  fill-in-the-blank readings that omitted or mistranscribed sentence text.
- Returning home after a round now refreshes the per-context progress list as
  well as the overall dashboard, so completed-round results appear without a
  browser refresh.
- Fill-in-the-blank now shows its full-sentence English translation whenever
  the hint setting is enabled, without revealing the missing word.
- The workplace school-attendance sentence now uses the natural ongoing form
  `通っています`, so its fill-in-the-blank answer is a complete conjugation.

## [1.1.0] - 2026-08-28

### Added
- New context 天気 "Weather & Seasons" (`weather`), based on IRODORI Lesson 3
  (`resources/lesson3-words-en.pdf`, The Japan Foundation). It contains all
  40 listed vocabulary entries and 28 unique source example sentences, with
  `source: "irodori-l3"` provenance and official English glosses.

### Added
- New context 職場 "At Work" (`workplace`), whose vocabulary is extracted from
  Lesson 1 of the IRODORI online course PDF in `resource/lesson1-words-en.pdf`
  (The Japan Foundation). Word-level vocabulary only is taken from the source;
  all example sentences are original kotoba sentences written from scratch
  around those words. The lesson's duration counters (1か月–12か月, 1年–10年)
  are included as words. This context carries 62 words and 42 sentences.
- New context 趣味 "Hobbies & Free Time" (`hobby`), extracted the same way
  from Lesson 2 of that course PDF (`resource/lesson2-words-en.pdf`): hobby
  and free-time vocabulary (sports, music, movies, outings) plus its people
  counters (2人–10人, 何人). All example sentences are original. This
  context carries 56 words and 48 sentences.
- `tools/check_data.py`: a zero-dependency validator for every data/*.json
  invariant (schema keys, sequential unique frequencyRank, verbatim single-
  occurrence sentence targets, no duplicates). Run `python3 tools/check_data.py`
  when touching anything under `data/`.
- Hospital context rebalanced: 58 new example sentences covering reception
  flow (画面案内にしたがって診察券を入れてください — front-desk-style staff
  phrases), departments (小児科/内科/外科), tests & treatment (血圧, 心電図,
  レントゲン, 点滴), emergency care (救急外来, 救急搬送), paperwork (診断書,
  医療費控除, 出生証明書), and — per the dataset's missing core — a large
  産婦人科 block: pregnancy progress (産科医, お印), labor (分娩監視装置,
  陣痛促進剤, 分娩介助), and newborn/postpartum care (新生児ケア, 授乳, 沐浴,
  母子保健指導). Sixty-one everyday sentences added in total, plus ten
  everyday clinical words to anchor those scenes (診察券,
  待合室, 問診票, 予防接種, 授乳, 沐浴, ミルク, 黄疸, 相談). Hospital now
  carries 107 words / 98 sentences (85% of words drillable in sentence
  scope; the remainder are administrative compounds like 病院経営).
- Workplace and hobby contexts enriched from the できる日本語 初中級 word
  list (`resource/7024084_list_English.pdf`, 3A Corporation): Lesson 1
  sub-topic 1-1 アルバイトを探す (job hunt nouns like 面接, 履歴書, 募集 plus
  ten interview/service keigo set-phrases such as 失礼します, 少々お待ち
  ください, よろしくお願いいたします, ～と申します) merged into workplace
  (+23 words / +23 sentences); sub-topic 1-2 新しい友達 (talking about hobbies
  and life in Japan: 意見, 聞き取る, 得意/苦手, つまらない…) merged into
  hobby (+24 words / +24 sentences). Word-level vocabulary only; all example
  sentences remain original. Existing overlaps (半年, 言葉, サイクリング)
  were kept as-is rather than duplicated.
- Sentence records may now carry optional provenance fields (`source` and
  `note`) alongside the schema fields. The workplace/hobby contexts gained a
  second, authentic sentence set recovered from the IRODORI L1/L2 PDFs (the
  official English gloss was always exact; most Japanese readings had dropped
  kana from OCR, so they are flagged `note: "reconstructed"` and only two
  escaped fully intact as `note: "verbatim"` — provenance never implies a
  claim that a reconstructed sentence is a literal scan). `tools/check_data.py`
  now validates these fields against a source/note whitelist.

### Fixed
- Summary screen (end of round): yomigana shown in Meaning mode's review rows
  no longer renders italic. The middle summary column reuses the hint slot,
  which is an English gloss in Reading mode but the reading in Meaning mode —
  italic suited only the former; kana/kanji now stay upright
  (.missed-item-meaning.is-japanese).
- Furigana (fullReading) typos in three workplace sentences: 日曜日 was
  romanized にちようにび → now にちようび, and 父は was pronounced ちは →
  now ちちは (spoken readings were affected too, since fullReading feeds TTS).
- The word 「12か月／1年」 showed two independently-readable segments on one
  card while Reading mode expects a single correct reading — surface changed
  to 「12か月」 (the separate 1年 entry already exists). 「一人」 renamed to
  「1人」 to match Lesson 2's own counter style and workplace's digit counters.

## [1.0.0] - 2026-08-11

### Added
- Multiple-choice vocabulary trainer across 6 everyday-place contexts
  (restaurant, hospital, station, airport, classroom, home), each with 15 word
  and 15 sentence entries.
- Reading and Meaning quiz modes, each drillable over two scopes (a word alone
  or a word in a sentence), plus a sentence-only fill-in-the-blank mode — five
  independently tracked sub-modes in total.
- Adaptive learning engine ported from the sibling
  [kanji-drill](https://github.com/bagustris/kanji-drill) project: spaced
  repetition with per-question intervals (SM-2-derived), answer-latency
  awareness, and new-word introduction that favors common words first by
  `frequencyRank`.
- Adaptive distractor engine that ranks wrong-answer options by reading/meaning
  similarity.
- Optional spoken readings via the browser's speech synthesis, with an
  auto-advance option.
- Progress tracking per question, mode, and context in `localStorage`, kept
  separate from user settings so resetting progress never wipes preferences.
- Installable, offline-capable PWA via a precaching service worker.
- Settings panel (show hint, furigana, auto-advance, spoken audio, round size,
  install) and an About section.
