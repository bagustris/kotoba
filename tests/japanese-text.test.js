const test = require('node:test');
const assert = require('node:assert/strict');
const { loadApp, readJSON } = require('./helpers');

const { JapaneseText } = loadApp();

// '焼(や)き鳥(とり)'
const furigana = (word, reading) => JapaneseText.furigana(word, reading)
  .map((run) => (run.reading === null ? run.text : `${run.text}(${run.reading})`)).join('');

test('each kanji run gets its own part of the reading', () => {
  assert.equal(furigana('食べます', 'たべます'), '食(た)べます');
  assert.equal(furigana('焼き鳥', 'やきとり'), '焼(や)き鳥(とり)');
  assert.equal(furigana('申し込み', 'もうしこみ'), '申(もう)し込(こ)み');
  assert.equal(furigana('日本', 'にほん'), '日本(にほん)');
  assert.equal(furigana('消しゴム', 'けしゴム'), '消(け)しゴム');
});

test('punctuation separates readings, or spellings of one reading', () => {
  assert.equal(furigana('音・声が～', 'おと・こえが～'), '音(おと)・声(こえ)が～');
  assert.equal(furigana('国の彼女／彼に', 'くにのかのじょ／かれに'), '国の彼女(くにのかのじょ)／彼(かれ)に');
  assert.equal(furigana('早寝、早起き', 'はやね、はやおき'), '早寝(はやね)、早起(はやお)き');
  assert.equal(furigana('下ろします，降ろします', 'おろします'), '下(お)ろします，降(お)ろします');
  assert.equal(furigana('米／お米', 'こめ'), '米／お米(こめ)');
  assert.equal(furigana('2,500万台', 'にせんごひゃくまんだい'), '2,500万台(にせんごひゃくまんだい)');
});

test('a reading that fits in no way, or in several, stays over the whole word', () => {
  assert.equal(furigana('母は花', 'ははははな'), '母は花(ははははな)');
  assert.equal(furigana('食べる', 'のむ'), '食べる(のむ)');
});

test('no word or reading in the data loses a character', () => {
  const kana = (text) => text.replace(/[^ぁ-ゖァ-ヶー]/g, '');
  for (const { id } of readJSON('data/contexts.json')) {
    for (const { word, reading } of readJSON(`data/words/${id}.json`)) {
      const runs = [...JapaneseText.furigana(word, reading)];
      assert.equal(runs.map((run) => run.text).join(''), word);
      const [spoken, expected] = [runs.map((run) => run.reading ?? run.text).join(''), reading]
        .map((text) => JapaneseText.toHiragana(kana(text)));
      // Several spellings of one reading say it several times.
      assert.equal(spoken, expected.repeat(spoken.length / expected.length), word);
    }
  }
});
