import { NextRequest, NextResponse } from 'next/server';
import { GET as settingsGet, PATCH as settingsPatch } from '@/app/api/settings/route';
import { POST as settingsLogoPost } from '@/app/api/settings/logo/route';
import { requireActiveUser } from '@/lib/api-auth';
import { createServiceRoleClient } from '@/lib/supabase/server';

jest.mock('@/lib/api-auth', () => ({
  requireActiveUser: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

const USER_ID = '44444444-4444-4444-8444-444444444444';
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);

function mockActiveUser(supabaseMock: Record<string, unknown>) {
  (requireActiveUser as jest.Mock).mockResolvedValue({
    ok: true,
    ctx: {
      user: { id: USER_ID },
      profile: { id: USER_ID, role: 'organizer', status: 'active', email: 'org@capme.ai' },
      supabase: supabaseMock,
    },
  });
}

describe('settings and brand logo routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns default preferences when user_settings row does not yet exist', async () => {
    const supabaseMock = {
      from: jest.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: { full_name: 'Studio One', email: 'org@capme.ai', avatar_url: null },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      }),
    };

    mockActiveUser(supabaseMock);
    const res = await settingsGet();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.name).toBe('Studio One');
    expect(body.email).toBe('org@capme.ai');
    expect(body.brandColor).toBe('#2563eb');
    expect(body.watermarkEnabled).toBe(true);
  });

  it('rejects invalid hex color and out-of-range opacity on PATCH /api/settings', async () => {
    mockActiveUser({});

    const badColor = await settingsPatch(
      new NextRequest('http://localhost:3000/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ brandColor: 'not-a-hex' }),
      })
    );
    expect(badColor.status).toBe(400);

    const badOpacity = await settingsPatch(
      new NextRequest('http://localhost:3000/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ watermarkOpacity: 99 }),
      })
    );
    expect(badOpacity.status).toBe(400);
  });

  it('persists profile display name and user_settings on PATCH /api/settings', async () => {
    const profileUpdateEq = jest.fn().mockResolvedValue({ error: null });
    const supabaseMock = {
      from: jest.fn((table: string) => {
        if (table === 'profiles') {
          return {
            update: jest.fn().mockReturnValue({ eq: profileUpdateEq }),
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                single: jest.fn().mockResolvedValue({
                  data: { full_name: 'New Brand', email: 'org@capme.ai', avatar_url: null },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          upsert: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              single: jest.fn().mockResolvedValue({
                data: {
                  brand_color: '#7c3aed',
                  logo_url: null,
                  watermark_enabled: false,
                  watermark_text: '© New Brand',
                  watermark_opacity: 40,
                  notify_new_uploads: true,
                  notify_new_claims: false,
                  notify_new_users: true,
                  notify_system_alerts: true,
                },
                error: null,
              }),
            }),
          }),
        };
      }),
    };

    mockActiveUser(supabaseMock);
    const res = await settingsPatch(
      new NextRequest('http://localhost:3000/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name: 'New Brand',
          brandColor: '#7c3aed',
          watermarkEnabled: false,
          notifyNewClaims: false,
        }),
      })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(profileUpdateEq).toHaveBeenCalledWith('id', USER_ID);
    expect(body.name).toBe('New Brand');
    expect(body.brandColor).toBe('#7c3aed');
    expect(body.watermarkEnabled).toBe(false);
    expect(body.notifyNewClaims).toBe(false);
  });

  it('rejects non-image uploads and stores valid PNG logos on POST /api/settings/logo', async () => {
    (requireActiveUser as jest.Mock).mockResolvedValueOnce({
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    });
    const unauth = await settingsLogoPost(
      new NextRequest('http://localhost:3000/api/settings/logo', { method: 'POST' })
    );
    expect(unauth.status).toBe(401);

    const supabaseMock = {
      from: jest.fn((table: string) => {
        if (table === 'user_settings') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    logo_url: `https://project.supabase.co/storage/v1/object/public/branding-assets/${USER_ID}/old-logo.png`,
                  },
                  error: null,
                }),
              }),
            }),
            upsert: jest.fn().mockResolvedValue({ error: null }),
          };
        }
        return {
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        };
      }),
    };
    mockActiveUser(supabaseMock);

    const badForm = new FormData();
    badForm.append('file', new File(['<svg></svg>'], 'evil.svg', { type: 'image/svg+xml' }));
    const badRes = await settingsLogoPost(
      new NextRequest('http://localhost:3000/api/settings/logo', {
        method: 'POST',
        body: badForm,
      })
    );
    expect(badRes.status).toBe(400);

    const uploadMock = jest.fn().mockResolvedValue({ error: null });
    const removeMock = jest.fn().mockResolvedValue({ error: null });
    const fromBucketMock = jest.fn().mockReturnValue({
      upload: uploadMock,
      remove: removeMock,
      getPublicUrl: jest.fn().mockReturnValue({
        data: {
          publicUrl: `https://project.supabase.co/storage/v1/object/public/branding-assets/${USER_ID}/new-logo.png`,
        },
      }),
    });
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      storage: {
        from: fromBucketMock,
      },
    });

    const goodForm = new FormData();
    goodForm.append('file', new File([PNG_BYTES], 'logo.png', { type: 'image/png' }));
    const okRes = await settingsLogoPost(
      new NextRequest('http://localhost:3000/api/settings/logo', {
        method: 'POST',
        body: goodForm,
      })
    );
    const okBody = await okRes.json();

    expect(okRes.status).toBe(200);
    expect(fromBucketMock).toHaveBeenCalledWith('branding-assets');
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(uploadMock.mock.calls[0][0]).toMatch(new RegExp(`^${USER_ID}/.+\\.png$`));
    expect(removeMock).toHaveBeenCalledWith([`${USER_ID}/old-logo.png`]);
    expect(okBody.logoUrl).toBe(
      `https://project.supabase.co/storage/v1/object/public/branding-assets/${USER_ID}/new-logo.png`
    );
  });

  it('rolls back the uploaded logo in branding-assets if database persistence fails', async () => {
    const supabaseMock = {
      from: jest.fn((table: string) => {
        if (table === 'user_settings') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
            upsert: jest.fn().mockResolvedValue({ error: { message: 'db write error' } }),
          };
        }
        return {
          update: jest.fn().mockReturnValue({
            eq: jest.fn().mockResolvedValue({ error: null }),
          }),
        };
      }),
    };
    mockActiveUser(supabaseMock);

    const uploadMock = jest.fn().mockResolvedValue({ error: null });
    const removeMock = jest.fn().mockResolvedValue({ error: null });
    const fromBucketMock = jest.fn().mockReturnValue({
      upload: uploadMock,
      remove: removeMock,
      getPublicUrl: jest.fn((path: string) => ({
        data: {
          publicUrl: `https://project.supabase.co/storage/v1/object/public/branding-assets/${path}`,
        },
      })),
    });
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      storage: {
        from: fromBucketMock,
      },
    });

    const form = new FormData();
    form.append('file', new File([PNG_BYTES], 'logo.png', { type: 'image/png' }));
    const res = await settingsLogoPost(
      new NextRequest('http://localhost:3000/api/settings/logo', {
        method: 'POST',
        body: form,
      })
    );

    expect(res.status).toBe(500);
    expect(fromBucketMock).toHaveBeenCalledWith('branding-assets');
    expect(removeMock).toHaveBeenCalledWith([uploadMock.mock.calls[0][0]]);
  });
});
