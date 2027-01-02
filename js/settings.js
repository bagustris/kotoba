// User preferences (as opposed to js/progress.js, which tracks learning
// history), saved to their own localStorage entry so resetting progress
// never wipes a user's configured preferences and vice versa.

const SettingsManager = (() => {
  const STORAGE_KEY = 'kotoba-settings';
  // showHint toggles the secondary help: the meaning in Reading mode, the
  // reading in Meaning mode, and the full-sentence translation in
  // Fill-in-the-blank mode (see README "Modes").
  // furigana defaults to true: it's the master switch for reading annotations
  // (ruby) over kanji — the meaning-mode hint furigana and the post-answer
  // reveal furigana over the target word. Off means no ruby anywhere (spoken
  // readings via playAudio are unaffected). Furigana is only ever shown over
  // the target word, never the whole sentence — the audio carries that.
  // autoNext defaults to true: after a right answer, the quiz advances after a
  // short timed pause. Turning it off makes it wait for a manual continue
  // (tap / → / Enter), as a wrong answer always does, so there's unlimited time
  // to read the revealed answer/furigana. playAudio defaults to false (spoken
  // readings off); turning it on speaks the word's reading. It stays a real
  // boolean here (audioEnabled() in app.js still treats a legacy `null` from
  // earlier versions as "never chosen"). showExamples defaults to true: for
  // Word-only scope in Reading and Meaning mode, reveals an existing example
  // sentence (from data/sentences/) that uses the word, once the question is
  // answered (see renderExamples in app.js); a wrong answer shows it even when
  // this is off. pitchAccent defaults to false (opt-in): draws a pitch-accent
  // line under the target word once the answer is revealed, word scope only
  // (see renderPitchAccent in app.js) — off by default since not every word
  // has pitch data and it's a more advanced signal than most learners want
  // on immediately.
  const DEFAULTS = {
    showHint: true, furigana: true, roundSize: 10, autoNext: true,
    playAudio: false, showExamples: true, pitchAccent: false,
  };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULTS };
      return { ...DEFAULTS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULTS };
    }
  }

  function save(settings) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // localStorage unavailable (private mode, quota, etc.) — fail silently
    }
  }

  function get(key) {
    return load()[key];
  }

  function set(key, value) {
    const settings = load();
    settings[key] = value;
    save(settings);
  }

  // Whether a backup's record can be loaded safely (js/backup.js). A setting may
  // be missing (it gets its default) or unknown (from another version).
  function isValidRecord(record) {
    return Backup.isRecord(record) && Object.keys(DEFAULTS).every((key) => {
      const value = record[key];
      if (value === undefined) return true;
      if (key === 'roundSize') return value === 'all' || (Number.isInteger(value) && value > 0);
      return typeof value === 'boolean' || (key === 'playAudio' && value === null);
    });
  }

  const backup = {
    key: STORAGE_KEY,
    read: load,
    isValid: isValidRecord,
    write: (record) => Backup.replaceRecord(STORAGE_KEY, record),
  };

  return { get, set, backup };
})();
