import type { DataAdapter } from './adapter';
import { createLocalAdapter } from './local/localAdapter';
import { createDevFileStore } from './local/fileStore';
import { isSupabaseConfigured, supabase } from './supabase/client';
import { createSupabaseAdapter } from './supabase/supabaseAdapter';

/**
 * Single place where the persistence strategy is decided. Swapping to Supabase
 * is configuration, not a rewrite.
 */
export function createAdapter(): DataAdapter {
  if (isSupabaseConfigured && supabase) {
    return createSupabaseAdapter(supabase);
  }
  return createLocalAdapter(window.localStorage, createDevFileStore());
}

export const modeLabel = isSupabaseConfigured ? 'Supabase cloud' : 'Local demo';
