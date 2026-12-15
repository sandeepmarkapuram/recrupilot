import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** Treats empty values and `YOUR_…` placeholders as unset. */
const real = (v: string | undefined) => (v && !v.trim().startsWith('YOUR_') ? v.trim() : undefined);

const url = real(import.meta.env.VITE_SUPABASE_URL);
const anonKey = real(import.meta.env.VITE_SUPABASE_ANON_KEY);

/** null when env vars are missing or placeholders: the app then runs on in-memory demo data. */
export const supabase: SupabaseClient | null =
  url && anonKey && URL.canParse(url) ? createClient(url, anonKey) : null;

export const WORKER_URL: string = import.meta.env.VITE_WORKER_URL || 'http://localhost:8001';
