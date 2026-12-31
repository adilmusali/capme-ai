import { NextRequest, NextResponse } from 'next/server';
import { GET as downloadUpload } from '@/app/api/uploads/[id]/download/route';
import { requireRole } from '@/lib/api-auth';
import { signOriginalDownloadUrl } from '@/lib/storage-urls';

jest.mock('@/lib/api-auth', () => ({
  requireRole: jest.fn(),
}));

jest.mock('@/lib/storage-urls', () => ({
  resolveUploadStoragePath: jest.requireActual('@/lib/storage-urls').resolveUploadStoragePath,
  signOriginalDownloadUrl: jest.fn(),
}));

const UPLOAD_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';

describe('GET /api/uploads/[id]/download', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('blocks unauthenticated and unauthorized callers with 401/403', async () => {
    (requireRole as jest.Mock).mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    });
    const unauth = await downloadUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}/download`),
      { params: { id: UPLOAD_ID } }
    );
    expect(unauth.status).toBe(401);

    (requireRole as jest.Mock).mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });
    const forbidden = await downloadUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}/download`),
      { params: { id: UPLOAD_ID } }
    );
    expect(forbidden.status).toBe(403);
  });

  it('returns 400 for non-UUID upload IDs and 404 when RLS blocks access', async () => {
    const supabaseMock = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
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

    const badId = await downloadUpload(
      new NextRequest('http://localhost:3000/api/uploads/not-a-uuid/download'),
      { params: { id: 'not-a-uuid' } }
    );
    expect(badId.status).toBe(400);

    const notFound = await downloadUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}/download`),
      { params: { id: UPLOAD_ID } }
    );
    expect(notFound.status).toBe(404);
    expect(signOriginalDownloadUrl).not.toHaveBeenCalled();
  });

  it('redirects authorized organizer/admin callers to a short-lived signed download URL', async () => {
    const supabaseMock = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({
              data: {
                id: UPLOAD_ID,
                storage_path: `${EVENT_ID}/photo-1.jpg`,
                file_url: '',
              },
              error: null,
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
    (signOriginalDownloadUrl as jest.Mock).mockResolvedValue(
      'https://project.supabase.co/storage/v1/object/sign/event-uploads/signed-download'
    );

    const res = await downloadUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${UPLOAD_ID}/download`),
      { params: { id: UPLOAD_ID } }
    );

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(
      'https://project.supabase.co/storage/v1/object/sign/event-uploads/signed-download'
    );
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(signOriginalDownloadUrl).toHaveBeenCalledWith(
      `${EVENT_ID}/photo-1.jpg`,
      'photo-1.jpg'
    );
  });
});
