import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../src/server/app.ts';

test('verified Supabase identity and allowlist determine access', async () => {
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_KEY = 'test-server-key';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'test-public-key';
  process.env.CWS_ADMIN_USER_IDS = 'admin-id';
  process.env.CWS_READER_USER_IDS = 'reader-id';
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith('https://example.supabase.co/')) return realFetch(input, init);
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('apikey'), 'test-public-key');
    if (url.includes('/token?')) return Response.json({ access_token: 'admin', user: { id: 'admin-id' } });
    const id = ({ 'Bearer admin': 'admin-id', 'Bearer reader': 'reader-id', 'Bearer outsider': 'other-id' } as Record<string, string>)[headers.get('authorization') || ''];
    return id ? Response.json({ id }) : new Response('', { status: 401 });
  };
  const server = createServer(createApp());
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const base = `http://127.0.0.1:${addr.port}`;
  try {
    const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'test@example.org', password: 'test' }) });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).role, 'admin');
    const mismatch = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test@example.org', password: 'test', role: 'reader' }) });
    assert.equal(mismatch.status, 403);
    for (const [token, status] of [['reader', 200], ['outsider', 403], ['invalid', 401]] as const) {
      const response = await fetch(base + '/api/session', { headers: { Authorization: 'Bearer ' + token } });
      assert.equal(response.status, status);
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
    globalThis.fetch = realFetch;
  }
});
