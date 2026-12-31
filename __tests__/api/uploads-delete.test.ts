import { NextRequest, NextResponse } from 'next/server';
import { DELETE as deleteUpload } from '@/app/api/uploads/[id]/route';
import { requireRole } from '@/lib/api-auth';
import { isFaceMatchingConfigured } from '@/lib/face-matching';
import { inngest } from '@/lib/inngest/client';
import { deleteCollectionFaces } from '@/lib/rekognition';
import { createServiceRoleClient } from '@/lib/supabase/server';

jest.mock('@/lib/api-auth', () => ({
  requireRole: jest.fn(),
}));

jest.mock('@/lib/face-matching', () => ({
  isFaceMatchingConfigured: jest.fn(),
}));

jest.mock('@/lib/inngest/client', () => ({
  inngest: { send: jest.fn().mockResolvedValue(undefined) },
  uploadDeletedEvent: {
    create: jest.fn((data: unknown) => ({ name: 'capme/upload.deleted', data })),
  },
}));

jest.mock('@/lib/rekognition', () => ({
  deleteCollectionFaces: jest.fn().mockResolvedValue({ deletedCount: 0 }),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

const UPLOAD_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';

describe('DELETE /api/uploads/[id]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401/403 when caller is unauthorized or lacks required role', async () => {
    (requireRole as jest.Mock).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    });

    const unauth = await deleteUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}`, { method: 'DELETE' }),
      { params: { id: UPLOAD_ID } }
    );
    expect(unauth.status).toBe(401);

    (requireRole as jest.Mock).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });

    const forbidden = await deleteUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}`, { method: 'DELETE' }),
      { params: { id: UPLOAD_ID } }
    );
    expect(forbidden.status).toBe(403);
  });

  it('returns 400 when upload ID is not a valid UUID', async () => {
    (requireRole as jest.Mock).mockResolvedValue({
      ok: true,
      ctx: {
        user: { id: USER_ID },
        profile: { id: USER_ID, role: 'organizer', status: 'active', email: 'org@test.com' },
        supabase: {},
      },
    });

    const res = await deleteUpload(
      new NextRequest('http://localhost:3000/api/uploads/not-a-uuid', { method: 'DELETE' }),
      { params: { id: 'not-a-uuid' } }
    );
    expect(res.status).toBe(400);
  });

  it('returns 404 when row does not exist or RLS blocks deletion', async () => {
    const supabaseMock = {
      from: jest.fn().mockReturnValue({
        delete: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        }),
      }),
    };

    (requireRole as jest.Mock).mockResolvedValue({
      ok: true,
      ctx: {
        user: { id: USER_ID },
        profile: { id: USER_ID, role: 'organizer', status: 'active', email: 'org@test.com' },
        supabase: supabaseMock,
      },
    });

    const res = await deleteUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}`, { method: 'DELETE' }),
      { params: { id: UPLOAD_ID } }
    );
    expect(res.status).toBe(404);
    expect(createServiceRoleClient).not.toHaveBeenCalled();
  });

  it('deletes the upload row and removes the storage object on success', async () => {
    const supabaseMock = {
      from: jest.fn((table: string) => {
        if (table === 'faces') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({
                data: [{ rekognition_face_id: 'face-1' }],
                error: null,
              }),
            }),
          };
        }
        return {
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: UPLOAD_ID,
                    event_id: EVENT_ID,
                    file_url: `https://project.supabase.co/storage/v1/object/public/event-uploads/${EVENT_ID}/photo.jpg`,
                    storage_path: `${EVENT_ID}/photo.jpg`,
                    preview_path: `${EVENT_ID}/${UPLOAD_ID}.webp`,
                    faces_detected: ['face-1', 'face-2'],
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }),
    };

    const removeCalls: Array<{ bucket: string; paths: string[] }> = [];
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      storage: {
        from: jest.fn((bucket: string) => ({
          remove: jest.fn(async (paths: string[]) => {
            removeCalls.push({ bucket, paths });
            return { error: null };
          }),
        })),
      },
    });

    (requireRole as jest.Mock).mockResolvedValue({
      ok: true,
      ctx: {
        user: { id: USER_ID },
        profile: { id: USER_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
        supabase: supabaseMock,
      },
    });

    const res = await deleteUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}`, { method: 'DELETE' }),
      { params: { id: UPLOAD_ID } }
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ deleted: true, id: UPLOAD_ID });
    expect(removeCalls).toEqual([
      { bucket: 'event-uploads', paths: [`${EVENT_ID}/photo.jpg`] },
      { bucket: 'event-previews', paths: [`${EVENT_ID}/${UPLOAD_ID}.webp`] },
    ]);
    expect(inngest.send).toHaveBeenCalledWith({
      name: 'capme/upload.deleted',
      data: {
        uploadId: UPLOAD_ID,
        eventId: EVENT_ID,
        rekognitionFaceIds: ['face-1', 'face-2'],
      },
    });
    expect(deleteCollectionFaces).not.toHaveBeenCalled();
  });

  it('falls back to direct Rekognition face cleanup when Inngest send fails', async () => {
    const supabaseMock = {
      from: jest.fn((table: string) => {
        if (table === 'faces') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockResolvedValue({
                data: [{ rekognition_face_id: 'face-9' }],
                error: null,
              }),
            }),
          };
        }
        return {
          delete: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              select: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: UPLOAD_ID,
                    event_id: EVENT_ID,
                    file_url: `https://project.supabase.co/storage/v1/object/public/event-uploads/${EVENT_ID}/photo.jpg`,
                    faces_detected: [],
                  },
                  error: null,
                }),
              }),
            }),
          }),
        };
      }),
    };

    (createServiceRoleClient as jest.Mock).mockReturnValue({
      storage: {
        from: jest.fn().mockReturnValue({ remove: jest.fn().mockResolvedValue({ error: null }) }),
      },
    });
    (requireRole as jest.Mock).mockResolvedValue({
      ok: true,
      ctx: {
        user: { id: USER_ID },
        profile: { id: USER_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
        supabase: supabaseMock,
      },
    });
    (inngest.send as jest.Mock).mockRejectedValueOnce(new Error('inngest down'));
    (isFaceMatchingConfigured as jest.Mock).mockReturnValue(true);

    const res = await deleteUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}`, { method: 'DELETE' }),
      { params: { id: UPLOAD_ID } }
    );

    expect(res.status).toBe(200);
    expect(deleteCollectionFaces).toHaveBeenCalledWith(EVENT_ID, ['face-9']);
  });
});
