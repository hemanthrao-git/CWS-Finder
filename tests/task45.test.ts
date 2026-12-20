import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { RequestHandler } from 'express';

test('Task 4 and 5 controlled safety and review demonstration', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cws-safety-'));
  process.env.CWS_DATA_DIR = dir;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_KEY;
  const { createApp } = await import('../src/server/app.ts');
  const verify: RequestHandler = (req, res, next) => {
    const role = req.headers.authorization === 'Bearer admin' ? 'admin'
      : req.headers.authorization === 'Bearer reader' ? 'reader' : undefined;
    if (!role) { res.status(401).end(); return; }
    req.identity = { id: role, role }; next();
  };
  const server = createServer(createApp(verify));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = 'http://127.0.0.1:' + address.port;
  async function call(route: string, role: string, body?: unknown) {
    const response = await fetch(base + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + role, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() as any };
  }
  try {
    const ingest = (body: unknown) => call('/api/ingest/simulate', 'admin', body);
    const image = { original_name: 'safe-tiger.jpg', type: 'photo', file_hash: 'safe-image',
      drive_file_id: 'sample-image', drive_link: 'https://drive.google.com/file/d/sample-image/view',
      rights_status: 'cleared', photographer: 'Sample team', species_tags: [{ tag: 'Tiger', confidence: 1, verified: true }] };
    assert.equal((await ingest(image)).status, 201);
    assert.equal((await ingest(image)).status, 409);
    assert.equal((await ingest({ ...image, original_name: 'restricted.jpg', file_hash: 'restricted',
      drive_file_id: 'restricted', rights_status: 'restricted' })).status, 201);
    assert.equal((await ingest({ ...image, original_name: 'unknown.jpg', file_hash: 'unknown',
      drive_file_id: 'unknown', rights_status: 'unknown' })).status, 201);
    assert.equal((await call('/api/assets?type=photo&species=Tiger', 'reader')).data.total, 1);
    assert.equal((await call('/api/assets?rightsStatus=restricted', 'reader')).data.total, 0);
    assert.equal((await call('/api/assets?type=photo&species=Tiger', 'reader')).data.assets[0].drive_link, image.drive_link);
    const doc = { original_name: 'sample-survey.txt', type: 'document', file_hash: 'sample-doc',
      drive_file_id: 'sample-doc', drive_link: 'https://drive.google.com/file/d/sample-doc/view',
      rights_status: 'cleared', doc_approved: true, approved_by: 'Sample approver', doc_date: '2025-01-15',
      extracted_text: 'The Bandipur survey recorded 12 camera stations.' };
    assert.equal((await ingest(doc)).status, 201);
    const question = 'How many camera stations in Bandipur survey?';
    const ask = (demo = false) => call('/api/facts/ask', 'reader', { question, demo });
    const result = (await ask()).data;
    assert.equal(result.known, true);
    assert.equal(result.external_ready, false);
    assert.equal(result.citations[0].doc_date, doc.doc_date);
    const review = { question, fingerprint: result.fingerprint, decision: 'approved',
      valid_until: '2099-01-01', checks: { source: true, date: true, link: true } };
    assert.equal((await call('/api/facts/review', 'reader', review)).status, 403);
    assert.equal((await call('/api/facts/review', 'admin', { ...review, checks: {} })).status, 400);
    assert.equal((await call('/api/facts/review', 'admin', { ...review, valid_until: '2000-01-01' })).status, 400);
    assert.equal((await call('/api/facts/review', 'admin', { ...review, fingerprint: 'changed' })).status, 409);
    assert.equal((await call('/api/facts/review', 'admin', review)).data.external_ready, true);
    const { isReviewReady } = await import('../src/server/facts.ts');
    const savedReview = (await ask()).data.review;
    assert.equal(isReviewReady(savedReview, false, '2100-01-01'), false);
    assert.equal((await ask()).data.external_ready, true);
    assert.equal((await call('/api/facts/review', 'admin', { ...review, decision: 'rejected' })).data.external_ready, false);
    assert.equal((await ask()).data.external_ready, false);
    const demo = (await ask(true)).data;
    assert.equal(demo.known, true);
    assert.equal((await call('/api/facts/review', 'admin', { ...review, demo: true, fingerprint: demo.fingerprint })).data.external_ready, false);
    const unknown = await call('/api/facts/ask', 'reader', { question: 'How many elephants live in Bandipur?' });
    assert.equal(unknown.data.known, false);
    assert.equal((await ingest({ ...doc, file_hash: 'conflict', drive_file_id: 'conflict',
      extracted_text: 'The Bandipur survey recorded 14 camera stations.' })).status, 201);
    assert.equal((await ask()).data.known, false);
    assert.equal((await call('/api/facts/review', 'admin', review)).status, 409);
    const pending = await ingest({ ...doc, file_hash: 'pending', drive_file_id: 'pending',
      doc_approved: false, extracted_text: 'The test reserve has 3 trails.' });
    const confirmPath = '/api/facts/sources/' + pending.data.asset.id + '/confirm';
    const confirmation = { date: '2025-01-15', approved_by: 'Sample approver', confirmed: true };
    assert.equal((await call(confirmPath, 'reader', confirmation)).status, 403);
    assert.equal((await call(confirmPath, 'admin', { ...confirmation, confirmed: false })).status, 400);
    assert.equal((await call(confirmPath, 'admin', confirmation)).status, 200);
    assert.equal((await call(confirmPath.replace('/confirm', '/revoke'), 'admin', {})).status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
