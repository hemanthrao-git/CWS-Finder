import dotenv from 'dotenv';
import path from 'node:path';
import express from 'express';
import { createApp } from './src/server/app.ts';

dotenv.config({ path: ['.env.local', '.env'] });

async function start() {
  const app = createApp();
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const dist = path.resolve('dist');
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => console.log(`CWS Finder listening on port ${port}`));
}
start().catch(error => { console.error(error); process.exitCode = 1; });
