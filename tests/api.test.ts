import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { RequestHandler } from 'express';

test('API permissions, pagination and ingestion', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cws-test-'));
  process.env.CWS_DATA_DIR = dir;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_KEY;
  const { createApp } = await import('../src/server/app.ts');
  const verify: RequestHandler = (req, res, next) => {
    const role = req.headers.authorization === 'Bearer admin' ? 'admin'
      : req.headers.authorization === 'Bearer reader' ? 'reader' : undefined;
    if (!role) { res.status(401).json({ error: 'Sign in required.' }); return; }
    req.identity = { id: role, role }; next();
  };
  const server = createServer(createApp(verify));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const call = (url: string, role = '', method = 'GET', body?: unknown) => fetch(base + url, {
    method, headers: { ...(role ? { Authorization: 'Bearer ' + role } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  try {
    assert.equal((await call('/api/assets')).status, 401);
    assert.equal((await call('/api/ingest/simulate', 'reader', 'POST', {})).status, 403);
    assert.equal((await call('/api/review/x', 'reader', 'PATCH', {})).status, 403);
    assert.equal((await call('/api/assets/x', 'reader', 'DELETE')).status, 403);
    assert.equal((await call('/api/reports/x', 'reader', 'PATCH', {})).status, 403);
    assert.equal((await call('/api/reset', 'admin', 'POST')).status, 404);
    assert.equal((await call('/api/ingest/simulate', 'admin', 'POST', { exif_date: 'invalid' })).status, 400);
    assert.equal((await call('/api/ingest/simulate', 'admin', 'POST', { species_tags: [{}] })).status, 400);
    const fixture = { original_name: 'tiger.jpg', file_hash: 'test-tiger', place: 'Bandipur',
      photographer: 'Field team', rights_status: 'cleared', species_tags: [{ tag: 'Tiger', confidence: 0.9, verified: true }] };
    assert.equal((await call('/api/ingest/simulate', 'admin', 'POST', fixture)).status, 201);
    assert.equal((await call('/api/ingest/simulate', 'admin', 'POST', fixture)).status, 409);
    assert.equal((await call('/api/ingest/simulate', 'admin', 'POST', {
      original_name: 'elephant.jpg', file_hash: 'test-elephant', place: 'Bandipur', rights_status: 'cleared',
    })).status, 201);
    const result = await (await call('/api/assets?place=Bandipur&limit=1&offset=1', 'reader')).json();
    assert.equal(result.total, 2);
    assert.equal(result.assets.length, 1);
    const filtered = await (await call('/api/assets?q=tiger&species=Tiger', 'reader')).json();
    assert.equal(filtered.total, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
