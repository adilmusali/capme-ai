import type { SupabaseClient } from '@supabase/supabase-js';
import type { MediaFile } from '@/lib/types';
import type { Database } from '@/lib/supabase';

const BUCKET_ID = 'event-uploads';

/** Row from public.uploads table */
type UploadRow = Database['public']['Tables']['uploads']['Row'];

/** Normalize file_type from DB to MediaFile type */
function toMediaType(fileType: string | null | undefined): 'image' | 'video' {
  const t = (fileType ?? '').toLowerCase();
  if (t === 'video' || t.startsWith('video/')) return 'video';
  return 'image';
}

/** Get filename from storage URL (path or full URL). */
function filenameFromUrl(fileUrl: string): string {
  try {
    const path = fileUrl.includes('/storage/') ? new URL(fileUrl).pathname.split('/').pop() ?? fileUrl : fileUrl;
    return path || 'file';
  } catch {
    return 'file';
  }
}

/**
 * Map a Supabase uploads row to the app MediaFile type.
 * eventName can be passed when not joining events table.
 */
export function mapRowToMediaFile(row: UploadRow, eventName?: string | null): MediaFile {
  const url = row.file_url || '';
  const filename = filenameFromUrl(url);
  const facesDetected = Array.isArray(row.faces_detected) ? row.faces_detected.length : 0;
  return {
    id: row.id,
    filename,
    eventId: row.event_id,
    eventName: eventName ?? '',
    type: toMediaType(row.file_type),
    url,
    uploadDate: row.created_at ?? '',
    facesDetected,
    size: '', // DB has no size column; optional for display
    uploader: row.uploader_name ?? undefined,
  };
}

/** Payload for inserting one upload: file bytes + metadata. */
export interface InsertUploadPayload {
  eventId: string;
  /** File bytes (Buffer or Uint8Array). */
  file: Buffer | Uint8Array;
  /** MIME type, e.g. image/jpeg, video/mp4. */
  mimeType: string;
  /** Original filename (used to derive extension). */
  filename: string;
  uploaderName?: string | null;
  uploaderEmail?: string | null;
}

/**
 * Upload file to Storage and insert a row into public.uploads.
 * Uses the provided client (must be service role for Storage + RLS bypass on uploads).
 * Returns the created MediaFile or null on error.
 */
export async function insertUploadInSupabase(
  payload: InsertUploadPayload,
  client: SupabaseClient<Database>
): Promise<MediaFile | null> {
  const ext = payload.filename.split('.').pop()?.toLowerCase() || 'bin';
  const uploadId = crypto.randomUUID();
  const path = `${payload.eventId}/${uploadId}.${ext}`;
  const fileType = payload.mimeType.startsWith('video/') ? 'video' : 'image';

  const { error: uploadError } = await client.storage
    .from(BUCKET_ID)
    .upload(path, payload.file, {
      contentType: payload.mimeType,
      upsert: false,
    });

  if (uploadError) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase storage upload error:', uploadError.message);
    }
    return null;
  }

  const { data: urlData } = client.storage.from(BUCKET_ID).getPublicUrl(path);
  const fileUrl = urlData.publicUrl;

  const insertRow = {
    event_id: payload.eventId,
    file_url: fileUrl,
    file_type: fileType,
    faces_detected: [] as string[],
    uploader_name: payload.uploaderName ?? null,
    uploader_email: payload.uploaderEmail ?? null,
  };

  const { data: row, error: insertError } = await (client as any)
    .from('uploads')
    .insert(insertRow)
    .select()
    .single();

  if (insertError || !row) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase uploads insert error:', insertError?.message);
    }
    return null;
  }

  return mapRowToMediaFile(row as UploadRow);
}

/**
 * Fetch all uploads for one event, with event name.
 * Pass a client that has permission to read uploads (e.g. organizer's server client or service role).
 */
export async function fetchUploadsByEventId(
  eventId: string,
  client: SupabaseClient<Database>
): Promise<MediaFile[]> {
  const { data: rows, error } = await (client as any)
    .from('uploads')
    .select(`
      id,
      event_id,
      file_url,
      file_type,
      faces_detected,
      uploader_name,
      uploader_email,
      created_at,
      events ( name )
    `)
    .eq('event_id', eventId)
    .order('created_at', { ascending: false });

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchUploadsByEventId error:', error.message);
    }
    return [];
  }

  return (rows ?? []).map((r: any) => {
    const eventName = r.events?.name ?? null;
    const { events: _, ...row } = r;
    return mapRowToMediaFile(row as UploadRow, eventName);
  });
}

/**
 * Fetch uploads for multiple events (e.g. organizer's or admin list).
 * Joins events to include event name. Pass a client with read permission.
 */
export async function fetchUploadsForEventIds(
  eventIds: string[],
  client: SupabaseClient<Database>
): Promise<MediaFile[]> {
  if (eventIds.length === 0) return [];

  const { data: rows, error } = await (client as any)
    .from('uploads')
    .select(`
      id,
      event_id,
      file_url,
      file_type,
      faces_detected,
      uploader_name,
      uploader_email,
      created_at,
      events ( name )
    `)
    .in('event_id', eventIds)
    .order('created_at', { ascending: false });

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchUploadsForEventIds error:', error.message);
    }
    return [];
  }

  return (rows ?? []).map((r: any) => {
    const eventName = r.events?.name ?? null;
    const { events: _, ...row } = r;
    return mapRowToMediaFile(row as UploadRow, eventName);
  });
}
