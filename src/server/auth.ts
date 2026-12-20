import type { RequestHandler } from 'express';
import { getSupabaseConfig } from './store.ts';

export type Role = 'reader' | 'admin';
export interface Identity { id: string; role: Role; email?: string }
declare global {
  namespace Express { interface Request { identity?: Identity } }
}

function roleFor(id: string): Role | undefined {
  const includes = (name: string) => (process.env[name] || '').split(',').map(s => s.trim()).filter(Boolean).includes(id);
  return includes('CWS_ADMIN_USER_IDS') ? 'admin' : includes('CWS_READER_USER_IDS') ? 'reader' : undefined;
}

function authKey() {
  return (process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
}

export const authenticate: RequestHandler = async (req, res, next) => {
  const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
  const config = getSupabaseConfig();
  res.setHeader('Cache-Control', 'no-store');
  if (!config || !authKey()) { res.status(503).json({ error: 'Supabase authentication is not configured.' }); return; }
  if (!token) { res.status(401).json({ error: 'Sign in required.' }); return; }
  try {
    const response = await fetch(config.url + '/auth/v1/user', {
      headers: { apikey: authKey(), Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) { res.status(401).json({ error: 'Session expired. Sign in again.' }); return; }
    const user = await response.json() as { id?: string; email?: string };
    const role = user.id && roleFor(user.id);
    if (!user.id || !role) { res.status(403).json({ error: 'Your account has no CWS Finder access.' }); return; }
    req.identity = { id: user.id, email: user.email, role };
    next();
  } catch { res.status(503).json({ error: 'Authentication service unavailable.' }); }
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (req.identity?.role !== 'admin') { res.status(403).json({ error: 'Administrator access required.' }); return; }
  next();
};

export const login: RequestHandler = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const config = getSupabaseConfig();
  if (!config || !authKey()) { res.status(503).json({ error: 'Supabase authentication is not configured.' }); return; }
  const { email, password, role: requestedRole } = req.body || {};
  if (requestedRole !== undefined && requestedRole !== 'reader' && requestedRole !== 'admin') {
    res.status(400).json({ error: 'Choose a valid sign-in role.' }); return;
  }
  if (typeof email !== 'string' || typeof password !== 'string' || email.length > 320 || password.length > 1024) {
    res.status(400).json({ error: 'Email and password required.' }); return;
  }
  try {
    const response = await fetch(config.url + '/auth/v1/token?grant_type=password', {
      method: 'POST', headers: { apikey: authKey(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) { res.status(401).json({ error: 'Sign in failed.' }); return; }
    const session = await response.json() as { access_token: string; user: { id: string } };
    const role = roleFor(session.user.id);
    if (!role) { res.status(403).json({ error: 'Your account has no CWS Finder access.' }); return; }
    if (requestedRole && requestedRole !== role) {
      res.status(403).json({ error: 'Your account is assigned to a different role. Select the role assigned to your account.' }); return;
    }
    res.json({ access_token: session.access_token, role });
  } catch { res.status(503).json({ error: 'Authentication service unavailable.' }); }
};
