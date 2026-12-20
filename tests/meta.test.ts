import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { RequestHandler } from 'express';

test('reader metadata falls back to rights-filtered search when RPC is missing', async () => {
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_KEY = 'test-server-key';
  const originalFetch = globalThis.fetch;
  const calls: Record<string, unknown>[] = [];
  globalThis.fetch = async (input, init) => {
    if (String(input).startsWith('https://example.supabase.co/')) {
      if (String(input).includes('cws_reader_meta')) return new Response('{}', { status: 404 });
      calls.push(JSON.parse(String(init?.body)));
      return Response.json({ total: 1, assets: [{
        id: '1', rights_status: 'cleared', programme: 'Field', place: 'Forest',
        photographer: 'Team', species_tags: [{ tag: 'Tiger' }],
      }] });
    }
    return originalFetch(input, init);
  };
  const { createApp } = await import('../src/server/app.ts');
  const verify: RequestHandler = (req, _res, next) => { req.identity = { id: 'reader', role: 'reader' }; next(); };
  const server = createServer(createApp(verify));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const response = await originalFetch('http://127.0.0.1:' + address.port + '/api/meta');
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(data.facets.species, ['Tiger']);
    assert.equal(calls[0].p_rights, 'cleared');
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>(resolve => server.close(() => resolve()));
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_KEY;
  }
});
