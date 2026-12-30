import { NextRequest } from 'next/server';
import { GET as publicEventGet } from '@/app/api/events/[id]/route';
import { POST as trackScanPost } from '@/app/api/events/[id]/track-scan/route';
import { POST as guestUploadPost } from '@/app/api/events/[id]/uploads/route';
import {
  fetchGuestUploadPolicyContext,
  fetchPublicEventById,
} from '@/lib/events-api';
import { insertUploadInSupabase } from '@/lib/uploads-api';
import { inngest } from '@/lib/inngest/client';
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server';
import { resetRateLimitStore } from '@/lib/rate-limit';

jest.mock('@/lib/inngest/client', () => ({
  inngest: { send: jest.fn().mockResolvedValue(undefined) },
  uploadCreatedEvent: {
    create: jest.fn((data: unknown) => ({ name: 'capme/upload.created', data })),
  },
}));

jest.mock('@/lib/events-api', () => ({
  fetchPublicEventById: jest.fn(),
  fetchGuestUploadPolicyContext: jest.fn(),
  fetchEventFromSupabase: jest.fn(),
  updateEventInSupabase: jest.fn(),
  setEventUploadPasscodeHash: jest.fn(),
}));

jest.mock('@/lib/uploads-api', () => ({
  fetchUploadsByEventId: jest.fn(),
  insertUploadInSupabase: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
  createServiceRoleClient: jest.fn(),
}));

const VALID_EVENT_ID = '550e8400-e29b-41d4-a716-446655440000';

// Minimal valid JPEG SOI + APP0 header bytes for magic-byte validation
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
// Minimal valid MP4 ftyp box bytes for magic-byte validation
const MP4_BYTES = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0x00, 0x00, 0x02, 0x00,
]);

describe('public event, QR scan, and guest upload routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRateLimitStore();
  });

  describe('GET /api/events/[id]', () => {
    it('rejects malformed UUIDs with 400 and returns 404 when not found', async () => {
      const badReq = new NextRequest('http://localhost:3000/api/events/not-a-uuid');
      const badRes = await publicEventGet(badReq, {
        params: Promise.resolve({ id: 'not-a-uuid' }),
      });
      expect(badRes.status).toBe(400);

      (fetchPublicEventById as jest.Mock).mockResolvedValue(null);
      const missingReq = new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}`);
      const missingRes = await publicEventGet(missingReq, {
        params: Promise.resolve({ id: VALID_EVENT_ID }),
      });
      expect(missingRes.status).toBe(404);
    });

    it('returns the public event DTO on success', async () => {
      (fetchPublicEventById as jest.Mock).mockResolvedValue({
        id: VALID_EVENT_ID,
        name: 'Launch Night',
        date: '2026-09-01',
        status: 'active',
        uploads: 3,
        qrCode: `/upload/${VALID_EVENT_ID}`,
        uploadExpiresAt: null,
        uploadMaxFilesTotal: 50,
        uploadLinksEnabled: true,
        uploadPasscodeRequired: false,
      });

      const req = new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}`);
      const res = await publicEventGet(req, {
        params: Promise.resolve({ id: VALID_EVENT_ID }),
      });
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.name).toBe('Launch Night');
    });
  });

  describe('POST /api/events/[id]/track-scan', () => {
    it('validates UUID, checks event existence, and defaults source to upload', async () => {
      const badReq = new NextRequest('http://localhost:3000/api/events/bad/track-scan', {
        method: 'POST',
      });
      const badRes = await trackScanPost(badReq, { params: Promise.resolve({ id: 'bad' }) });
      expect(badRes.status).toBe(400);

      (fetchPublicEventById as jest.Mock).mockResolvedValue(null);
      const missingRes = await trackScanPost(
        new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/track-scan`, {
          method: 'POST',
        }),
        { params: Promise.resolve({ id: VALID_EVENT_ID }) }
      );
      expect(missingRes.status).toBe(404);

      (fetchPublicEventById as jest.Mock).mockResolvedValue({ id: VALID_EVENT_ID });
      const insert = jest.fn().mockResolvedValue({ error: null });
      (createServerSupabaseClient as jest.Mock).mockResolvedValue({
        from: jest.fn().mockReturnValue({ insert }),
      });

      const okRes = await trackScanPost(
        new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/track-scan`, {
          method: 'POST',
        }),
        { params: Promise.resolve({ id: VALID_EVENT_ID }) }
      );
      expect(okRes.status).toBe(200);
      expect(insert).toHaveBeenCalledWith({ event_id: VALID_EVENT_ID, source: 'upload' });
    });

    it('records explicit find_photos source and rejects invalid source values with 400', async () => {
      const invalidRes = await trackScanPost(
        new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/track-scan`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ source: 'invalid_source' }),
        }),
        { params: Promise.resolve({ id: VALID_EVENT_ID }) }
      );
      expect(invalidRes.status).toBe(400);

      const malformedRes = await trackScanPost(
        new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/track-scan`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{not-json',
        }),
        { params: Promise.resolve({ id: VALID_EVENT_ID }) }
      );
      expect(malformedRes.status).toBe(400);

      (fetchPublicEventById as jest.Mock).mockResolvedValue({ id: VALID_EVENT_ID });
      const insert = jest.fn().mockResolvedValue({ error: null });
      (createServerSupabaseClient as jest.Mock).mockResolvedValue({
        from: jest.fn().mockReturnValue({ insert }),
      });

      const findRes = await trackScanPost(
        new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/track-scan`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ source: 'find_photos' }),
        }),
        { params: Promise.resolve({ id: VALID_EVENT_ID }) }
      );
      expect(findRes.status).toBe(200);
      expect(insert).toHaveBeenCalledWith({ event_id: VALID_EVENT_ID, source: 'find_photos' });
    });

    it('falls back to inserting without source when the column does not exist yet', async () => {
      (fetchPublicEventById as jest.Mock).mockResolvedValue({ id: VALID_EVENT_ID });
      const insert = jest
        .fn()
        .mockResolvedValueOnce({ error: { code: '42703', message: 'column "source" does not exist' } })
        .mockResolvedValueOnce({ error: null });
      (createServerSupabaseClient as jest.Mock).mockResolvedValue({
        from: jest.fn().mockReturnValue({ insert }),
      });

      const res = await trackScanPost(
        new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/track-scan`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ source: 'find_photos' }),
        }),
        { params: Promise.resolve({ id: VALID_EVENT_ID }) }
      );
      expect(res.status).toBe(200);
      expect(insert).toHaveBeenNthCalledWith(1, {
        event_id: VALID_EVENT_ID,
        source: 'find_photos',
      });
      expect(insert).toHaveBeenNthCalledWith(2, { event_id: VALID_EVENT_ID });
    });
  });

  describe('POST /api/events/[id]/uploads', () => {
    it('rejects empty form uploads with 400', async () => {
      const formData = new FormData();
      const req = new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/uploads`, {
        method: 'POST',
        body: formData,
      });

      const res = await guestUploadPost(req, { params: Promise.resolve({ id: VALID_EVENT_ID }) });
      expect(res.status).toBe(400);
    });

    it('enforces disabled upload policy before processing files', async () => {
      (createServiceRoleClient as jest.Mock).mockReturnValue({});
      (fetchGuestUploadPolicyContext as jest.Mock).mockResolvedValue({
        found: true,
        uploadLinksEnabled: false,
        uploadExpiresAt: null,
        uploadMaxFilesTotal: null,
        currentUploadCount: 0,
        uploadPasscodeRequired: false,
        uploadPasscodeHash: null,
      });

      const formData = new FormData();
      formData.append('files', new File([JPEG_BYTES], 'photo.jpg', { type: 'image/jpeg' }));
      const req = new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/uploads`, {
        method: 'POST',
        body: formData,
      });

      const res = await guestUploadPost(req, { params: Promise.resolve({ id: VALID_EVENT_ID }) });
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe('upload_disabled');
    });

    it('rejects files whose binary header fails magic-byte validation', async () => {
      (createServiceRoleClient as jest.Mock).mockReturnValue({});
      (fetchGuestUploadPolicyContext as jest.Mock).mockResolvedValue({
        found: true,
        uploadLinksEnabled: true,
        uploadExpiresAt: null,
        uploadMaxFilesTotal: 10,
        currentUploadCount: 0,
        uploadPasscodeRequired: false,
        uploadPasscodeHash: null,
      });

      const formData = new FormData();
      formData.append(
        'files',
        new File(['<svg><script>alert(1)</script></svg>'], 'evil.jpg', { type: 'image/jpeg' })
      );
      const req = new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/uploads`, {
        method: 'POST',
        body: formData,
      });

      const res = await guestUploadPost(req, { params: Promise.resolve({ id: VALID_EVENT_ID }) });
      expect(res.status).toBe(400);
      expect(insertUploadInSupabase).not.toHaveBeenCalled();
    });

    it('accepts valid JPEG uploads and returns 201 with created media', async () => {
      (createServiceRoleClient as jest.Mock).mockReturnValue({});
      (fetchGuestUploadPolicyContext as jest.Mock).mockResolvedValue({
        found: true,
        uploadLinksEnabled: true,
        uploadExpiresAt: null,
        uploadMaxFilesTotal: 10,
        currentUploadCount: 1,
        uploadPasscodeRequired: false,
        uploadPasscodeHash: null,
      });
      (insertUploadInSupabase as jest.Mock).mockResolvedValue({
        media: {
          id: 'upload-1',
          eventId: VALID_EVENT_ID,
          url: 'https://storage.test/photo.jpg',
          type: 'photo',
        },
      });

      const formData = new FormData();
      formData.append('uploaderName', 'Alex');
      formData.append('files', new File([JPEG_BYTES], 'photo.jpg', { type: 'image/jpeg' }));
      const req = new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/uploads`, {
        method: 'POST',
        body: formData,
      });

      const res = await guestUploadPost(req, { params: Promise.resolve({ id: VALID_EVENT_ID }) });
      const body = await res.json();
      expect(res.status).toBe(201);
      expect(body).toHaveLength(1);
      expect(body[0].id).toBe('upload-1');
      expect(inngest.send).toHaveBeenCalledWith([
        {
          name: 'capme/upload.created',
          data: { uploadId: 'upload-1', eventId: VALID_EVENT_ID },
        },
      ]);
    });

    it('emits capme/upload.created only for images and still returns 201 when Inngest send fails', async () => {
      (createServiceRoleClient as jest.Mock).mockReturnValue({});
      (fetchGuestUploadPolicyContext as jest.Mock).mockResolvedValue({
        found: true,
        uploadLinksEnabled: true,
        uploadExpiresAt: null,
        uploadMaxFilesTotal: 10,
        currentUploadCount: 0,
        uploadPasscodeRequired: false,
        uploadPasscodeHash: null,
      });
      (insertUploadInSupabase as jest.Mock)
        .mockResolvedValueOnce({
          media: { id: 'img-1', eventId: VALID_EVENT_ID, url: 'https://storage.test/1.jpg', type: 'image' },
        })
        .mockResolvedValueOnce({
          media: { id: 'vid-1', eventId: VALID_EVENT_ID, url: 'https://storage.test/1.mp4', type: 'video' },
        });
      (inngest.send as jest.Mock).mockRejectedValueOnce(new Error('inngest unreachable'));

      const formData = new FormData();
      formData.append('files', new File([JPEG_BYTES], 'photo.jpg', { type: 'image/jpeg' }));
      formData.append('files', new File([MP4_BYTES], 'clip.mp4', { type: 'video/mp4' }));
      const req = new NextRequest(`http://localhost:3000/api/events/${VALID_EVENT_ID}/uploads`, {
        method: 'POST',
        body: formData,
      });

      const res = await guestUploadPost(req, { params: Promise.resolve({ id: VALID_EVENT_ID }) });
      const body = await res.json();
      expect(res.status).toBe(201);
      expect(body).toHaveLength(2);
      expect(inngest.send).toHaveBeenCalledTimes(1);
      expect(inngest.send).toHaveBeenCalledWith([
        {
          name: 'capme/upload.created',
          data: { uploadId: 'img-1', eventId: VALID_EVENT_ID },
        },
      ]);
    });
  });
});
