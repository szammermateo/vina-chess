import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : ({} as ImportMetaEnv);

export const supabaseUrl = (env.VITE_SUPABASE_URL ?? '').trim();
export const supabasePublishableKey = (env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

export const isSupabaseConfigured =
  /^https?:\/\//i.test(supabaseUrl) &&
  !supabaseUrl.includes('your-project-ref') &&
  supabasePublishableKey.length > 0 &&
  supabasePublishableKey !== 'sb_publishable_your_key_here';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function getSupabaseClient(): SupabaseClient | null {
  return supabase;
}
