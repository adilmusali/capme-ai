import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireActiveUser } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { validateMediaFileBytes } from '@/lib/upload-validation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

const BUCKET_ID = 'event-uploads';
const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const ALLOWED_LOGO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Validates and uploads an organizer brand logo to Supabase Storage and persists its URL
 * in user_settings and profiles.avatar_url.
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await requireActiveUser();
    if (!auth.ok) {
      return auth.response;
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      return jsonError('Expected multipart form data', 400);
    }

    const file = formData.get('file');
    if (!(file instanceof File)) {
      return jsonError('Logo file is required', 400);
    }

    if (file.size === 0 || file.size > MAX_LOGO_BYTES) {
      return jsonError('Logo image must be between 1 byte and 5 MB', 400);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validated = validateMediaFileBytes(bytes, file.type);
    if (!validated.ok || !ALLOWED_LOGO_MIMES.has(validated.mimeType)) {
      return jsonError('Logo must be a valid PNG, JPEG, or WebP image', 400);
    }

    const storagePath = `branding/${auth.ctx.user.id}/${crypto.randomUUID()}.${validated.ext}`;
    const serviceClient = createServiceRoleClient();
    const { error: uploadError } = await serviceClient.storage
      .from(BUCKET_ID)
      .upload(storagePath, bytes, {
        contentType: validated.mimeType,
        upsert: false,
      });

    if (uploadError) {
      logger.error('Failed to upload brand logo', {
        route: 'POST /api/settings/logo',
        userId: auth.ctx.user.id,
        error: uploadError.message,
      });
      return jsonError('Failed to store logo image', 500);
    }

    const { data: urlData } = serviceClient.storage.from(BUCKET_ID).getPublicUrl(storagePath);
    const logoUrl = urlData.publicUrl;
    const nowIso = new Date().toISOString();

    const [{ error: settingsError }, { error: profileError }] = await Promise.all([
      auth.ctx.supabase
        .from('user_settings')
        .upsert(
          { user_id: auth.ctx.user.id, logo_url: logoUrl, updated_at: nowIso },
          { onConflict: 'user_id' }
        ),
      auth.ctx.supabase
        .from('profiles')
        .update({ avatar_url: logoUrl, updated_at: nowIso })
        .eq('id', auth.ctx.user.id),
    ]);

    if (settingsError || profileError) {
      await serviceClient.storage.from(BUCKET_ID).remove([storagePath]).catch(() => {});
      logger.error('Failed to persist uploaded logo URL', {
        route: 'POST /api/settings/logo',
        userId: auth.ctx.user.id,
        settingsError: settingsError?.message ?? null,
        profileError: profileError?.message ?? null,
      });
      return jsonError('Failed to save logo URL', 500);
    }

    return NextResponse.json({ logoUrl });
  } catch (error) {
    logger.error('Unexpected error uploading brand logo', {
      route: 'POST /api/settings/logo',
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonError('Failed to upload logo image', 500);
  }
}
