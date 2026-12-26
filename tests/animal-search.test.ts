import test from 'node:test';
import assert from 'node:assert/strict';
import { assetMatchesSearch } from '../src/server/search.ts';
import type { Asset } from '../src/types.ts';

function photo(tag: string, type = 'photo'): Asset {
  return { type, original_name: '', new_name: '', photographer: '', place: '', programme: '',
    event: '', description: '', other_tags: [], species_tags: [{ tag, confidence: 1, verified: true }] } as unknown as Asset;
}

test('comma-separated animal searches match only listed photo species', () => {
  for (const query of ['Tigers, Lion', 'tiger, lions', 'tigers, lions']) {
    assert.equal(assetMatchesSearch(photo('Tiger'), query, 'AND'), true);
    assert.equal(assetMatchesSearch(photo('Lion'), query, 'AND'), true);
    assert.equal(assetMatchesSearch(photo('Gaur'), query, 'OR'), false);
    assert.equal(assetMatchesSearch(photo('Tiger', 'video'), query, 'OR'), false);
  }
  assert.equal(assetMatchesSearch(photo('Tiger'), 'tigers', 'AND'), true);
});
