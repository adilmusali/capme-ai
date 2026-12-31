import { NextRequest, NextResponse } from 'next/server';
import { fetchEventFromSupabase, fetchGuestUploadPolicyContext } from '@/lib/events-api';
import { fetchUploadsByEventId, insertUploadInSupabase } from '@/lib/uploads-api';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { requireRole } from '@/lib/api-auth';
import { enforceRateLimit } from '@/lib/rate-limit';
import {
  isValidUuid,
  validateMediaFileBytes,
  type AllowedMediaExt,
  type AllowedMediaMime,
} from '@/lib/upload-validation';
import {
  jsonError,
  jsonFromUploadPolicyResult,
  jsonUploadPolicyError,
} from '@/lib/api-response';
import { inngest, uploadCreatedEvent } from '@/lib/inngest/client';
import { logger } from '@/lib/logger';
import { evaluateUploadPolicy, UPLOAD_POLICY_MESSAGES } from '@/lib/upload-policy';
import { resolveEventWatermarkOptions } from '@/lib/watermark';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const MAX_FILES_PER_REQUEST = 25;
const MAX_INLINE_PREVIEW_FILES = 3;

/**
 * Lists uploads for a single event.
 * Restricted to active admins or the active organizer who owns the event (enforced via RLS).
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!isValidUuid(id)) {
    return jsonError('Invalid event id', 400);
  }

  try {
    const auth = await requireRole(['organizer', 'admin']);
    if ('response' in auth) {
      return auth.response;
    }

    const event = await fetchEventFromSupabase(id, auth.ctx.supabase);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    const isAdmin = auth.ctx.profile.role === 'admin';
    if (!isAdmin && event.organizerId !== auth.ctx.user.id) {
      return jsonError('Forbidden', 403);
    }

    const uploads = await fetchUploadsByEventId(id, auth.ctx.supabase);
    return NextResponse.json(uploads);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/events/[id]/uploads error:', error);
    }
    return jsonError('Failed to fetch uploads', 500);
  }
}

/**
 * Accepts guest photo/video uploads for an event.
 * Enforces rate limits, upload policies (enabled, expiry, max files, passcode),
 * and real file-header validation before saving to Storage.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: eventId } = await params;
  if (!isValidUuid(eventId)) {
    return jsonError('Invalid event id', 400);
  }

  const rateLimited = await enforceRateLimit(request, {
    bucket: 'guest-upload',
    limit: 30,
    windowMs: 60_000,
    keySuffix: eventId,
  });
  if (rateLimited) {
    return rateLimited;
  }

  try {
    const formData = await request.formData();
    const uploaderName = (formData.get('uploaderName') as string)?.trim().slice(0, 120) || null;
    const uploaderEmail = (formData.get('uploaderEmail') as string)?.trim().slice(0, 254) || null;
    const passcodeRaw = formData.get('passcode') ?? formData.get('uploadPasscode');
    const passcodePlain =
      typeof passcodeRaw === 'string'
        ? passcodeRaw
        : passcodeRaw != null
          ? String(passcodeRaw)
          : null;

    const files: File[] = [];
    formData.forEach((value) => {
      if (value instanceof File && value.size > 0) files.push(value);
    });
    if (files.length === 0) {
      return jsonError('No files provided', 400);
    }
    if (files.length > MAX_FILES_PER_REQUEST) {
      return jsonError(`Too many files in one request (max ${MAX_FILES_PER_REQUEST}).`, 400);
    }

    const serviceClient = createServiceRoleClient();
    const policyCtx = await fetchGuestUploadPolicyContext(eventId, serviceClient);
    if (!policyCtx.found) {
      return jsonError('Event not found', 404);
    }

    const passcodeRequired =
      policyCtx.uploadPasscodeRequired ||
      !!(policyCtx.uploadPasscodeHash && policyCtx.uploadPasscodeHash.length > 0);

    // Extra rate limit on passcode-protected events to prevent passcode guessing and bcrypt abuse
    if (passcodeRequired) {
      const passcodeRateLimited = await enforceRateLimit(request, {
        bucket: 'guest-upload-passcode',
        limit: 15,
        windowMs: 10 * 60_000,
        keySuffix: eventId,
      });
      if (passcodeRateLimited) {
        return passcodeRateLimited;
      }
    }

    const policyResult = await evaluateUploadPolicy({
      uploadLinksEnabled: policyCtx.uploadLinksEnabled,
      uploadExpiresAt: policyCtx.uploadExpiresAt,
      uploadMaxFilesTotal: policyCtx.uploadMaxFilesTotal,
      currentUploadCount: policyCtx.currentUploadCount,
      incomingFileCount: files.length,
      uploadPasscodeRequired: passcodeRequired,
      uploadPasscodeHash: policyCtx.uploadPasscodeHash,
      passcodePlain,
    });
    const policyResponse = jsonFromUploadPolicyResult(policyResult);
    if (policyResponse) {
      return policyResponse;
    }

    // Validate every file's size and real binary header before uploading anything to Storage
    const validatedFiles: Array<{
      buffer: Buffer;
      mimeType: AllowedMediaMime;
      ext: AllowedMediaExt;
    }> = [];

    for (const file of files) {
      if (file.size > MAX_FILE_SIZE) {
        return jsonError(`${file.name} exceeds the 50 MB limit.`, 400);
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const check = validateMediaFileBytes(buffer, file.type);
      if ('reason' in check) {
        return jsonError(`Invalid file ${file.name}: ${check.reason}`, 400);
      }

      validatedFiles.push({
        buffer,
        mimeType: check.mimeType,
        ext: check.ext,
      });
    }

    const hasImages = validatedFiles.some((item) => item.mimeType.startsWith('image/'));
    const generatePreviewInline = hasImages && validatedFiles.length <= MAX_INLINE_PREVIEW_FILES;
    const watermarkOptions = generatePreviewInline
      ? await resolveEventWatermarkOptions(eventId, serviceClient)
      : undefined;

    const created = [];
    const indexEvents = [];
    for (const item of validatedFiles) {
      const result = await insertUploadInSupabase(
        {
          eventId,
          file: item.buffer,
          mimeType: item.mimeType,
          ext: item.ext,
          uploaderName,
          uploaderEmail,
          generatePreviewInline,
          watermarkOptions,
        },
        serviceClient
      );

      if (!('media' in result)) {
        if (result.policyCode) {
          return jsonUploadPolicyError(
            result.policyCode,
            UPLOAD_POLICY_MESSAGES[result.policyCode]
          );
        }
        continue;
      }

      created.push(result.media);
      if (item.mimeType.startsWith('image/')) {
        indexEvents.push(
          uploadCreatedEvent.create({
            uploadId: result.media.id,
            eventId,
          })
        );
      }
    }

    if (created.length === 0) {
      return jsonError('Upload failed', 500);
    }

    if (indexEvents.length > 0) {
      try {
        await inngest.send(indexEvents);
      } catch (err) {
        logger.warn('Failed to enqueue face indexing events; uploads remain pending', {
          route: 'POST /api/events/[id]/uploads',
          eventId,
          count: indexEvents.length,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const sanitizedResponse = created.map((media) => ({
      id: media.id,
      filename: media.filename,
      eventId: media.eventId,
      type: media.type,
      uploadDate: media.uploadDate,
      size: media.size,
      ...(media.indexingStatus ? { indexingStatus: media.indexingStatus } : {}),
      ...(media.previewStatus ? { previewStatus: media.previewStatus } : {}),
    }));

    return NextResponse.json(sanitizedResponse, { status: 201 });
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('POST /api/events/[id]/uploads error:', error);
    }
    return jsonError('Upload failed', 500);
  }
}
