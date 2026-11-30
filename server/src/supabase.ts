import { createClient } from '@supabase/supabase-js';

export function backendSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error('Supabase is not configured. Follow SUPABASE_SETUP.md.');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
