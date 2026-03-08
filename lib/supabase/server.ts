import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Database } from '@/lib/supabase';

/**
 * Create a Supabase client for Server Components, Route Handlers, and Server Actions.
 * Uses cookies so the session is available and can be refreshed.
 */
export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  return createServerClient<Database>(url || 'https://your-project.supabase.co', key || 'your-anon-key', {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Ignore in Server Component context when setAll is not allowed
        }
      },
    },
  });
}

/**
 * Create a Supabase client with service role key. Use only in server-side API routes.
 * Bypasses RLS; required for Storage uploads and inserting into uploads table.
 * Never expose this key or use in client components.
 */
export function createServiceRoleClient(): ReturnType<typeof createClient<Database>> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (process.env.NODE_ENV === 'development' && !key) {
    console.warn('Supabase: SUPABASE_SERVICE_ROLE_KEY is required for server-side uploads.');
  }
  return createClient<Database>(url || 'https://your-project.supabase.co', key || 'service-role-key');
}
