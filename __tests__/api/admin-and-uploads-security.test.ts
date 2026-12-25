import { NextRequest, NextResponse } from 'next/server';
import { PATCH as adminUserPatch } from '@/app/api/admin/users/[id]/route';
import { PATCH as claimPatch } from '@/app/api/claims/[id]/route';
import { GET as eventUploadsGet } from '@/app/api/events/[id]/uploads/route';
import { GET as publicEventsGet } from '@/app/api/events/route';
import { requireRole } from '@/lib/api-auth';
import { fetchEventFromSupabase, fetchPublicEvents } from '@/lib/events-api';

jest.mock('@/lib/api-auth', () => ({
  requireRole: jest.fn(),
}));

jest.mock('@/lib/events-api', () => ({
  fetchPublicEvents: jest.fn(),
  fetchEventFromSupabase: jest.fn(),
}));

jest.mock('@/lib/uploads-api', () => ({
  fetchUploadsByEventId: jest.fn(),
}));

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_ID = '33333333-3333-4333-8333-333333333333';
const CLAIM_ID = '44444444-4444-4444-8444-444444444444';

describe('admin, claims, and events/uploads security routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('PATCH /api/admin/users/[id]', () => {
    it('blocks an admin from demoting or suspending their own account', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: {},
        },
      });

      const req = new NextRequest(`http://localhost:3000/api/admin/users/${ADMIN_ID}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role: 'user' }),
      });

      const res = await adminUserPatch(req, { params: Promise.resolve({ id: ADMIN_ID }) });
      expect(res.status).toBe(400);
    });

    it('rejects invalid role and status values via Zod validation', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: {},
        },
      });

      const req = new NextRequest(`http://localhost:3000/api/admin/users/${OTHER_USER_ID}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role: 'superadmin' }),
      });

      const res = await adminUserPatch(req, {
        params: Promise.resolve({ id: OTHER_USER_ID }),
      });
      expect(res.status).toBe(400);
    });
  });

  describe('PATCH /api/claims/[id]', () => {
    it('rejects manual transition to paid status', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: ADMIN_ID },
          profile: { id: ADMIN_ID, role: 'admin', status: 'active', email: 'admin@test.com' },
          supabase: {},
        },
      });

      const req = new NextRequest(`http://localhost:3000/api/claims/${CLAIM_ID}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'paid' }),
      });

      const res = await claimPatch(req, { params: Promise.resolve({ id: CLAIM_ID }) });
      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/events/[id]/uploads', () => {
    it('rejects unauthenticated requests with 401', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: false,
        response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      });

      const req = new NextRequest(`http://localhost:3000/api/events/${EVENT_ID}/uploads`);
      const res = await eventUploadsGet(req, { params: Promise.resolve({ id: EVENT_ID }) });
      expect(res.status).toBe(401);
    });

    it('rejects organizers who do not own the event with 403', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: true,
        ctx: {
          user: { id: OTHER_USER_ID },
          profile: {
            id: OTHER_USER_ID,
            role: 'organizer',
            status: 'active',
            email: 'org@test.com',
          },
          supabase: {},
        },
      });

      (fetchEventFromSupabase as jest.Mock).mockResolvedValue({
        id: EVENT_ID,
        name: 'Private Event',
        organizerId: ADMIN_ID,
      });

      const req = new NextRequest(`http://localhost:3000/api/events/${EVENT_ID}/uploads`);
      const res = await eventUploadsGet(req, { params: Promise.resolve({ id: EVENT_ID }) });
      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/events', () => {
    it('returns only PublicEvent fields without budget, revenue, claims, qrScans, or organizerId', async () => {
      (fetchPublicEvents as jest.Mock).mockResolvedValue([
        {
          id: EVENT_ID,
          name: 'Public Concert',
          date: '2026-08-10',
          status: 'active',
          uploads: 12,
          qrCode: `/upload/${EVENT_ID}`,
          uploadExpiresAt: null,
          uploadMaxFilesTotal: 100,
          uploadLinksEnabled: true,
          uploadPasscodeRequired: false,
        },
      ]);

      const req = new NextRequest('http://localhost:3000/api/events');
      const res = await publicEventsGet(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(Array.isArray(data)).toBe(true);
      expect(data[0]).not.toHaveProperty('budget');
      expect(data[0]).not.toHaveProperty('revenue');
      expect(data[0]).not.toHaveProperty('claims');
      expect(data[0]).not.toHaveProperty('qrScans');
      expect(data[0]).not.toHaveProperty('organizerId');
    });
  });
});
