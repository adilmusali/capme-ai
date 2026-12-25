import type { User } from '@supabase/supabase-js';
import type { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';
import type { AppRole, ProfileStatus } from '@/lib/types';

const VALID_ROLES: readonly AppRole[] = ['admin', 'organizer', 'user'];
const VALID_STATUSES: readonly ProfileStatus[] = ['active', 'inactive', 'suspended'];

function parseRole(value: string | null | undefined): AppRole | null {
  if (!value) return null;
  return VALID_ROLES.includes(value as AppRole) ? (value as AppRole) : null;
}

function parseStatus(value: string | null | undefined): ProfileStatus | null {
  if (!value) return null;
  return VALID_STATUSES.includes(value as ProfileStatus) ? (value as ProfileStatus) : null;
}

export interface AuthenticatedProfile {
  id: string;
  email: string | null;
  role: AppRole;
  status: ProfileStatus;
}

export interface AuthenticatedContext {
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
  user: User;
  profile: AuthenticatedProfile;
}

export type AuthGuardResult =
  | { ok: true; ctx: AuthenticatedContext }
  | { ok: false; response: NextResponse };

/**
 * Checks that the incoming request belongs to a logged-in user whose account is active.
 * Returns a ready-to-send 401 or 403 response if the check fails.
 */
export async function requireActiveUser(): Promise<AuthGuardResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, response: jsonError('Unauthorized', 401) };
  }

  const { data: profileRow, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, role, status')
    .eq('id', user.id)
    .single();

  if (profileError || !profileRow) {
    return { ok: false, response: jsonError('Forbidden', 403) };
  }

  const role = parseRole(profileRow.role);
  const status = parseStatus(profileRow.status);

  if (!role || status !== 'active') {
    return { ok: false, response: jsonError('Account is not active', 403) };
  }

  return {
    ok: true,
    ctx: {
      supabase,
      user,
      profile: {
        id: profileRow.id,
        email: profileRow.email ?? user.email ?? null,
        role,
        status,
      },
    },
  };
}

/**
 * Checks that the caller is logged in, active, and has one of the allowed roles.
 */
export async function requireRole(
  allowedRoles: readonly AppRole[]
): Promise<AuthGuardResult> {
  const auth = await requireActiveUser();
  if (!auth.ok) {
    return auth;
  }

  if (!allowedRoles.includes(auth.ctx.profile.role)) {
    return { ok: false, response: jsonError('Forbidden', 403) };
  }

  return auth;
}
