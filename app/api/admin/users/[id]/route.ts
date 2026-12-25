import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/api-auth';
import { isValidUuid } from '@/lib/upload-validation';
import { jsonError } from '@/lib/api-response';
import type { AdminUser } from '@/lib/admin-users-storage';
import type { Database } from '@/lib/supabase';

type ProfileRow = Pick<
  Database['public']['Tables']['profiles']['Row'],
  'id' | 'email' | 'full_name' | 'avatar_url' | 'role' | 'status' | 'created_at' | 'updated_at'
>;

const adminUpdateUserBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Name cannot be empty').max(200).optional(),
    email: z
      .string()
      .trim()
      .email('Invalid email address')
      .max(254)
      .transform((v) => v.toLowerCase())
      .optional(),
    role: z.enum(['admin', 'organizer', 'user']).optional(),
    status: z.enum(['active', 'inactive', 'suspended']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

function mapProfileToAdminUser(profile: ProfileRow, eventCount: number): AdminUser {
  const created = profile.created_at ?? new Date().toISOString();
  const updated = profile.updated_at ?? created;

  return {
    id: profile.id,
    name: profile.full_name || profile.email || 'Unknown user',
    email: profile.email || '',
    role: (profile.role as AdminUser['role']) ?? 'user',
    status: (profile.status as AdminUser['status']) ?? 'active',
    eventsCount: eventCount,
    joinDate: created.slice(0, 10),
    last_login: updated,
    avatar: profile.avatar_url || undefined,
  };
}

/**
 * Updates a user's profile (name, role, status, and optional email sync with Supabase Auth).
 * Restricted to active admins; admins cannot demote or suspend their own account.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireRole(['admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const { id } = await params;
    if (!isValidUuid(id)) {
      return jsonError('Invalid user id', 400);
    }

    const raw = await request.json().catch(() => ({}));
    const parsed = adminUpdateUserBodySchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.flatten().formErrors[0] ?? 'Invalid request body';
      return jsonError(msg, 400);
    }

    const { name, email, role, status } = parsed.data;

    // Prevent admins from accidentally demoting or suspending themselves
    if (
      id === auth.ctx.user.id &&
      ((role !== undefined && role !== 'admin') ||
        (status !== undefined && status !== 'active'))
    ) {
      return jsonError('Admins cannot demote or suspend their own account', 400);
    }

    const { data: existingProfile, error: existingError } = await auth.ctx.supabase
      .from('profiles')
      .select('id, email, full_name, avatar_url, role, status, created_at, updated_at')
      .eq('id', id)
      .maybeSingle();

    if (existingError || !existingProfile) {
      return jsonError('User not found', 404);
    }

    const patch: Database['public']['Tables']['profiles']['Update'] = {};
    if (name !== undefined) patch.full_name = name;
    if (role !== undefined) patch.role = role;
    if (status !== undefined) patch.status = status;

    const currentEmail = (existingProfile.email ?? '').trim().toLowerCase();
    const emailChanged = email !== undefined && email !== currentEmail;

    let updatedProfile: ProfileRow | null = null;

    if (emailChanged) {
      // Keep Supabase Auth email and public.profiles.email in sync when changing email
      const serviceClient = createServiceRoleClient();
      const { error: authUpdateError } = await serviceClient.auth.admin.updateUserById(id, {
        email,
        email_confirm: true,
      });
      if (authUpdateError) {
        if (process.env.NODE_ENV === 'development') {
          console.warn('Admin update Auth email error:', authUpdateError.message);
        }
        return jsonError('Failed to update user email', 500);
      }

      patch.email = email;
      const { data, error } = await serviceClient
        .from('profiles')
        .update(patch)
        .eq('id', id)
        .select('id, email, full_name, avatar_url, role, status, created_at, updated_at')
        .single();

      if (error || !data) {
        return jsonError('Failed to update user', 500);
      }
      updatedProfile = data;
    } else if (Object.keys(patch).length > 0) {
      const { data, error } = await auth.ctx.supabase
        .from('profiles')
        .update(patch)
        .eq('id', id)
        .select('id, email, full_name, avatar_url, role, status, created_at, updated_at')
        .single();

      if (error || !data) {
        if (process.env.NODE_ENV === 'development' && error) {
          console.warn('Admin users update profile error:', error.message);
        }
        return jsonError('Failed to update user', 500);
      }
      updatedProfile = data;
    } else {
      updatedProfile = existingProfile;
    }

    const { count } = await auth.ctx.supabase
      .from('events_with_aggregates')
      .select('id', { count: 'exact', head: true })
      .eq('organizer_id', id);

    return NextResponse.json(mapProfileToAdminUser(updatedProfile, count ?? 0));
  } catch (err) {
    if (process.env.NODE_ENV === 'development') {
      console.error('PATCH /api/admin/users/[id] error:', err);
    }
    return jsonError('Failed to update user', 500);
  }
}
