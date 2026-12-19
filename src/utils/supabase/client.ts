import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Public Supabase configuration is missing.');
  return createBrowserClient(url, key);
}
