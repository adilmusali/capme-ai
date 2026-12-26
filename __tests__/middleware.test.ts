import { NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { middleware } from '@/middleware';

jest.mock('@supabase/ssr', () => ({
  createServerClient: jest.fn(),
}));

interface MockSupabaseOptions {
  user?: { id: string } | null;
  profile?: { role: string; status: string } | null;
  refreshCookies?: Array<{ name: string; value: string; options?: Record<string, unknown> }>;
}

function mockSupabaseSession({ user = null, profile = null, refreshCookies = [] }: MockSupabaseOptions) {
  (createServerClient as jest.Mock).mockImplementation((_url, _key, options) => ({
    auth: {
      getUser: jest.fn().mockImplementation(async () => {
        if (refreshCookies.length > 0 && options?.cookies?.setAll) {
          options.cookies.setAll(refreshCookies);
        }
        return { data: { user } };
      }),
    },
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          single: jest.fn().mockResolvedValue({ data: profile, error: null }),
        }),
      }),
    }),
  }));
}

describe('middleware RBAC and session propagation', () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://demo.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  });

  afterAll(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  it('passes through /api routes without invoking Supabase auth', async () => {
    const req = new NextRequest('http://localhost:3000/api/health');
    const res = await middleware(req);

    expect(res.status).toBe(200);
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it('allows public paths without redirecting unauthenticated users', async () => {
    mockSupabaseSession({ user: null });

    const req = new NextRequest('http://localhost:3000/find-photos');
    const res = await middleware(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });

  it('redirects unauthenticated users from protected areas to /login and preserves refreshed cookies', async () => {
    mockSupabaseSession({
      user: null,
      refreshCookies: [{ name: 'sb-refresh', value: 'refreshed-token' }],
    });

    const req = new NextRequest('http://localhost:3000/admin');
    const res = await middleware(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/login');
    expect(res.cookies.get('sb-refresh')?.value).toBe('refreshed-token');
  });

  it('redirects suspended users to /account/suspended and allows viewing /account/suspended', async () => {
    mockSupabaseSession({
      user: { id: 'user-1' },
      profile: { role: 'organizer', status: 'suspended' },
    });

    const blocked = await middleware(new NextRequest('http://localhost:3000/organizer/events'));
    expect(blocked.status).toBe(307);
    expect(blocked.headers.get('location')).toBe('http://localhost:3000/account/suspended');

    const allowed = await middleware(new NextRequest('http://localhost:3000/account/suspended'));
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('location')).toBeNull();
  });

  it('redirects active users away from /account/suspended back to /account/subscriptions', async () => {
    mockSupabaseSession({
      user: { id: 'user-2' },
      profile: { role: 'user', status: 'active' },
    });

    const res = await middleware(new NextRequest('http://localhost:3000/account/suspended'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/account/subscriptions');
  });

  it('enforces admin and organizer area isolation and root redirects', async () => {
    mockSupabaseSession({
      user: { id: 'admin-1' },
      profile: { role: 'admin', status: 'active' },
    });

    const adminRoot = await middleware(new NextRequest('http://localhost:3000/admin'));
    expect(adminRoot.headers.get('location')).toBe('http://localhost:3000/admin/dashboard');

    const adminInOrganizer = await middleware(
      new NextRequest('http://localhost:3000/organizer/events')
    );
    expect(adminInOrganizer.headers.get('location')).toBe('http://localhost:3000/admin/dashboard');

    const adminAllowed = await middleware(new NextRequest('http://localhost:3000/admin/users'));
    expect(adminAllowed.status).toBe(200);

    mockSupabaseSession({
      user: { id: 'org-1' },
      profile: { role: 'organizer', status: 'active' },
    });

    const orgRoot = await middleware(new NextRequest('http://localhost:3000/organizer'));
    expect(orgRoot.headers.get('location')).toBe('http://localhost:3000/organizer/dashboard');

    const orgInAdmin = await middleware(new NextRequest('http://localhost:3000/admin/dashboard'));
    expect(orgInAdmin.headers.get('location')).toBe('http://localhost:3000/organizer/dashboard');

    mockSupabaseSession({
      user: { id: 'guest-1' },
      profile: { role: 'user', status: 'active' },
    });

    const guestInAdmin = await middleware(new NextRequest('http://localhost:3000/admin/events'));
    expect(guestInAdmin.headers.get('location')).toBe('http://localhost:3000/');

    const guestInAccount = await middleware(
      new NextRequest('http://localhost:3000/account/subscriptions')
    );
    expect(guestInAccount.status).toBe(200);
  });
});
