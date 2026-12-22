import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  bionicSplit, splitWords, normalizeStyles, cleanStyle, emphasisStyles, parseCards, ParseError,
  anthropicText, openAIText, apiErrorMessage, failureMessage, aiPrompt, searchCards, highlightHTML, esc, relativeLabel,
} from '../js/logic.js';

// MARK: Bionic reading

for (const [word, head, tail] of [
  ['gestern', 'gest', 'ern'],
  ['Bahnhof?', 'Bahn', 'hof?'],
  ['geschrieben.', 'geschr', 'ieben.'],
  ['schön', 'sch', 'ön'],
  ['Ich', 'Ic', 'h'],
  ['a', 'a', ''],
]) {
  test(`bionic split of ${word}`, () => {
    assert.deepEqual(bionicSplit(word), { head, tail });
  });
}

test('bionic head plus tail is the word', () => {
  for (const w of ['Entschuldigung,', 'wirklich', 'Straße!', 'über']) {
    const { head, tail } = bionicSplit(w);
    assert.equal(head + tail, w);
  }
});

test('bionic split of an empty word', () => {
  assert.deepEqual(bionicSplit(''), { head: '', tail: '' });
});

test('words split on any whitespace', () => {
  assert.deepEqual(splitWords('  Ich  habe\ngestern '), ['Ich', 'habe', 'gestern']);
  assert.deepEqual(splitWords(''), []);
});

// MARK: Word styles

test('styles round trip through JSON', () => {
  const styles = { 1: { bold: true, colorHex: '2A4BD0' }, 4: { italic: true, underline: true } };
  assert.deepEqual(normalizeStyles(JSON.parse(JSON.stringify(styles))), styles);
});

test('styles from the iOS export (Swift flat array) are read', () => {
  const swift = [1, { bold: true, italic: false, underline: false, colorHex: '2a4bd0' }, 6, { bold: true }];
  assert.deepEqual(normalizeStyles(swift), { 1: { bold: true, colorHex: '2A4BD0' }, 6: { bold: true } });
});

test('empty, corrupt and default styles are dropped', () => {
  assert.deepEqual(normalizeStyles(null), {});
  assert.deepEqual(normalizeStyles('nonsense'), {});
  assert.deepEqual(normalizeStyles({ 0: { bold: false }, x: { bold: true }, '-1': { bold: true } }), {});
  assert.equal(cleanStyle({ colorHex: 'red' }), null);
});

test('AI emphasis becomes bold blue words', () => {
  assert.deepEqual(emphasisStyles([0, 2, -1, 1.5]), { 0: { bold: true, colorHex: '2A4BD0' }, 2: { bold: true, colorHex: '2A4BD0' } });
});

// MARK: AI parsing

test('parses a clean array', () => {
  const cards = parseCards('[{"german":"Ich bin müde.","translation":"I am tired.","emphasized":[2],"category":"Daily life","labels":["A1"]}]');
  assert.deepEqual(cards, [{ german: 'Ich bin müde.', translation: 'I am tired.', emphasized: [2], category: 'Daily life', labels: ['A1'] }]);
});

test('parses an array wrapped in prose and a code fence', () => {
  const text = 'Here are your cards:\n```json\n[{"german":"Hallo","translation":"Hello"}]\n```\nEnjoy!';
  assert.equal(parseCards(text)[0].german, 'Hallo');
});

test('missing optional keys become empty values', () => {
  assert.deepEqual(parseCards('[{"german":"Ja","translation":"Yes"}]')[0],
    { german: 'Ja', translation: 'Yes', emphasized: [], category: '', labels: [] });
});

test('an empty array gives no cards', () => {
  assert.deepEqual(parseCards('[]'), []);
});

for (const [name, text] of [
  ['plain prose', 'I could not read the photo.'],
  ['missing translation', '[{"german":"Ja"}]'],
  ['truncated JSON', '[{"german":"Ja","translation":"Ye'],
  ['brackets in the wrong order', '] nothing ['],
  ['an object, not an array', '{"german":"Ja","translation":"Yes"}'],
]) {
  test(`rejects ${name}`, () => assert.throws(() => parseCards(text), ParseError));
}

test('reads Anthropic text', () => {
  assert.equal(anthropicText({ content: [{ type: 'text', text: '[]' }] }), '[]');
  assert.equal(anthropicText({ error: {} }), null);
  assert.equal(anthropicText(null), null);
});

test('reads OpenAI text', () => {
  assert.equal(openAIText({ choices: [{ message: { content: '[]' } }] }), '[]');
  assert.equal(openAIText({ choices: [] }), null);
});

test('API error messages', () => {
  assert.equal(apiErrorMessage('{"error":{"message":"invalid x-api-key"}}'), 'invalid x-api-key');
  assert.equal(apiErrorMessage('Bad gateway'), 'Bad gateway');
  assert.equal(apiErrorMessage(''), 'unknown error');
});

test('prompt follows the switches', () => {
  assert.match(aiPrompt(true, true), /JSON array/);
  assert.doesNotMatch(aiPrompt(true, true), /use an empty/);
  assert.match(aiPrompt(false, false), /"category".*use an empty string/);
});

// MARK: Search and display

const cards = [
  { german: 'Ich habe einen Brief geschrieben.', translation: 'I wrote a letter.', categories: ['c1'], labels: ['l1'] },
  { german: 'Wo ist der Bahnhof?', translation: 'Where is the station?', categories: ['c2'], labels: [] },
];
const cat = (id) => ({ c1: 'Verbs', c2: 'Travel' })[id];
const lab = (id) => ({ l1: 'Perfect' })[id];

test('search scopes', () => {
  assert.equal(searchCards(cards, cat, lab, 'brief', 'All').length, 1);
  assert.equal(searchCards(cards, cat, lab, 'letter', 'Sentence').length, 0);
  assert.equal(searchCards(cards, cat, lab, 'letter', 'Translation').length, 1);
  assert.equal(searchCards(cards, cat, lab, 'travel', 'Category').length, 1);
  assert.equal(searchCards(cards, cat, lab, 'perf', 'Label').length, 1);
  assert.equal(searchCards(cards, cat, lab, '   ', 'All').length, 0);
});

test('highlight escapes HTML and marks every match', () => {
  assert.equal(highlightHTML('Brief <b> brief', 'brief'), '<mark>Brief</mark> &lt;b&gt; <mark>brief</mark>');
  assert.equal(esc(`"'&`), '&quot;&#39;&amp;');
});

test('relative dates', () => {
  const now = new Date(2026, 10, 26, 9);
  assert.equal(relativeLabel(new Date(2026, 10, 26, 0, 5).toISOString(), now), 'Today');
  assert.equal(relativeLabel(new Date(2026, 10, 25, 23).toISOString(), now), 'Yesterday');
  assert.equal(relativeLabel(new Date(2026, 10, 20).toISOString(), now), 'Nov 20');
});

test('explains OpenRouter failures and keeps other messages', () => {
  const body = '{"error":{"message":"Provider returned error"}}';
  assert.match(failureMessage('openrouter', 429, body), /free limit/);
  assert.equal(failureMessage('openrouter', 500, body), 'Provider returned error');
  assert.equal(failureMessage('openai', 429, body), 'Provider returned error');
});

test('the server uses the same prompt as the app', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../supabase/functions/free-ai/index.ts', import.meta.url), 'utf8');
  const body = src.match(/function aiPrompt\(autoMeta: boolean, highlight: boolean\): string \{([\s\S]*?)\n\}/)[1];
  const server = new Function('autoMeta', 'highlight', body);
  for (const a of [true, false]) for (const h of [true, false]) assert.equal(server(a, h), aiPrompt(a, h));
});

test('every update and delete in admin.sql has a where (Supabase refuses the rest)', () => {
  const sql = readFileSync(new URL('../supabase/admin.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  const found = sql.match(/\b(update private\.|delete from )[^;]*;/g);
  assert.ok(found.length >= 3);
  for (const s of found) assert.match(s, /\bwhere\b/);
});
