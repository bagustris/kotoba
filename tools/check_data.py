#!/usr/bin/env python3
"""Validate kotoba's data/*.json dataset against every invariant app.js,
DistractorGenerator, and the furigana/TTS code rely on.

Run from anywhere:  python3 tools/check_data.py
Exits 1 with a listed diagnosis on any violation — wire it into review for
any PR that adds or edits entries under data/.
"""
import itertools
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'data'
WORD_KEYS = {'word', 'reading', 'meaning', 'context', 'frequencyRank'}
# Optional cross-context provenance tags (book/lesson origin), independent of
# `context` — lets a word keep its book identity (searchable) after being
# filed under a differently-scoped context.
WORD_OPT_KEYS = {'tags'}
WORD_TAG_WHITELIST = {'minna-no-nihongo', 'dekiru-nihongo', '5000'}
SENT_KEYS = {'sentence', 'target', 'reading', 'fullReading', 'meaning',
             'translation', 'context'}
# Optional provenance metadata (second-set entries sourced from textbooks).
SENT_OPT_KEYS = {'source', 'note'}
SOURCE_WHITELIST = {
    'irodori-l1', 'irodori-l2', 'irodori-l3', 'irodori-l4',
    'irodori-l5', 'irodori-l6', 'irodori-l7', 'irodori-l8',
    'irodori-l9', 'irodori-l10', 'irodori-l11', 'irodori-l12',
    'irodori-l13', 'irodori-l14', 'irodori-l15', 'irodori-l16',
    'irodori-l17', 'irodori-l18', 'dekiru-l1',
    'irodori2-l1', 'irodori2-l2', 'irodori2-l3', 'irodori2-l4',
    'irodori2-l5', 'irodori2-l6', 'irodori2-l7', 'irodori2-l8',
    'irodori2-l9', 'irodori2-l10', 'irodori2-l11', 'irodori2-l12',
    'irodori2-l13', 'irodori2-l14', 'irodori2-l15', 'irodori2-l16',
    # Reused, openly licensed example sentences selected from the JED corpus.
    'jed',
}
NOTE_WHITELIST = {'verbatim', 'reconstructed'}
issues = []


def fail(ctx, msg):
    issues.append(f'{ctx}: {msg}')


def is_counter(word):
    """People/month/year counters are exempted from needing their own sentence."""
    return bool(re.fullmatch(r'[0-9]+(人|か月|年)', word)) or word in ('何人',)


def is_bound_form(word):
    """Bound affixes/patterns (～様, ～cm, ノー～) and slash-joined register
    variants (昭和／昭) can't stand alone as a sentence target verbatim, so
    they're structurally exempt from needing their own dedicated sentence."""
    return '～' in word or '〜' in word or '／' in word


def spoken(reading):
    """Reading with script, width and optional-part brackets levelled out."""
    text = unicodedata.normalize('NFKC', reading)
    text = ''.join(chr(ord(ch) - 0x60) if 'ァ' <= ch <= 'ヶ' else ch for ch in text)
    return re.sub(r'[()]', '', text)


def surface_key(word):
    """Spelling with brackets, kanji numerals and a leading お/ご folded away, so
    ｢お｣寺/お寺 and 一位/1位 compare equal."""
    s = unicodedata.normalize('NFKC', word)
    s = re.sub(r'[｢｣「」()\s]', '', s)
    s = re.sub(r'十', '10', s) if re.match(r'十[^一二三四五六七八九]', s) else s
    s = re.sub(r'百', '100', s) if re.match(r'百[^一二三四五六七八九十]', s) else s
    s = s.translate(str.maketrans('一二三四五六七八九', '123456789'))
    return re.sub(r'^[おご](?=.)', '', s)


def reading_key(reading):
    s = re.sub(r'[^ぁ-んァ-ヶー]', '', unicodedata.normalize('NFKC', reading))
    s = ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
    return re.sub(r'^[おご](?=..)', '', s)


def gloss_set(meaning):
    parts = re.split(r'[;,/]', re.sub(r'\([^)]*\)', '', meaning.lower()))
    return {re.sub(r'^(to be|to|an?|the) ', '', p.strip()) for p in parts if p.strip()}


def respelled_duplicates(entries):
    """Pairs of differently spelled words that look like the same word: same
    reading, plus the same folded spelling or a shared gloss."""
    groups = {}
    for w in entries:
        groups.setdefault(reading_key(w['reading']), []).append(w)
    found = {}
    for group in groups.values():
        for a, b in itertools.combinations(group, 2):
            if a['word'] != b['word'] and (
                    surface_key(a['word']) == surface_key(b['word'])
                    or gloss_set(a['meaning']) & gloss_set(b['meaning'])):
                found.setdefault(frozenset((a['word'], b['word'])), (a, b))
    return list(found.values())


KANJI = '[㐀-鿿々〆]'
PUNCTUATION = re.compile(r"""[\s、。,.!?「」『』()・:;~…\-—―"'“”\[\]｢｣/<>→*]""")
# Katakana words whose quizzed part is a word of its own (ハイヒール: ヒール).
KATAKANA_COMPOUNDS = {
    'アジアレストラン', 'インスタントラーメン', 'インフォメーションカウンター',
    'シングルルーム', 'スタートボタン', 'スーツケース', 'ダンスコンテスト',
    'チョコレートバニラクリームラテ', 'トマトスープ', 'ハイヒール',
    'ファッションショー', 'フリマサイト', 'ポートタワー', 'マニュアルシフト',
    'マルイチデパート', 'モバイルバッテリー', 'レトルトカレー',
}
# Kana targets right after a kanji or another kana word, written with the
# character before them. Each was checked by eye to start a word there.
KANA_WORD_STARTS = {
    '々はさみ', 'いくつをはきます', 'いくつをはく', 'いですから', 'いにおい',
    'いもちます', 'いもの', 'ういっぱい', 'うなさいます', 'くきれいだった',
    'くきれいでした', 'くとれる', 'くねぼうする', 'ぐできる', 'けおじゃまする',
    'しだけ', 'しつまらない', 'しまずい', 'すよね', 'ずひらがな', 'たいつでも',
    'たきっかけ', 'たこと', 'つずつ', 'なおしゃれをして', 'なところ', 'なぶどう',
    'なやさしい', 'ぶすずしい', 'りぬるい', 'りほかに', 'んおしゃべりして',
    '一は', '二たす', '五ひく', '十わる', '中のみ', '分かかります', '分ほど',
    '分ゆでます', '刷できます', '国なさる', '室において', '席がございます',
    '日もつ', '書つき', '朝ごはん', '朝りんご', '杯のみ', '段こんなに',
    '点のうち', '然いなくなる', '礼いたします', '話による', '金くださる',
    '間かかります', '間につき',
}
PARTICLE_ENDS = 'はがをにでとものへやかねよてばら'
# What scanned textbook pages turned into: っ and ょ read as つ and よ, doubled
# kana, ここ read as ごご.
SCAN_ERRORS = re.compile(
    r'こここ|っつ|ここれ|ここち|どここ|ごごに|まつすぐ|よかつた|とごろ|けけ'
    r'|[まで]しよ|しやい|[持待走行買言取使作乗知切]つ[たて]')


def fold_kana(text):
    """Kana folded to hiragana, without punctuation or width differences."""
    s = unicodedata.normalize('NFKC', text)
    s = ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
    return PUNCTUATION.sub('', s)


def reading_matches(sentence, target, reading, full_reading):
    """Whether fullReading has the target's reading at the target's place. Kana
    around the target must match; kanji and digits stand for any reading."""
    def pattern(text):
        return ''.join(re.escape(p) if re.match('[ぁ-んーゔ]', p) else '.+?'
                       for p in re.split('([ぁ-んーゔ]+)', fold_kana(text)) if p)
    before, after = sentence.split(target, 1)
    target, optional = re.fullmatch('(.*?)(（.*）)?', target).groups()  # 利用（する）
    word = fold_kana(reading)
    # The first kana may be voiced in a compound: 一泊 (ぱく), 台所 (どころ).
    first = [unicodedata.normalize('NFC', word[0] + mark) for mark in ('', '\u3099', '\u309a')]
    options = [re.escape(fold_kana(target))]
    options += [re.escape(f + word[1:]) for f in first if len(f) == 1]
    if re.search(r'\d', unicodedata.normalize('NFKC', target)):
        options.append(pattern(target))  # 3人 keeps its digit: 3にん
    return re.fullmatch(f"{pattern(before)}(?:{'|'.join(options)})"
                        f"{pattern((optional or '') + after)}",
                        fold_kana(full_reading)) is not None


def cut_word(ctx, sentence, target):
    """The longer word a target was cut out of (カメ in カメラ), or None."""
    start = sentence.index(target)
    before = sentence[:start][-1:]
    if re.fullmatch('[ァ-ヶー]+', target):
        run = next(m.group() for m in re.finditer('[ァ-ヶー]+', sentence)
                   if m.start() <= start < m.end())
        if run != target and run not in KATAKANA_COMPOUNDS:
            return run
    elif re.fullmatch('[ぁ-んー]+', target) and ctx != 'particle':
        if re.match(f'{KANJI}|[ぁ-んー]', before) and before not in PARTICLE_ENDS \
                and before + target not in KANA_WORD_STARTS:
            return before + target
    return None


def check_content(ctx, words, sents):
    """Mistakes that quiz the learner on something wrong: see each message."""
    for text, entry in [(w['word'], w) for w in words] + [(s['sentence'], s) for s in sents]:
        meaning = unicodedata.normalize('NFKC', entry['meaning'])
        if meaning.count('(') != meaning.count(')'):
            fail(ctx, f'meaning is cut off ({entry["meaning"]!r}): {text[:32]}')
    word_readings = {w['word']: w['reading'] for w in words}
    for s in sents:
        sent, t = s['sentence'], s['target']
        if t not in sent:
            continue  # reported by main()
        if fold_kana(s['reading']) != fold_kana(word_readings.get(t, s['reading'])):
            fail(ctx, f'reading {s["reading"]!r} of {t!r} differs from the word '
                      f'list ({word_readings[t]!r}): {sent[:32]}')
        if s['meaning'] == 'source example sentence':
            fail(ctx, f'placeholder meaning: {sent[:32]}')
        if not reading_matches(sent, t, s['reading'], s['fullReading']):
            fail(ctx, f'reading {s["reading"]!r} of {t!r} is not in fullReading at '
                      f'that place: {s["fullReading"][:40]}')
        word = cut_word(ctx, sent, t)
        if word:
            fail(ctx, f'target {t!r} looks cut out of {word!r} (if it is a word there, '
                      f'add it to the reviewed lists in this file): {sent[:32]}')
        if SCAN_ERRORS.search(sent) or sent.count('「') != sent.count('」'):
            fail(ctx, f'looks like a scanning error: {sent[:40]}')


def main():
    contexts = json.loads((ROOT / 'contexts.json').read_text())
    ids = [c['id'] for c in contexts]
    if len(set(ids)) != len(ids):
        fail('contexts.json', f'duplicate ids: {ids}')
    valid_modes = {'reading', 'meaning', 'fillblank'}
    for c in contexts:
        extra = set(c.keys()) - {'id', 'label', 'labelEn'}
        if extra - {'modes'}:
            fail('contexts.json', f'unexpected keys in {c}')
        if 'modes' in c:
            modes = c['modes']
            if not isinstance(modes, list) or not modes or \
                    any(m not in valid_modes for m in modes):
                fail('contexts.json', f"bad modes {modes!r} for {c['id']}")

    all_word_readings = set()
    all_words = []
    readings_by_word = {}  # word -> set of readings, across all contexts
    for ctx in ids:
        try:
            words = json.loads((ROOT / 'words' / f'{ctx}.json').read_text())
            sents = json.loads((ROOT / 'sentences' / f'{ctx}.json').read_text())
        except FileNotFoundError as e:
            fail(ctx, f'missing file ({e.filename})')
            continue
        except json.JSONDecodeError as e:
            fail(ctx, f'invalid JSON: {e}')
            continue
        if not words or not sents:
            fail(ctx, 'empty dataset')

        all_words += words
        ranks, wtexts, wmeanings = [], [], []
        for w in words:
            extra = set(w.keys()) - WORD_KEYS
            if extra - WORD_OPT_KEYS:
                fail(ctx, f'word key mismatch {w}')
            tags = w.get('tags')
            if 'tags' in w:
                if not isinstance(tags, list) or not tags or \
                        any(t not in WORD_TAG_WHITELIST for t in tags):
                    fail(ctx, f'bad tags {tags!r} on word {w.get("word")}')
            if w.get('context') != ctx:
                fail(ctx, f'word context field mismatch: {w.get("word")}')
            for f in ('word', 'reading', 'meaning'):
                if not w.get(f):
                    fail(ctx, f'word empty field {f}: {w}')
            ranks.append(w.get('frequencyRank'))
            wtexts.append(w.get('word'))
            wmeanings.append(w.get('meaning', '').strip().lower())
            all_word_readings.add((w.get('word'), w.get('reading')))
            readings_by_word.setdefault(w.get('word'), set()).add(w.get('reading'))
            # Reading mode drops kana-only words; anything the reader can't
            # make progress on deserves a look rather than silent filtering.
        if len(set(ranks)) != len(ranks):
            fail(ctx, 'duplicate frequencyRank values')
        if sorted(ranks) != list(range(1, len(words) + 1)):
            fail(ctx, f'frequencyRank not sequential 1..{len(words)} '
                      f'(got {sorted(x for x in ranks if x is not None)})')
        if len(set(wtexts)) != len(wtexts):
            dupes = sorted({t for t in wtexts if wtexts.count(t) > 1})
            fail(ctx, f'duplicate word surfaces: {dupes}')
        if len(set(wmeanings)) != len(wmeanings):
            # DistractorGenerator draws wrong answers from the same-context
            # pool; two words sharing a gloss makes Meaning mode serve a
            # distractor identical to the correct answer. Non-blocking: several
            # contexts already carry this pre-existing bug, so this is a note
            # for cleanup, not a hard gate on unrelated changes.
            dupes = sorted({m for m in wmeanings if wmeanings.count(m) > 1})
            print(f'note[{ctx}]: duplicate word meanings (breaks '
                  f'Meaning-mode distractors): {dupes}')

        hits = set()
        pairs = []
        for s in sents:
            extra = set(s.keys()) - SENT_KEYS
            if extra - SENT_OPT_KEYS:
                fail(ctx, f'unexpected sentence keys {sorted(extra)}')
            elif extra & SENT_OPT_KEYS and (
                    s.get('source') not in SOURCE_WHITELIST or
                    s.get('note') not in NOTE_WHITELIST):
                fail(ctx, f"bad provenance: source={s.get('source')!r} "
                          f"note={s.get('note')!r}")
            if not SENT_KEYS.issubset(s.keys()) or set(s.keys()) - SENT_KEYS - SENT_OPT_KEYS:
                fail(ctx, f'sentence key mismatch: {s.get("sentence", "")[:24]}')
            if s.get('context') != ctx:
                fail(ctx, f'sentence context field mismatch: {s.get("sentence", "")[:24]}')
            t, sent = s.get('target'), s.get('sentence', '')
            if not all(s.get(f) for f in SENT_KEYS - {'context'}):
                fail(ctx, f'sentence empty field: {sent[:24]}')
            if t and t not in sent:
                fail(ctx, f'target {t!r} not embedded verbatim in: {sent[:32]}')
            elif t and sent.count(t) > 1:
                # highlightTarget/blankSentence use indexOf -> first occurrence;
                # multiple occurrences would highlight the wrong one.
                fail(ctx, f'target {t!r} occurs {sent.count(t)}x (ambiguous): {sent[:32]}')
            if re.search('[一-龯々]', s.get('fullReading', '')):
                fail(ctx, f'kanji in fullReading: {sent[:32]}')
            if 'こんにちは' in s.get('fullReading', '') and 'こんにちは' not in sent:
                # Automatic readings take 今日は for the greeting; it is spoken aloud.
                fail(ctx, f'今日は read as こんにちは: {sent[:32]}')
            if spoken(s.get('reading', '')) not in spoken(s.get('fullReading', '')):
                # Either reading is wrong, or the target is only part of another
                # word there (所 in 台所), so the quiz asks about the wrong word.
                fail(ctx, f"reading {s.get('reading')!r} of {t!r} is not in the fullReading of: {sent[:32]}")
            pairs.append((sent, t))
            hits.add(t)
        # An existing sentence may illustrate more than one word.  The
        # target distinguishes those deliberately reused records; only an
        # identical sentence/target pair would be redundant.
        if len(set(pairs)) != len(pairs):
            fail(ctx, 'duplicate sentence/target pairs')

        check_content(ctx, words, sents)

        uncovered = [w['word'] for w in words
                     if w['word'] not in hits and not is_counter(w['word'])
                     and not is_bound_form(w['word'])]
        if uncovered:
            print(f'note[{ctx}]: words without own sentence target '
                  f'(must be covered by inflected targets): {uncovered}')

    # data/pitch-accent.json: a single cross-context (word, reading) -> pitch
    # lookup table (see js/pitch-accent.js), not one file per context.
    pitch_path = ROOT / 'pitch-accent.json'
    if pitch_path.exists():
        pitch = json.loads(pitch_path.read_text())
        stale = 0
        for word, readings in pitch.items():
            if not isinstance(readings, dict) or not readings:
                fail('pitch-accent.json', f'bad entry for {word!r}: {readings!r}')
                continue
            for reading, entry in readings.items():
                pattern = entry.get('pattern')
                if not isinstance(pattern, list) or not pattern or \
                        any(t not in ('H', 'L') for t in pattern):
                    fail('pitch-accent.json', f'bad pattern for {word}/{reading}: {pattern!r}')
                if not isinstance(entry.get('pos'), int):
                    fail('pitch-accent.json', f'bad pos for {word}/{reading}: {entry.get("pos")!r}')
                if (word, reading) not in all_word_readings:
                    stale += 1
        if stale:
            # A word/reading dropped or reworded (e.g. the merge/dedup pass
            # elsewhere) can leave a pitch entry with no matching word left —
            # harmless (js/pitch-accent.js just won't find a match) but worth
            # a prune next time this file is regenerated.
            print(f'note[pitch-accent.json]: {stale} entries have no '
                  f'matching (word, reading) in any context')

    # Heuristic typo finder: if word B starts with word A (both >= 2 chars)
    # but B's reading doesn't start with A's reading, either B's reading
    # dropped/garbled a syllable relative to its own stem, or the two
    # genuinely diverge (e.g. 明日 read あした vs あす) — the latter is
    # normal, so this is a note to eyeball, not a hard failure. This is how
    # 掃除します/そじします (missing う) and 学校に入ります/学校に入ります
    # (reading left as kanji) were both caught.
    simple = {w: next(iter(rs)) for w, rs in readings_by_word.items() if len(rs) == 1}
    stem_hits = []
    for word, reading in simple.items():
        for stem, stem_reading in simple.items():
            if stem == word or len(stem) < 2:
                continue
            if word.startswith(stem) and not reading.startswith(stem_reading):
                stem_hits.append((word, reading, stem, stem_reading))
    if stem_hits:
        lines = '\n  '.join(f'{w} ({r})  vs stem {s} ({sr})' for w, r, s, sr in stem_hits)
        print(f'note[readings]: {len(stem_hits)} word(s) whose reading may '
              f'not match a shorter word they contain (verify by hand):\n  {lines}')

    # The same word filed under two spellings is taught twice and counts twice
    # toward the daily goal. A note, not a failure: some pairs are different
    # words (回答/解答), and older ones carry stored progress.
    respelled = respelled_duplicates(all_words)
    if respelled:
        lines = '\n  '.join(f"{a['word']} ({a['context']}) / {b['word']} ({b['context']}): "
                            f"{a['meaning']} / {b['meaning']}" for a, b in respelled)
        print(f'note[duplicates]: {len(respelled)} pair(s) that may be one word '
              f'in two spellings (verify by hand):\n  {lines}')

    if issues:
        print(f'\n{len(issues)} ISSUE(S):')
        for i in issues:
            print(' -', i)
        return 1
    n_words = sum(len(json.loads((ROOT / 'words' / f'{c}.json').read_text())) for c in ids)
    n_sents = sum(len(json.loads((ROOT / 'sentences' / f'{c}.json').read_text())) for c in ids)
    print(f'OK: {len(ids)} contexts, {n_words} words, {n_sents} sentences.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
