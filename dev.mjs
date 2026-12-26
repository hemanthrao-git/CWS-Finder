import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';

//const tick = '\x1b[38;2;0;255;0m✓\x1b[39m ';
const tick = '\x1b[38;2;0;255;0m✓\x1b[0m ';

let child;
let url = 'http://localhost:3000/';
let action = '';
let started = 0;
function openBrowser() {
  const command = process.platform === 'win32' ? 'rundll32.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
  const browser = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
  browser.on('error', () => console.log('visit: ' + url));
  browser.unref();
}
function start() {
  started = Date.now();
  const npmVersion = /(?:^|\s)npm\/([^\s]+)/.exec(process.env.npm_config_user_agent || '')?.[1];
  if (npmVersion) console.log(tick + 'npm ' + npmVersion);
  console.log(tick + 'Starting');
  child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: { ...process.env, NODE_ENV: 'development', CWS_DEV_LAUNCHER: '1' },
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'], windowsHide: true
  });
  child.on('message', message => {
    if (!message || message.type !== 'ready') return;
    url = message.url;
    console.log(tick + 'Ready in ' + ((Date.now() - started) / 1000).toFixed(1) + 's');
    console.log(tick + 'Injected Environment Variables from .env.local & .env');
    console.log('  -> // tip: ◈ encrypted .env [www.dotenvx.com]');
    console.log('\nOpening browser (Local) to sign in… [Supabase Auth]');
    console.log("If the browser didn't open, Visit: " + url + ' [Ctrl + Click]');
    if (process.stdin.isTTY) console.log('press h + enter to show help');
    openBrowser();
  });
  child.on('error', error => console.error(error.message));
  child.on('exit', code => {
    if (action === 'restart') { action = ''; start(); }
    else { input.close(); process.exitCode = action === 'quit' ? 0 : (code || 0); }
  });
}
const input = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
input.on('line', line => {
  switch (line.trim().toLowerCase()) {
    case 'h': console.log('Shortcuts\npress r + enter to restart the server\npress u + enter to show server url\npress o + enter to open in browser\npress c + enter to clear console\npress q + enter to quit'); break;
    case 'r': action = 'restart'; child.kill(); break;
    case 'u': console.log(url); break;
    case 'o': openBrowser(); break;
    case 'c': console.clear(); break;
    case 'q': action = 'quit'; child.kill(); input.close(); break;
  }
});
process.on('SIGINT', () => { action = 'quit'; child.kill(); input.close(); });
start();
