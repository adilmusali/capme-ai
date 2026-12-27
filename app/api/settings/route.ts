import { NextRequest, NextResponse } from 'next/server';
import { requireActiveUser } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { logger } from '@/lib/logger';
import {
  DEFAULT_USER_SETTINGS,
  updateUserSettingsSchema,
  type UserSettingsData,
} from '@/lib/settings-types';

/**
 * Loads the authenticated user's profile display info and persisted preferences.
 */
export async function GET() {
  try {
    const auth = await requireActiveUser();
    if (!auth.ok) {
      return auth.response;
    }

    const [{ data: profileRow, error: profileError }, { data: settingsRow, error: settingsError }] =
      await Promise.all([
        auth.ctx.supabase
          .from('profiles')
          .select('full_name, email, avatar_url')
          .eq('id', auth.ctx.user.id)
          .single(),
        auth.ctx.supabase
          .from('user_settings')
          .select(
            'brand_color, logo_url, watermark_enabled, watermark_text, watermark_opacity, notify_new_uploads, notify_new_claims, notify_new_users, notify_system_alerts'
          )
          .eq('user_id', auth.ctx.user.id)
          .maybeSingle(),
      ]);

    if (profileError) {
      logger.error('Failed to read profile for settings', {
        route: 'GET /api/settings',
        userId: auth.ctx.user.id,
        error: profileError.message,
      });
      return jsonError('Failed to load settings', 500);
    }

    if (settingsError) {
      logger.warn('Failed to read user_settings row, falling back to defaults', {
        route: 'GET /api/settings',
        userId: auth.ctx.user.id,
        error: settingsError.message,
      });
    }

    const payload: UserSettingsData = {
      name: profileRow?.full_name ?? '',
      email: profileRow?.email ?? auth.ctx.profile.email ?? '',
      brandColor: settingsRow?.brand_color ?? DEFAULT_USER_SETTINGS.brandColor,
      logoUrl: settingsRow?.logo_url ?? profileRow?.avatar_url ?? null,
      watermarkEnabled: settingsRow?.watermark_enabled ?? DEFAULT_USER_SETTINGS.watermarkEnabled,
      watermarkText: settingsRow?.watermark_text ?? DEFAULT_USER_SETTINGS.watermarkText,
      watermarkOpacity: settingsRow?.watermark_opacity ?? DEFAULT_USER_SETTINGS.watermarkOpacity,
      notifyNewUploads: settingsRow?.notify_new_uploads ?? DEFAULT_USER_SETTINGS.notifyNewUploads,
      notifyNewClaims: settingsRow?.notify_new_claims ?? DEFAULT_USER_SETTINGS.notifyNewClaims,
      notifyNewUsers: settingsRow?.notify_new_users ?? DEFAULT_USER_SETTINGS.notifyNewUsers,
      notifySystemAlerts:
        settingsRow?.notify_system_alerts ?? DEFAULT_USER_SETTINGS.notifySystemAlerts,
    };

    return NextResponse.json(payload);
  } catch (error) {
    logger.error('Unexpected error loading settings', {
      route: 'GET /api/settings',
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to load settings', 500);
  }
}

/**
 * Updates the authenticated user's profile display name and preferences in Supabase.
 * Account email is managed by Supabase Auth and cannot be mutated directly here.
 */
export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireActiveUser();
    if (!auth.ok) {
      return auth.response;
    }

    const raw = await request.json().catch(() => null);
    const parsed = updateUserSettingsSchema.safeParse(raw);
    if (!parsed.success) {
      const firstError =
        Object.values(parsed.error.flatten().fieldErrors).flat()[0] ??
        parsed.error.flatten().formErrors[0] ??
        'Invalid settings payload';
      return jsonError(firstError, 400);
    }

    const input = parsed.data;
    const nowIso = new Date().toISOString();

    if (input.name !== undefined) {
      const { error: profileUpdateError } = await auth.ctx.supabase
        .from('profiles')
        .update({ full_name: input.name, updated_at: nowIso })
        .eq('id', auth.ctx.user.id);

      if (profileUpdateError) {
        logger.error('Failed to update profile display name', {
          route: 'PATCH /api/settings',
          userId: auth.ctx.user.id,
          error: profileUpdateError.message,
        });
        return jsonError('Failed to save profile settings', 500);
      }
    }

    const settingsPatch: Record<string, unknown> = {
      user_id: auth.ctx.user.id,
      updated_at: nowIso,
    };
    if (input.brandColor !== undefined) settingsPatch.brand_color = input.brandColor;
    if (input.watermarkEnabled !== undefined)
      settingsPatch.watermark_enabled = input.watermarkEnabled;
    if (input.watermarkText !== undefined) settingsPatch.watermark_text = input.watermarkText;
    if (input.watermarkOpacity !== undefined)
      settingsPatch.watermark_opacity = input.watermarkOpacity;
    if (input.notifyNewUploads !== undefined)
      settingsPatch.notify_new_uploads = input.notifyNewUploads;
    if (input.notifyNewClaims !== undefined)
      settingsPatch.notify_new_claims = input.notifyNewClaims;
    if (input.notifyNewUsers !== undefined) settingsPatch.notify_new_users = input.notifyNewUsers;
    if (input.notifySystemAlerts !== undefined)
      settingsPatch.notify_system_alerts = input.notifySystemAlerts;

    const { data: savedRow, error: upsertError } = await auth.ctx.supabase
      .from('user_settings')
      .upsert(settingsPatch as { user_id: string }, { onConflict: 'user_id' })
      .select(
        'brand_color, logo_url, watermark_enabled, watermark_text, watermark_opacity, notify_new_uploads, notify_new_claims, notify_new_users, notify_system_alerts'
      )
      .single();

    if (upsertError) {
      logger.error('Failed to upsert user_settings', {
        route: 'PATCH /api/settings',
        userId: auth.ctx.user.id,
        error: upsertError.message,
      });
      return jsonError('Failed to save settings', 500);
    }

    const { data: profileRow } = await auth.ctx.supabase
      .from('profiles')
      .select('full_name, email, avatar_url')
      .eq('id', auth.ctx.user.id)
      .single();

    const payload: UserSettingsData = {
      name: profileRow?.full_name ?? input.name ?? '',
      email: profileRow?.email ?? auth.ctx.profile.email ?? '',
      brandColor: savedRow.brand_color,
      logoUrl: savedRow.logo_url ?? profileRow?.avatar_url ?? null,
      watermarkEnabled: savedRow.watermark_enabled,
      watermarkText: savedRow.watermark_text,
      watermarkOpacity: savedRow.watermark_opacity,
      notifyNewUploads: savedRow.notify_new_uploads,
      notifyNewClaims: savedRow.notify_new_claims,
      notifyNewUsers: savedRow.notify_new_users,
      notifySystemAlerts: savedRow.notify_system_alerts,
    };

    return NextResponse.json(payload);
  } catch (error) {
    logger.error('Unexpected error saving settings', {
      route: 'PATCH /api/settings',
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to save settings', 500);
  }
}
