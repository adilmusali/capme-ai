import { NextRequest, NextResponse } from 'next/server';
import { fetchEventFromSupabase } from '@/lib/events-api';
import {
  fetchUploadsByEventId,
  insertUploadInSupabase,
  type InsertUploadPayload,
} from '@/lib/uploads-api';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { jsonError } from '@/lib/api-response';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'video/mp4',
  'video/webm',
];

function isAllowedType(mime: string): boolean {
  return (
    ALLOWED_TYPES.includes(mime) ||
    mime.startsWith('image/') ||
    mime.startsWith('video/')
  );
}

/**
 * GET /api/events/[id]/uploads
 * List uploads for an event. Public (no auth). Validates that the event exists.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!id) {
    return jsonError('Event id required', 400);
  }

  try {
    const event = await fetchEventFromSupabase(id);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    const client = createServiceRoleClient();
    const uploads = await fetchUploadsByEventId(id, client);
    return NextResponse.json(uploads);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('GET /api/events/[id]/uploads error:', error);
    }
    return jsonError('Failed to fetch uploads', 500);
  }
}

/**
 * POST /api/events/[id]/uploads
 * Upload one or more files for an event. Multipart form: "files" (multiple), optional "uploaderName", "uploaderEmail".
 * Public (no auth) so guests can upload via upload link.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: eventId } = await params;
  if (!eventId) {
    return jsonError('Event id required', 400);
  }

  try {
    const event = await fetchEventFromSupabase(eventId);
    if (!event) {
      return jsonError('Event not found', 404);
    }

    const formData = await request.formData();
    const uploaderName = (formData.get('uploaderName') as string)?.trim() || null;
    const uploaderEmail = (formData.get('uploaderEmail') as string)?.trim() || null;

    const files: File[] = [];
    formData.forEach((value) => {
      if (value instanceof File && value.size > 0) files.push(value);
    });
    if (files.length === 0) {
      return jsonError('No files provided', 400);
    }

    for (const file of files) {
      if (!isAllowedType(file.type)) {
        return jsonError(
          `Invalid type for ${file.name}. Allowed: images and videos.`,
          400
        );
      }
      if (file.size > MAX_FILE_SIZE) {
        return jsonError(
          `${file.name} exceeds 50 MB limit.`,
          400
        );
      }
    }

    const client = createServiceRoleClient();
    const results: Awaited<ReturnType<typeof insertUploadInSupabase>>[] = [];

    for (const file of files) {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const payload: InsertUploadPayload = {
        eventId,
        file: buffer,
        mimeType: file.type || 'application/octet-stream',
        filename: file.name || 'file',
        uploaderName,
        uploaderEmail,
      };
      const created = await insertUploadInSupabase(payload, client);
      results.push(created);
    }

    const created = results.filter((r): r is NonNullable<typeof r> => r !== null);
    if (created.length === 0) {
      return jsonError('Upload failed', 500);
    }
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('POST /api/events/[id]/uploads error:', error);
    }
    return jsonError('Upload failed', 500);
  }
}
