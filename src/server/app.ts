import express, { type RequestHandler } from 'express';
import { authenticate, login, requireAdmin } from './auth.ts';
import { registerMeta } from './meta.ts';
import { registerSearch } from './search.ts';
import { registerFacts } from './facts.ts';
import { registerAdmin } from './admin.ts';
import { registerIngestion } from './ingestion.ts';

// The injectable verifier is for isolated API tests. Production always uses authenticate.
export function createApp(verify: RequestHandler = authenticate) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '15mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Bound login attempts per process. Configure a shared limiter at the proxy for multiple instances.
  const attempts = new Map<string, { count: number; until: number }>();
  app.post('/api/login', (req, res, next) => {
    const now = Date.now();
    for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
    const key = req.ip || 'unknown';
    const entry = attempts.get(key) || { count: 0, until: now + 60000 };
    if (++entry.count > 15 || attempts.size > 10000) {
      res.status(429).json({ error: 'Too many sign-in attempts. Try again later.' }); return;
    }
    attempts.set(key, entry);
    next();
  }, login);
  app.use('/api', verify);
  app.get('/api/session', (req, res) => res.json(req.identity));
  app.use('/api/review', requireAdmin);
  app.use('/api/ingest', requireAdmin);
  app.use('/api/geocode', requireAdmin);
  app.use('/api/reports', (req, res, next) => {
    if (req.method === 'POST' && req.path === '/') return next();
    return requireAdmin(req, res, next);
  });
  app.use('/api/assets', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    return requireAdmin(req, res, next);
  });
  registerMeta(app);
  registerSearch(app);
  registerFacts(app);
  registerAdmin(app);
  registerIngestion(app);
  // Bulk reset is intentionally unavailable.
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found.' }));
  return app;
}
