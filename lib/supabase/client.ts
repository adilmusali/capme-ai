import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/lib/supabase';

/**
 * Browser Supabase client. Uses cookies for session so middleware and server can read it.
 * Use in Client Components only.
 */
export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return createBrowserClient<Database>(url, key);
}

export type { Database } from '@/lib/supabase';
