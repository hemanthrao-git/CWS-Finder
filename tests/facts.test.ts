import test from 'node:test';
import assert from 'node:assert/strict';
import { searchFacts, validDocumentDate, type FactSource } from '../src/factSearch.ts';

const source: FactSource = {
  id: '1', name: 'Survey', approved: true, date: '2025-01-15',
  link: 'https://drive.google.com/file/d/example/view',
  text: 'The Bandipur survey recorded 12 camera stations.',
};
test('approved dated linked evidence produces a citation', () => {
  const result = searchFacts('How many camera stations in Bandipur survey?', [source]);
  assert.equal(result.known, true);
  assert.equal(result.citations[0].asset_id, '1');
});
test('unapproved, undated, invalid links and conflicting evidence are rejected', () => {
  const question = 'Bandipur survey camera stations';
  for (const invalid of [{ approved: false }, { date: '' }, { link: '' }, { date: '2025-02-30' }]) {
    assert.equal(searchFacts(question, [{ ...source, ...invalid }]).known, false);
  }
  assert.equal(searchFacts(question, [source, { ...source, id: '2',
    text: 'The Bandipur survey recorded 14 camera stations.' }]).known, false);
  assert.equal(validDocumentDate('2024-02-29'), true);
});

test('uncertain and non-numeric statements cannot answer a count question', () => {
  const question = 'How many camera stations in Bandipur survey?';
  for (const text of [
    'The Bandipur survey did not record 12 camera stations.',
    'The Bandipur survey camera stations remain unknown.',
    'The Bandipur survey recorded camera stations.',
  ]) assert.equal(searchFacts(question, [{ ...source, text }]).known, false);
  assert.equal(searchFacts(question, [source, { ...source, id: '2',
    text: 'The Bandipur survey did not record 12 camera stations.' }]).known, false);
});

test('matches text wrapped across PDF lines', () => {
  const result = searchFacts('What is survey duration?', [{
    ...source, text: 'Survey\nduration was 12 days.',
  }]);
  assert.equal(result.known, true);
  assert.match(result.answer, /Survey duration/);
});

test('answers the supplied Eastern Ghats question from its passage', () => {
  const passage = [
    'The major forest-dwelling tribal communities in the Eastern\\',
    'Ghats include the primarily hill-dwelling Konda Reddis, plains-dwelling Koya and Nayakpod cultivators,\\',
    'the recently settled Gutta Koyas (also known as Maria Gonds in Chhattisgarh), displaced from insurgency-\\',
    'affected Chhattisgarh, along with other groups such as the Gadaba, Bagatha, Savara, Valmiki, and Paraja\\',
    'tribes. These forest-dwelling communities live across the Agency hill tracts of Andhra Pradesh.',
  ].join('\n');
  const result = searchFacts('What are the major forest-dwelling tribal communities in the Eastern Ghats?', [
    { ...source, text: passage },
  ]);
  assert.equal(result.known, true);
  for (const name of ['Konda Reddis', 'Koya', 'Nayakpod', 'Gutta Koyas', 'Gadaba', 'Bagatha', 'Savara', 'Valmiki', 'Paraja']) {
    assert.ok(result.answer.includes(name));
  }
  assert.ok(result.answer.includes('insurgency-affected'));
  assert.equal(result.citations[0].excerpt, result.answer);
});
