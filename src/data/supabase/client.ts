import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
export const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

const forcedDemo = String(import.meta.env.VITE_DEMO_MODE ?? '').toLowerCase() === 'true';

/**
 * Cloud mode requires both credentials. Anything else falls back to the clearly
 * labelled local demo, never to a half-configured client. Cloud mode also
 * requires a real Supabase Auth session: RLS policies only grant access to the
 * `authenticated` role.
 */
export const isSupabaseConfigured = !forcedDemo && SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // The app uses HashRouter. Let the app handle auth explicitly instead
        // of letting supabase-js consume hash fragments that the router owns.
        // Password sign-in does not need URL session detection.
        detectSessionInUrl: false,
      },
    })
  : null;

export const DOCUMENT_BUCKET = 'documents';
