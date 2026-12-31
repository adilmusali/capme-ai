import { Inngest, eventType, staticSchema } from 'inngest';

export interface UploadCreatedEventData {
  uploadId: string;
  eventId: string;
}

export interface UploadDeletedEventData {
  uploadId: string;
  eventId: string;
  rekognitionFaceIds: string[];
}

export interface FacesReindexRequestedEventData {
  eventId?: string;
  includeFailed?: boolean;
}

export interface PreviewsRegenerateRequestedEventData {
  eventId?: string;
  organizerId?: string;
  onlyPendingOrFailed?: boolean;
}

export interface ClaimPaidEventData {
  claimId: string;
  eventId: string;
}

export const uploadCreatedEvent = eventType('capme/upload.created', {
  schema: staticSchema<UploadCreatedEventData & Record<string, unknown>>(),
});

export const uploadDeletedEvent = eventType('capme/upload.deleted', {
  schema: staticSchema<UploadDeletedEventData & Record<string, unknown>>(),
});

export const facesReindexRequestedEvent = eventType('capme/faces.reindex.requested', {
  schema: staticSchema<FacesReindexRequestedEventData & Record<string, unknown>>(),
});

export const previewsRegenerateRequestedEvent = eventType('capme/previews.regenerate.requested', {
  schema: staticSchema<PreviewsRegenerateRequestedEventData & Record<string, unknown>>(),
});

export const claimPaidEvent = eventType('capme/claim.paid', {
  schema: staticSchema<ClaimPaidEventData & Record<string, unknown>>(),
});

const useLocalInngestDev =
  process.env.INNGEST_DEV === '1' ||
  process.env.INNGEST_DEV === 'true' ||
  (process.env.NODE_ENV === 'development' &&
    !process.env.INNGEST_SIGNING_KEY &&
    !process.env.INNGEST_EVENT_KEY);

/**
 * Shared Inngest client used by API routes to enqueue events and by
 * /api/inngest to serve durable background functions.
 */
export const inngest = new Inngest({
  id: 'capme-ai',
  ...(useLocalInngestDev ? { isDev: true } : {}),
});
