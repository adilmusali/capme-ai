import { NextRequest, NextResponse } from 'next/server';
import { GET as adminEventsGet } from '@/app/api/admin/events/route';
import { GET as adminEventByIdGet } from '@/app/api/admin/events/[id]/route';
import { GET as adminClaimsGet } from '@/app/api/admin/claims/route';
import { GET as adminPaymentsGet } from '@/app/api/admin/payments/route';
import { GET as adminUsersGet } from '@/app/api/admin/users/route';
import { GET as adminOrganizersGet } from '@/app/api/admin/organizers/route';
import { requireRole } from '@/lib/api-auth';
import { fetchAllEventsForAdmin, fetchEventFromSupabase } from '@/lib/events-api';
import { fetchClaims } from '@/lib/claims-api';
import { fetchPayments } from '@/lib/payments-api';

jest.mock('@/lib/api-auth', () => ({
  requireRole: jest.fn(),
}));

jest.mock('@/lib/events-api', () => ({
  fetchAllEventsForAdmin: jest.fn(),
  fetchEventFromSupabase: jest.fn(),
}));

jest.mock('@/lib/claims-api', () => ({
  fetchClaims: jest.fn(),
}));

jest.mock('@/lib/payments-api', () => ({
  fetchPayments: jest.fn(),
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const ORG_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_ID = '33333333-3333-4333-8333-333333333333';

function mockAdminAuth(supabaseMock: Record<string, unknown> = {}) {
  (requireRole as jest.Mock).mockResolvedValue({
    ok: true,
    ctx: {
      user: { id: ADMIN_ID },
      profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
      supabase: supabaseMock,
    },
  });
}

describe('admin API routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects non-admin callers on GET /api/admin/events and returns admin list for admins', async () => {
    (requireRole as jest.Mock).mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    });

    const denied = await adminEventsGet(new NextRequest('http://localhost:3000/api/admin/events'));
    expect(denied.status).toBe(403);

    mockAdminAuth();
    (fetchAllEventsForAdmin as jest.Mock).mockResolvedValue([
      { id: EVENT_ID, name: 'Draft Gala', status: 'draft', budget: 5000 },
    ]);

    const ok = await adminEventsGet(
      new NextRequest('http://localhost:3000/api/admin/events?limit=20&offset=0')
    );
    const data = await ok.json();
    expect(ok.status).toBe(200);
    expect(data[0].budget).toBe(5000);
  });

  it('validates UUID and returns full event details on GET /api/admin/events/[id]', async () => {
    const bad = await adminEventByIdGet(
      new NextRequest('http://localhost:3000/api/admin/events/invalid'),
      { params: Promise.resolve({ id: 'invalid' }) }
    );
    expect(bad.status).toBe(400);

    mockAdminAuth();
    (fetchEventFromSupabase as jest.Mock).mockResolvedValue(null);
    const missing = await adminEventByIdGet(
      new NextRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`),
      { params: Promise.resolve({ id: EVENT_ID }) }
    );
    expect(missing.status).toBe(404);

    (fetchEventFromSupabase as jest.Mock).mockResolvedValue({
      id: EVENT_ID,
      name: 'VIP Summit',
      budget: 2500,
    });
    const ok = await adminEventByIdGet(
      new NextRequest(`http://localhost:3000/api/admin/events/${EVENT_ID}`),
      { params: Promise.resolve({ id: EVENT_ID }) }
    );
    expect(ok.status).toBe(200);
    expect((await ok.json()).budget).toBe(2500);
  });

  it('validates eventId filter and returns records on GET /api/admin/claims and /api/admin/payments', async () => {
    mockAdminAuth();
    (fetchClaims as jest.Mock).mockResolvedValue([{ id: 'c1' }]);
    (fetchPayments as jest.Mock).mockResolvedValue([{ id: 'p1' }]);

    const badClaims = await adminClaimsGet(
      new NextRequest('http://localhost:3000/api/admin/claims?eventId=bad')
    );
    expect(badClaims.status).toBe(400);

    const okClaims = await adminClaimsGet(
      new NextRequest(`http://localhost:3000/api/admin/claims?eventId=${EVENT_ID}`)
    );
    expect(okClaims.status).toBe(200);
    expect(await okClaims.json()).toEqual([{ id: 'c1' }]);

    const badPayments = await adminPaymentsGet(
      new NextRequest('http://localhost:3000/api/admin/payments?eventId=bad')
    );
    expect(badPayments.status).toBe(400);

    const okPayments = await adminPaymentsGet(
      new NextRequest(`http://localhost:3000/api/admin/payments?eventId=${EVENT_ID}`)
    );
    expect(okPayments.status).toBe(200);
    expect(await okPayments.json()).toEqual([{ id: 'p1' }]);
  });

  it('returns users with event counts on GET /api/admin/users', async () => {
    const supabaseMock = {
      from: jest.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: jest.fn().mockReturnValue({
              order: jest.fn().mockReturnValue({
                limit: jest.fn().mockResolvedValue({
                  data: [
                    {
                      id: ORG_ID,
                      email: 'org@example.com',
                      full_name: 'Maya Organizer',
                      avatar_url: null,
                      role: 'organizer',
                      status: 'active',
                      created_at: '2026-01-01T00:00:00Z',
                      updated_at: '2026-01-02T00:00:00Z',
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: jest.fn().mockReturnValue({
            in: jest.fn().mockResolvedValue({
              data: [
                { organizer_id: ORG_ID, uploads_count: 12, revenue: 39.9 },
                { organizer_id: ORG_ID, uploads_count: 8, revenue: 15.1 },
              ],
              error: null,
            }),
          }),
        };
      }),
    };

    mockAdminAuth(supabaseMock);
    const res = await adminUsersGet(new NextRequest('http://localhost:3000/api/admin/users'));
    const users = await res.json();

    expect(res.status).toBe(200);
    expect(users).toHaveLength(1);
    expect(users[0].eventsCount).toBe(2);
    expect(users[0].photosCount).toBe(20);
    expect(users[0].revenueGenerated).toBe(55);
  });

  it('aggregates organizer event counts and revenue on GET /api/admin/organizers', async () => {
    const supabaseMock = {
      from: jest.fn((table: string) => {
        if (table === 'profiles') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                order: jest.fn().mockReturnValue({
                  limit: jest.fn().mockResolvedValue({
                    data: [
                      {
                        id: ORG_ID,
                        email: 'org@example.com',
                        full_name: 'Maya Organizer',
                        avatar_url: null,
                        role: 'organizer',
                        status: 'active',
                        created_at: '2026-01-01T00:00:00Z',
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        return {
          select: jest.fn().mockReturnValue({
            in: jest.fn().mockResolvedValue({
              data: [
                {
                  organizer_id: ORG_ID,
                  status: 'active',
                  uploads_count: 15,
                  revenue: 120.5,
                },
              ],
              error: null,
            }),
          }),
        };
      }),
    };

    mockAdminAuth(supabaseMock);
    const res = await adminOrganizersGet(
      new NextRequest('http://localhost:3000/api/admin/organizers')
    );
    const organizers = await res.json();

    expect(res.status).toBe(200);
    expect(organizers).toHaveLength(1);
    expect(organizers[0].event_count).toBe(1);
    expect(organizers[0].total_revenue).toBe(120.5);
  });
});
