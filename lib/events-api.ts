import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase, type Database, type PublicEventRpcRow } from '@/lib/supabase';
import { logger } from '@/lib/logger';
import type { Event, PublicEvent } from '@/lib/types';

const EVENT_STATUSES = ['active', 'completed', 'draft'] as const;
type EventStatus = (typeof EVENT_STATUSES)[number];

function toEventStatus(s: string | null | undefined): Event['status'] {
  return EVENT_STATUSES.includes(s as EventStatus) ? (s as Event['status']) : 'active';
}

function toPublicEventStatus(s: string | null | undefined): PublicEvent['status'] {
  return s === 'completed' ? 'completed' : 'active';
}

/** Columns selected from the events_with_aggregates view (never contains passcode hashes). */
const EVENT_WITH_AGGREGATES_SELECT =
  'id, name, date, status, qr_code_url, uploads_count, claims_count, revenue, organizer_id, qr_scans_count, budget, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_required' as const;

const EVENT_TABLE_SELECT =
  'id, name, date, status, qr_code_url, organizer_id, budget, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_required' as const;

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
  upload_passcode_required?: boolean | null;
};

function mapUploadPolicyFields(row: EventRow): Pick<
  Event,
  'uploadExpiresAt' | 'uploadMaxFilesTotal' | 'uploadLinksEnabled' | 'uploadPasscodeRequired'
> {
  return {
    uploadExpiresAt: row.upload_expires_at ?? null,
    uploadMaxFilesTotal:
      typeof row.upload_max_files_total === 'number' && Number.isFinite(row.upload_max_files_total)
        ? row.upload_max_files_total
        : null,
    uploadLinksEnabled: row.upload_links_enabled !== false,
    uploadPasscodeRequired: row.upload_passcode_required === true,
  };
}

/** Converts a full database event row or view row into the internal Event shape. */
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

/** Converts a guest-safe RPC row into a PublicEvent without exposing private or financial fields. */
function mapRowToPublicEvent(row: PublicEventRpcRow): PublicEvent {
  return {
    id: row.id,
    name: row.name,
    date: row.date,
    status: toPublicEventStatus(row.status),
    uploads: typeof row.uploads_count === 'number' ? row.uploads_count : 0,
    qrCode: row.qr_code_url || '',
    uploadExpiresAt: row.upload_expires_at ?? null,
    uploadMaxFilesTotal:
      typeof row.upload_max_files_total === 'number' && Number.isFinite(row.upload_max_files_total)
        ? row.upload_max_files_total
        : null,
    uploadLinksEnabled: row.upload_links_enabled !== false,
    uploadPasscodeRequired: row.upload_passcode_required === true,
  };
}

function clampPagination(limit?: number, offset?: number): { limit: number; offset: number } {
  const safeLimit =
    typeof limit === 'number' && Number.isFinite(limit)
      ? Math.min(Math.max(Math.floor(limit), 1), 200)
      : 100;
  const safeOffset =
    typeof offset === 'number' && Number.isFinite(offset)
      ? Math.max(Math.floor(offset), 0)
      : 0;
  return { limit: safeLimit, offset: safeOffset };
}

/**
 * Fetches guest-safe public events (active and completed only, no drafts or financials).
 */
export async function fetchPublicEvents(
  options: { limit?: number; offset?: number } = {},
  client?: SupabaseClient<Database>
): Promise<PublicEvent[]> {
  const db = client ?? supabase;
  const { limit, offset } = clampPagination(options.limit, options.offset);

  const { data, error } = await db.rpc('get_public_events', {
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase get_public_events error', { error: error.message });
    }
    return [];
  }

  return (data ?? []).map(mapRowToPublicEvent);
}

/**
 * Fetches one guest-safe public event by ID. Returns null for drafts or missing events.
 */
export async function fetchPublicEventById(
  id: string,
  client?: SupabaseClient<Database>
): Promise<PublicEvent | null> {
  const db = client ?? supabase;
  const { data, error } = await db.rpc('get_public_event', {
    p_event_id: id,
  });

  if (error || !data || data.length === 0) {
    return null;
  }

  return mapRowToPublicEvent(data[0]);
}

/**
 * Fetches all events with aggregates for authenticated admins (paginated).
 */
export async function fetchAllEventsForAdmin(
  client: SupabaseClient<Database>,
  options: { limit?: number; offset?: number } = {}
): Promise<Event[]> {
  const { limit, offset } = clampPagination(options.limit, options.offset);
  const { data, error } = await client
    .from('events_with_aggregates')
    .select(EVENT_WITH_AGGREGATES_SELECT)
    .order('date', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchAllEventsForAdmin error', { error: error.message });
    }
    return fetchEventsFromEventsTable(client, { limit, offset });
  }

  return (data ?? []).map(mapRowToEvent);
}

/** Fallback query on the base events table when the aggregates view is unavailable. */
async function fetchEventsFromEventsTable(
  client: SupabaseClient<Database>,
  options: { limit: number; offset: number }
): Promise<Event[]> {
  const { data, error } = await client
    .from('events')
    .select(EVENT_TABLE_SELECT)
    .order('date', { ascending: false })
    .range(options.offset, options.offset + options.limit - 1);

  if (error) return [];
  return (data ?? []).map(mapRowToEvent);
}

/**
 * Fetches a single event with aggregates using the caller's Supabase client (respects RLS).
 */
export async function fetchEventFromSupabase(
  id: string,
  client?: SupabaseClient<Database>
): Promise<Event | null> {
  const db = client ?? supabase;
  const { data, error } = await db
    .from('events_with_aggregates')
    .select(EVENT_WITH_AGGREGATES_SELECT)
    .eq('id', id)
    .maybeSingle();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchEvent error', { error: error.message });
    }
    return fetchEventFromEventsTable(id, db);
  }

  return data ? mapRowToEvent(data) : null;
}

async function fetchEventFromEventsTable(
  id: string,
  client: SupabaseClient<Database>
): Promise<Event | null> {
  const { data, error } = await client
    .from('events')
    .select(EVENT_TABLE_SELECT)
    .eq('id', id)
    .maybeSingle();

  if (error || !data) return null;
  return mapRowToEvent(data);
}

/**
 * Inserts a new event owned by the given organizer.
 */
export async function insertEventIntoSupabase(
  payload: { name: string; date: string; status?: string; organizerId?: string | null; budget?: number | null },
  client?: SupabaseClient<Database>
): Promise<Event | null> {
  const db = client ?? supabase;
  const insertRow: Database['public']['Tables']['events']['Insert'] = {
    name: payload.name.trim(),
    date: payload.date,
    status: payload.status ?? 'active',
    qr_code_url: '',
    organizer_id: payload.organizerId ?? null,
    budget: payload.budget ?? null,
  };
  const { data, error } = await db
    .from('events')
    .insert(insertRow)
    .select(EVENT_TABLE_SELECT)
    .single();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase insertEvent error', { error: error.message });
    }
    return null;
  }
  return data ? mapRowToEvent(data) : null;
}

/**
 * Fetches events owned by one organizer (paginated).
 */
export async function fetchEventsByOrganizerId(
  organizerId: string,
  client?: SupabaseClient<Database>,
  options: { limit?: number; offset?: number } = {}
): Promise<Event[]> {
  const db = client ?? supabase;
  const { limit, offset } = clampPagination(options.limit, options.offset);

  const { data, error } = await db
    .from('events_with_aggregates')
    .select(EVENT_WITH_AGGREGATES_SELECT)
    .eq('organizer_id', organizerId)
    .order('date', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase fetchEventsByOrganizerId error', { error: error.message });
    }
    return fetchEventsByOrganizerIdFromTable(organizerId, db, { limit, offset });
  }

  return (data ?? []).map(mapRowToEvent);
}

async function fetchEventsByOrganizerIdFromTable(
  organizerId: string,
  client: SupabaseClient<Database>,
  options: { limit: number; offset: number }
): Promise<Event[]> {
  const { data, error } = await client
    .from('events')
    .select(EVENT_TABLE_SELECT)
    .eq('organizer_id', organizerId)
    .order('date', { ascending: false })
    .range(options.offset, options.offset + options.limit - 1);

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
};

/**
 * Updates an event's editable columns through the caller's Supabase client (respects RLS).
 * Passcode hashes are managed separately via setEventUploadPasscodeHash().
 */
export async function updateEventInSupabase(
  id: string,
  payload: UpdateEventPayload,
  client: SupabaseClient<Database>
): Promise<Event | null> {
  const updates: Database['public']['Tables']['events']['Update'] = {};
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

  if (Object.keys(updates).length === 0) {
    return fetchEventFromSupabase(id, client);
  }

  const { data, error } = await client
    .from('events')
    .update(updates)
    .eq('id', id)
    .select(EVENT_TABLE_SELECT)
    .maybeSingle();

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase updateEvent error', { error: error.message });
    }
    return null;
  }
  return data ? mapRowToEvent(data) : null;
}

/**
 * Saves or removes an event's hashed upload passcode in the private event_upload_secrets table.
 * Requires a service-role client; a database trigger keeps events.upload_passcode_required in sync.
 */
export async function setEventUploadPasscodeHash(
  eventId: string,
  passcodeHash: string | null,
  serviceClient: SupabaseClient<Database>
): Promise<boolean> {
  if (passcodeHash === null) {
    const { error } = await serviceClient
      .from('event_upload_secrets')
      .delete()
      .eq('event_id', eventId);
    if (error) {
      if (process.env.NODE_ENV === 'development') {
        logger.warn('Supabase delete event upload secret error', { error: error.message });
      }
      return false;
    }
    return true;
  }

  const { error } = await serviceClient
    .from('event_upload_secrets')
    .upsert(
      {
        event_id: eventId,
        passcode_hash: passcodeHash,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'event_id' }
    );

  if (error) {
    if (process.env.NODE_ENV === 'development') {
      logger.warn('Supabase upsert event upload secret error', { error: error.message });
    }
    return false;
  }
  return true;
}

/** Server-only context used to check upload rules before accepting guest files. */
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
 * Loads event upload counts, policy settings, and the private passcode hash (service role only).
 */
export async function fetchGuestUploadPolicyContext(
  eventId: string,
  serviceClient: SupabaseClient<Database>
): Promise<GuestUploadPolicyContext> {
  const [aggRes, secretRes] = await Promise.all([
    serviceClient
      .from('events_with_aggregates')
      .select(
        'uploads_count, upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_required'
      )
      .eq('id', eventId)
      .maybeSingle(),
    serviceClient
      .from('event_upload_secrets')
      .select('passcode_hash')
      .eq('event_id', eventId)
      .maybeSingle(),
  ]);

  const hash = secretRes.data?.passcode_hash ?? null;

  if (aggRes.error || !aggRes.data) {
    const { data: ev, error: evError } = await serviceClient
      .from('events')
      .select(
        'upload_expires_at, upload_max_files_total, upload_links_enabled, upload_passcode_required'
      )
      .eq('id', eventId)
      .maybeSingle();

    if (evError || !ev) {
      return { found: false };
    }

    const { count, error: countError } = await serviceClient
      .from('uploads')
      .select('*', { count: 'exact', head: true })
      .eq('event_id', eventId);

    const currentUploadCount = !countError && typeof count === 'number' ? count : 0;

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
      uploadPasscodeRequired: ev.upload_passcode_required === true || !!hash,
      uploadPasscodeHash: hash,
    };
  }

  return {
    found: true,
    currentUploadCount: typeof aggRes.data.uploads_count === 'number' ? aggRes.data.uploads_count : 0,
    uploadLinksEnabled: aggRes.data.upload_links_enabled !== false,
    uploadExpiresAt: aggRes.data.upload_expires_at ?? null,
    uploadMaxFilesTotal:
      typeof aggRes.data.upload_max_files_total === 'number' &&
      Number.isFinite(aggRes.data.upload_max_files_total)
        ? aggRes.data.upload_max_files_total
        : null,
    uploadPasscodeRequired: aggRes.data.upload_passcode_required === true || !!hash,
    uploadPasscodeHash: hash,
  };
}
