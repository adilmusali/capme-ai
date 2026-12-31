import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireActiveUser } from '@/lib/api-auth';
import { jsonError } from '@/lib/api-response';
import { BRANDING_ASSETS_BUCKET } from '@/lib/storage-buckets';
import { validateMediaFileBytes } from '@/lib/upload-validation';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logger';

const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const ALLOWED_LOGO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Extracts a safe object key owned by the given user from a branding-assets URL.
 * Returns null for other buckets, other users' paths, or malformed/traversal paths.
 */
function extractOwnedBrandingAssetPath(logoUrl: string | null | undefined, userId: string): string | null {
  if (!logoUrl) return null;
  try {
    const pathname = new URL(logoUrl).pathname;
    const marker = `/${BRANDING_ASSETS_BUCKET}/`;
    const idx = pathname.indexOf(marker);
    if (idx < 0) return null;

    const rawPath = decodeURIComponent(pathname.slice(idx + marker.length)).trim();
    if (!rawPath || rawPath.startsWith('/') || rawPath.includes('\\') || rawPath.includes('\0')) {
      return null;
    }

    const segments = rawPath.split('/');
    if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
      return null;
    }

    if (segments[0] !== userId) {
      return null;
    }

    return rawPath;
  } catch {
    return null;
  }
}

/**
 * Validates and uploads an organizer brand logo to the public branding-assets bucket
 * and persists its URL in user_settings and profiles.avatar_url.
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

    // Look up any existing branding-assets logo so it can be cleaned up after replacement.
    let previousLogoPath: string | null = null;
    try {
      const { data: existingSettings } = await auth.ctx.supabase
        .from('user_settings')
        .select('logo_url')
        .eq('user_id', auth.ctx.user.id)
        .maybeSingle();
      previousLogoPath = extractOwnedBrandingAssetPath(existingSettings?.logo_url, auth.ctx.user.id);
    } catch {
      // Non-fatal: skip old-logo cleanup if settings lookup fails.
    }

    const storagePath = `${auth.ctx.user.id}/${crypto.randomUUID()}.${validated.ext}`;
    const serviceClient = createServiceRoleClient();
    const { error: uploadError } = await serviceClient.storage
      .from(BRANDING_ASSETS_BUCKET)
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

    const { data: urlData } = serviceClient.storage
      .from(BRANDING_ASSETS_BUCKET)
      .getPublicUrl(storagePath);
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
      await serviceClient.storage.from(BRANDING_ASSETS_BUCKET).remove([storagePath]).catch(() => {});
      logger.error('Failed to persist uploaded logo URL', {
        route: 'POST /api/settings/logo',
        userId: auth.ctx.user.id,
        settingsError: settingsError?.message ?? null,
        profileError: profileError?.message ?? null,
      });
      return jsonError('Failed to save logo URL', 500);
    }

    if (previousLogoPath && previousLogoPath !== storagePath) {
      await serviceClient.storage
        .from(BRANDING_ASSETS_BUCKET)
        .remove([previousLogoPath])
        .catch(() => {});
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
