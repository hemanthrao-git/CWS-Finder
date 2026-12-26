import dotenv from 'dotenv';
import { spawn } from 'node:child_process';
import path from 'node:path';
import express from 'express';
import { createApp } from './src/server/app.ts';

dotenv.config({ path: ['.env.local', '.env'], quiet: true });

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
  app.listen(port, '0.0.0.0', () => {
    if (process.env.NODE_ENV === 'production') {
      console.log(`CWS Finder listening on port ${port}`);
      return;
    }
    const url = `http://localhost:${port}/`;
    if (process.env.CWS_DEV_LAUNCHER === '1') {
      process.send?.({ type: 'ready', url });
      return;
    }
    console.log('◇ Injected Environment Variables from .env.local & .env  // tip: ◈ encrypted .env [www.dotenvx.com]');
    console.log('Authentication provider: Supabase Auth');
    console.log('Opening browser to sign in…');
    console.log(`If the browser didn't open, visit: ${url}`);
    const command = process.platform === 'win32' ? 'rundll32.exe'
      : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
    const browser = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    browser.on('error', () => console.warn(`Open ${url} in your browser.`));
    browser.unref();
  });
}
start().catch(error => { console.error(error); process.exitCode = 1; });
