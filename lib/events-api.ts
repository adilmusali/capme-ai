import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Event } from '@/lib/types';
import type { Database } from '@/lib/supabase';

const EVENT_STATUSES = ['active', 'completed', 'draft'] as const;
type EventStatus = (typeof EVENT_STATUSES)[number];
function toEventStatus(s: string | null | undefined): Event['status'] {
  return EVENT_STATUSES.includes(s as EventStatus) ? (s as Event['status']) : 'active';
}

/** Columns for events_with_aggregates (no passcode hash). */
const EVENT_WITH_AGGREGATES_SELECT =
  'id, name, date, status, qr_code_url, uploads_count, claims_count, revenue, organizer_id, qr_scans_count, budget, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_required' as const;

/**
 * events table row shape for selects. `upload_passcode_hash` is only used to derive
 * uploadPasscodeRequired and must never be returned on the public Event type.
 */
type EventRow = {
  id: string;
  name: string;
  date: string;
  status?: string | null;
  qr_code_url: string;
  uploads_count?: number;
  claims_count?: number;
  revenue?: number;
  organizer_id?: string | null;
  qr_scans_count?: number;
  budget?: number | null;
  upload_expires_at?: string | null;
  upload_max_files_total?: number | null;
  upload_links_enabled?: boolean | null;
  /** Present only on events table rows; never expose to clients. */
  upload_passcode_required?: boolean | null;
  upload_passcode_hash?: string | null;
};

function mapUploadPolicyFields(row: EventRow): Pick<
  Event,
  'uploadExpiresAt' | 'uploadMaxFilesTotal' | 'uploadLinksEnabled' | 'uploadPasscodeRequired'
> {
  const passcodeRequired =
    typeof row.upload_passcode_required === 'boolean'
      ? row.upload_passcode_required
      : !!(row.upload_passcode_hash && row.upload_passcode_hash.length > 0);
  return {
    uploadExpiresAt: row.upload_expires_at ?? null,
    uploadMaxFilesTotal:
      typeof row.upload_max_files_total === 'number' && Number.isFinite(row.upload_max_files_total)
        ? row.upload_max_files_total
        : null,
    uploadLinksEnabled: row.upload_links_enabled !== false,
    uploadPasscodeRequired: passcodeRequired,
  };
}

/**
 * Map Supabase event row (or events_with_aggregates view row) to app Event type.
 * Uses aggregates when present (view); otherwise 0.
 */
function mapRowToEvent(row: EventRow): Event {
  return {
    id: row.id,
    name: row.name,
    date: row.date,
    status: toEventStatus(row.status),
    uploads: typeof row.uploads_count === 'number' ? row.uploads_count : 0,
    claims: typeof row.claims_count === 'number' ? row.claims_count : 0,
    revenue: typeof row.revenue === 'number' ? Number(row.revenue) : 0,
    qrCode: row.qr_code_url || '',
    organizerId: row.organizer_id ?? undefined,
    qrScans: typeof row.qr_scans_count === 'number' ? row.qr_scans_count : 0,
    budget: row.budget != null ? Number(row.budget) : undefined,
    ...mapUploadPolicyFields(row),
  };
}

/**
 * Fetch all events from Supabase with aggregates (uploads, claims, revenue).
 * Uses events_with_aggregates view when available; falls back to events table with zeros.
 */
export async function fetchEventsFromSupabase(): Promise<Event[]> {
  const { data, error } = await (supabase as any)
    .from('events_with_aggregates')
    .select(EVENT_WITH_AGGREGATES_SELECT)
    .order('date', { ascending: false });

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchEvents (view) error:', error.message);
    }
    const fallback = await fetchEventsFromEventsTable();
    return fallback;
  }

  return (data ?? []).map(mapRowToEvent);
}

/** Fallback: fetch from events table only (no aggregates). */
async function fetchEventsFromEventsTable(): Promise<Event[]> {
  const { data, error } = await supabase
    .from('events')
    .select(
      'id, name, date, status, qr_code_url, organizer_id, budget, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_hash'
    )
    .order('date', { ascending: false });

  if (error) return [];
  return (data ?? []).map(mapRowToEvent);
}

/**
 * Fetch a single event by id from Supabase with aggregates.
 * Uses events_with_aggregates view when available; falls back to events table with zeros.
 */
export async function fetchEventFromSupabase(id: string): Promise<Event | null> {
  const { data, error } = await (supabase as any)
    .from('events_with_aggregates')
    .select(EVENT_WITH_AGGREGATES_SELECT)
    .eq('id', id)
    .single();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchEvent (view) error:', error.message);
    }
    return fetchEventFromEventsTable(id);
  }

  return data ? mapRowToEvent(data) : null;
}

/** Fallback: fetch single event from events table (no aggregates). */
async function fetchEventFromEventsTable(id: string): Promise<Event | null> {
  const { data, error } = await supabase
    .from('events')
    .select(
      'id, name, date, status, qr_code_url, organizer_id, budget, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_hash'
    )
    .eq('id', id)
    .single();

  if (error || !data) return null;
  return mapRowToEvent(data);
}

/**
 * Insert a new event into Supabase. id and qr_code_url are set by DB/defaults.
 * Pass organizerId so RLS allows insert and the event is owned by that user.
 * Returns the created event or null on error.
 */
export async function insertEventIntoSupabase(
  payload: { name: string; date: string; status?: string; organizerId?: string | null; budget?: number | null },
  client?: SupabaseClient<Database>
): Promise<Event | null> {
  const db = client ?? supabase;
  const insertRow = {
    name: payload.name.trim(),
    date: payload.date,
    status: payload.status ?? 'active',
    qr_code_url: '',
    organizer_id: payload.organizerId ?? null,
    budget: payload.budget ?? null,
  };
  const { data, error } = await (db as any)
    .from('events')
    .insert(insertRow)
    .select(
      'id, name, date, status, qr_code_url, organizer_id, budget, upload_expires_at, upload_max_files_total, upload_links_enabled'
    )
    .single();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase insertEvent error:', error.message);
    }
    return null;
  }
  return data ? mapRowToEvent(data) : null;
}

/**
 * Fetch events for one organizer (their own events only).
 * Uses events_with_aggregates when available; falls back to events table with zeros.
 */
export async function fetchEventsByOrganizerId(
  organizerId: string,
  client?: SupabaseClient<Database>
): Promise<Event[]> {
  const db = client ?? supabase;
  const { data, error } = await (db as any)
    .from('events_with_aggregates')
    .select(EVENT_WITH_AGGREGATES_SELECT)
    .eq('organizer_id', organizerId)
    .order('date', { ascending: false });

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase fetchEventsByOrganizerId (view) error:', error.message);
    }
    return fetchEventsByOrganizerIdFromTable(organizerId, db);
  }

  return (data ?? []).map(mapRowToEvent);
}

async function fetchEventsByOrganizerIdFromTable(
  organizerId: string,
  client: SupabaseClient<Database>
): Promise<Event[]> {
  const { data, error } = await (client as any)
    .from('events')
    .select(
      'id, name, date, status, qr_code_url, organizer_id, budget, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_hash'
    )
    .eq('organizer_id', organizerId)
    .order('date', { ascending: false });

  if (error) return [];
  return (data ?? []).map(mapRowToEvent);
}

export type UpdateEventPayload = {
  name?: string;
  date?: string;
  status?: string;
  budget?: number | null;
  uploadLinksEnabled?: boolean;
  uploadExpiresAt?: string | null;
  uploadMaxFilesTotal?: number | null;
  /** Set only from API route after hashing; null clears passcode. */
  uploadPasscodeHash?: string | null;
};

/**
 * Update an event by id. Only provided fields are updated.
 * Uses the given client for auth; returns updated event or null.
 */
export async function updateEventInSupabase(
  id: string,
  payload: UpdateEventPayload,
  client?: SupabaseClient<Database>
): Promise<Event | null> {
  const db = client ?? supabase;
  const updates: Record<string, unknown> = {};
  if (payload.name !== undefined) updates.name = payload.name.trim();
  if (payload.date !== undefined) updates.date = payload.date;
  if (payload.status !== undefined) updates.status = payload.status;
  if (payload.budget !== undefined) updates.budget = payload.budget;
  if (payload.uploadLinksEnabled !== undefined) {
    updates.upload_links_enabled = payload.uploadLinksEnabled;
  }
  if (payload.uploadExpiresAt !== undefined) {
    updates.upload_expires_at = payload.uploadExpiresAt;
  }
  if (payload.uploadMaxFilesTotal !== undefined) {
    updates.upload_max_files_total = payload.uploadMaxFilesTotal;
  }
  if (payload.uploadPasscodeHash !== undefined) {
    updates.upload_passcode_hash = payload.uploadPasscodeHash;
  }

  if (Object.keys(updates).length === 0) return fetchEventFromSupabase(id);

  const { data, error } = await (db as any)
    .from('events')
    .update(updates)
    .eq('id', id)
    .select(
      'id, name, date, status, qr_code_url, organizer_id, budget, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_hash'
    )
    .maybeSingle();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Supabase updateEvent error:', error.message);
    }
    return null;
  }
  return data ? mapRowToEvent(data) : null;
}

/** Server-only: upload count, policy flags, and passcode hash for guest POST /uploads. */
export type GuestUploadPolicyContext =
  | {
      found: true;
      currentUploadCount: number;
      uploadLinksEnabled: boolean;
      uploadExpiresAt: string | null;
      uploadMaxFilesTotal: number | null;
      uploadPasscodeRequired: boolean;
      uploadPasscodeHash: string | null;
    }
  | { found: false };

/**
 * Load data required to run `evaluateUploadPolicy` (service role recommended).
 * Uses `events_with_aggregates` for counts; reads `upload_passcode_hash` from `events`.
 */
export async function fetchGuestUploadPolicyContext(
  eventId: string,
  client: SupabaseClient<Database>
): Promise<GuestUploadPolicyContext> {
  const { data: agg, error: aggError } = await (client as any)
    .from('events_with_aggregates')
    .select(
      'uploads_count, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_required'
    )
    .eq('id', eventId)
    .maybeSingle();

  const { data: secretRow } = await (client as any)
    .from('events')
    .select('upload_passcode_hash')
    .eq('id', eventId)
    .maybeSingle();

  if (aggError || !agg) {
    const { data: ev, error: evError } = await (client as any)
      .from('events')
      .select(
        'upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_hash'
      )
      .eq('id', eventId)
      .maybeSingle();

    if (evError || !ev) {
      return { found: false };
    }

    const { count, error: countError } = await client
      .from('uploads')
      .select('*', { count: 'exact', head: true })
      .eq('event_id', eventId);

    const currentUploadCount = !countError && typeof count === 'number' ? count : 0;
    const hash = (ev.upload_passcode_hash as string | null | undefined) ?? null;
    const uploadPasscodeRequired = !!(hash && hash.length > 0);

    return {
      found: true,
      currentUploadCount,
      uploadLinksEnabled: ev.upload_links_enabled !== false,
      uploadExpiresAt: ev.upload_expires_at ?? null,
      uploadMaxFilesTotal:
        typeof ev.upload_max_files_total === 'number' &&
        Number.isFinite(ev.upload_max_files_total)
          ? ev.upload_max_files_total
          : null,
      uploadPasscodeRequired,
      uploadPasscodeHash: hash,
    };
  }

  const hash = (secretRow?.upload_passcode_hash as string | null | undefined) ?? null;

  return {
    found: true,
    currentUploadCount: typeof agg.uploads_count === 'number' ? agg.uploads_count : 0,
    uploadLinksEnabled: agg.upload_links_enabled !== false,
    uploadExpiresAt: agg.upload_expires_at ?? null,
    uploadMaxFilesTotal:
      typeof agg.upload_max_files_total === 'number' &&
      Number.isFinite(agg.upload_max_files_total)
        ? agg.upload_max_files_total
        : null,
    uploadPasscodeRequired: !!agg.upload_passcode_required,
    uploadPasscodeHash: hash,
  };
}
