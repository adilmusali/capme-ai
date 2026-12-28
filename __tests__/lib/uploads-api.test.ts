import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase';
import {
  EVENT_UPLOADS_BUCKET,
  extractStorageObjectPath,
  insertUploadInSupabase,
  mapRowToMediaFile,
} from '@/lib/uploads-api';

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const UPLOAD_ID = '22222222-2222-4222-8222-222222222222';

describe('uploads-api helpers', () => {
  describe('extractStorageObjectPath', () => {
    it('extracts keys from public and signed event-uploads URLs', () => {
      const publicUrl = `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/photo.jpg`;
      expect(extractStorageObjectPath(publicUrl)).toBe(`${EVENT_ID}/photo.jpg`);

      const signedUrl = `https://project.supabase.co/storage/v1/object/sign/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/my%20photo.jpg?token=abc`;
      expect(extractStorageObjectPath(signedUrl)).toBe(`${EVENT_ID}/my photo.jpg`);
    });

    it('rejects empty, unrelated, malformed, and path-traversal URLs', () => {
      expect(extractStorageObjectPath('')).toBeNull();
      expect(extractStorageObjectPath('not-a-url')).toBeNull();
      expect(extractStorageObjectPath('https://cdn.example.com/other-bucket/a.jpg')).toBeNull();
      expect(
        extractStorageObjectPath(
          `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/../secret.txt`
        )
      ).toBeNull();
      expect(
        extractStorageObjectPath(
          `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/%2e%2e%2fsecret.txt`
        )
      ).toBeNull();
      expect(
        extractStorageObjectPath(
          `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}//double.jpg`
        )
      ).toBeNull();
      expect(
        extractStorageObjectPath(
          `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/%E0%A4%A.jpg`
        )
      ).toBeNull();
    });
  });

  describe('mapRowToMediaFile', () => {
    it('maps face counts and valid indexing_status without exposing uploader_email', () => {
      const media = mapRowToMediaFile(
        {
          id: UPLOAD_ID,
          event_id: EVENT_ID,
          file_url: `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/photo.jpg`,
          file_type: 'image',
          faces_detected: ['face-1', 'face-2'],
          uploader_name: 'Maya',
          indexing_status: 'indexed',
          created_at: '2026-12-28T10:00:00Z',
        },
        'Winter Gala'
      );

      expect(media).toEqual({
        id: UPLOAD_ID,
        filename: 'photo.jpg',
        eventId: EVENT_ID,
        eventName: 'Winter Gala',
        type: 'image',
        url: `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/photo.jpg`,
        uploadDate: '2026-12-28T10:00:00Z',
        facesDetected: 2,
        size: '',
        uploader: 'Maya',
        indexingStatus: 'indexed',
      });
    });

    it('normalizes video type and omits invalid or missing indexing_status values', () => {
      const media = mapRowToMediaFile({
        id: UPLOAD_ID,
        event_id: EVENT_ID,
        file_url: `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${EVENT_ID}/clip.mp4`,
        file_type: 'video/mp4',
        faces_detected: [],
        uploader_name: null,
        indexing_status: 'unknown-status',
        created_at: '2026-12-28T10:00:00Z',
      });

      expect(media.type).toBe('video');
      expect(media.indexingStatus).toBeUndefined();
      expect(media.uploader).toBeUndefined();
    });
  });

  describe('insertUploadInSupabase', () => {
    function createMockClient() {
      const capturedInserts: Array<Record<string, unknown>> = [];
      const uploadMock = jest.fn().mockResolvedValue({ error: null });
      const removeMock = jest.fn().mockResolvedValue({ error: null });
      const getPublicUrlMock = jest.fn((path: string) => ({
        data: {
          publicUrl: `https://project.supabase.co/storage/v1/object/public/${EVENT_UPLOADS_BUCKET}/${path}`,
        },
      }));

      const client = {
        storage: {
          from: jest.fn(() => ({
            upload: uploadMock,
            getPublicUrl: getPublicUrlMock,
            remove: removeMock,
          })),
        },
        from: jest.fn(() => ({
          insert: jest.fn((row: Record<string, unknown>) => {
            capturedInserts.push(row);
            return {
              select: jest.fn(() => ({
                single: jest.fn().mockResolvedValue({
                  data: {
                    id: UPLOAD_ID,
                    event_id: row.event_id,
                    file_url: row.file_url,
                    file_type: row.file_type,
                    faces_detected: [],
                    uploader_name: row.uploader_name,
                    indexing_status: row.indexing_status,
                    created_at: '2026-12-28T10:00:00Z',
                  },
                  error: null,
                }),
              })),
            };
          }),
        })),
      } as unknown as SupabaseClient<Database>;

      return { client, capturedInserts };
    }

    it('sets initial indexing_status to pending for images and skipped for videos', async () => {
      const { client, capturedInserts } = createMockClient();

      const imageResult = await insertUploadInSupabase(
        {
          eventId: EVENT_ID,
          file: new Uint8Array([0xff, 0xd8, 0xff]),
          mimeType: 'image/jpeg',
          ext: 'jpg',
          uploaderName: 'Alex',
        },
        client
      );
      const videoResult = await insertUploadInSupabase(
        {
          eventId: EVENT_ID,
          file: new Uint8Array([0x00, 0x00, 0x00, 0x18]),
          mimeType: 'video/mp4',
          ext: 'mp4',
        },
        client
      );

      expect(capturedInserts[0]?.indexing_status).toBe('pending');
      expect(capturedInserts[1]?.indexing_status).toBe('skipped');
      expect(imageResult.ok && imageResult.media.indexingStatus).toBe('pending');
      expect(videoResult.ok && videoResult.media.indexingStatus).toBe('skipped');
    });
  });
});
