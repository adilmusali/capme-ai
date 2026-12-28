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

export const uploadCreatedEvent = eventType('capme/upload.created', {
  schema: staticSchema<UploadCreatedEventData & Record<string, unknown>>(),
});

export const uploadDeletedEvent = eventType('capme/upload.deleted', {
  schema: staticSchema<UploadDeletedEventData & Record<string, unknown>>(),
});

export const facesReindexRequestedEvent = eventType('capme/faces.reindex.requested', {
  schema: staticSchema<FacesReindexRequestedEventData & Record<string, unknown>>(),
});

/**
 * Shared Inngest client used by API routes to enqueue events and by
 * /api/inngest to serve durable background functions.
 */
export const inngest = new Inngest({
  id: 'capme-ai',
});
