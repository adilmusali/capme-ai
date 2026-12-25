import { requireActiveUser, requireRole } from '@/lib/api-auth';
import { createServerSupabaseClient } from '@/lib/supabase/server';

jest.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

const mockedCreateServerClient = createServerSupabaseClient as jest.MockedFunction<
  typeof createServerSupabaseClient
>;

function makeMockSupabase(options: {
  user: { id: string; email?: string } | null;
  profile?: { id: string; email: string | null; role: string; status: string } | null;
  profileError?: { message: string } | null;
}) {
  return {
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: options.user },
        error: null,
      }),
    },
    from: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          single: jest.fn().mockResolvedValue({
            data: options.profile ?? null,
            error: options.profileError ?? null,
          }),
        }),
      }),
    }),
  };
}

describe('api-auth', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 when no authenticated user is present', async () => {
    mockedCreateServerClient.mockResolvedValue(
      makeMockSupabase({ user: null }) as unknown as Awaited<
        ReturnType<typeof createServerSupabaseClient>
      >
    );

    const res = await requireActiveUser();
    expect(res.ok).toBe(false);
    if ('response' in res) {
      expect(res.response.status).toBe(401);
    }
  });

  it('returns 403 when the user profile is suspended', async () => {
    mockedCreateServerClient.mockResolvedValue(
      makeMockSupabase({
        user: { id: 'user-1', email: 'suspended@example.com' },
        profile: {
          id: 'user-1',
          email: 'suspended@example.com',
          role: 'organizer',
          status: 'suspended',
        },
      }) as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>
    );

    const res = await requireActiveUser();
    expect(res.ok).toBe(false);
    if ('response' in res) {
      expect(res.response.status).toBe(403);
    }
  });

  it('returns 403 when an active user lacks the required role', async () => {
    mockedCreateServerClient.mockResolvedValue(
      makeMockSupabase({
        user: { id: 'user-2', email: 'org@example.com' },
        profile: {
          id: 'user-2',
          email: 'org@example.com',
          role: 'organizer',
          status: 'active',
        },
      }) as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>
    );

    const res = await requireRole(['admin']);
    expect(res.ok).toBe(false);
    if ('response' in res) {
      expect(res.response.status).toBe(403);
    }
  });

  it('returns ok context when an active user has an allowed role', async () => {
    mockedCreateServerClient.mockResolvedValue(
      makeMockSupabase({
        user: { id: 'admin-1', email: 'admin@example.com' },
        profile: {
          id: 'admin-1',
          email: 'admin@example.com',
          role: 'admin',
          status: 'active',
        },
      }) as unknown as Awaited<ReturnType<typeof createServerSupabaseClient>>
    );

    const res = await requireRole(['admin', 'organizer']);
    expect(res.ok).toBe(true);
    if ('ctx' in res) {
      expect(res.ctx.profile.role).toBe('admin');
      expect(res.ctx.profile.status).toBe('active');
    }
  });
});
