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
