import type { RequestHandler } from 'express';
import { parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { createClient } from './server.ts';

export const refreshSupabaseSession: RequestHandler = async (req, res, next) => {
  const cookies = new Map(parseCookieHeader(req.headers.cookie || '').map(({ name, value }) => [name, value || '']));
  if (![...cookies.keys()].some((name) => /^sb-.*-auth-token(?:\.\d+)?$/.test(name))) return next();
  try {
    const client = createClient({
      getAll: () => Array.from(cookies, ([name, value]) => ({ name, value })),
      setAll: (updates) => {
        for (const { name, value, options } of updates) {
          cookies.set(name, value);
          res.append('Set-Cookie', serializeCookieHeader(name, value, options));
        }
        res.setHeader('Cache-Control', 'private, no-store');
      },
    });
    await client.auth.getUser();
    next();
  } catch (error) {
    next(error);
  }
};
