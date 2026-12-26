import { NextRequest, NextResponse } from 'next/server';
import { POST as createEventPost } from '@/app/api/events/route';
import { PATCH as updateEventPatch } from '@/app/api/events/[id]/route';
import { GET as organizerEventsGet } from '@/app/api/organizer/events/route';
import { GET as organizerClaimsGet } from '@/app/api/organizer/claims/route';
import { GET as organizerPaymentsGet } from '@/app/api/organizer/payments/route';
import { GET as uploadsGet } from '@/app/api/uploads/route';
import { requireRole } from '@/lib/api-auth';
import {
  fetchEventFromSupabase,
  fetchEventsByOrganizerId,
  insertEventIntoSupabase,
  setEventUploadPasscodeHash,
  updateEventInSupabase,
} from '@/lib/events-api';
import { fetchClaimsForOrganizer } from '@/lib/claims-api';
import { fetchPaymentsForOrganizer } from '@/lib/payments-api';
import { fetchUploadsByEventId, fetchUploadsForEventIds } from '@/lib/uploads-api';
import { createServiceRoleClient } from '@/lib/supabase/server';

jest.mock('@/lib/api-auth', () => ({
  requireRole: jest.fn(),
}));

jest.mock('@/lib/events-api', () => ({
  fetchPublicEvents: jest.fn(),
  insertEventIntoSupabase: jest.fn(),
  fetchEventFromSupabase: jest.fn(),
  fetchPublicEventById: jest.fn(),
  fetchEventsByOrganizerId: jest.fn(),
  updateEventInSupabase: jest.fn(),
  setEventUploadPasscodeHash: jest.fn(),
}));

jest.mock('@/lib/claims-api', () => ({
  fetchClaimsForOrganizer: jest.fn(),
}));

jest.mock('@/lib/payments-api', () => ({
  fetchPaymentsForOrganizer: jest.fn(),
}));

jest.mock('@/lib/uploads-api', () => ({
  fetchUploadsByEventId: jest.fn(),
  fetchUploadsForEventIds: jest.fn(),
}));

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG_ID = '22222222-2222-4222-8222-222222222222';
const EVENT_ID = '33333333-3333-4333-8333-333333333333';

function mockOrganizerAuth(userId = ORG_ID) {
  (requireRole as jest.Mock).mockResolvedValue({
    ok: true,
    ctx: {
      user: { id: userId },
      profile: { id: userId, role: 'organizer', status: 'active', email: 'org@test.com' },
      supabase: {},
    },
  });
}

describe('event mutations and organizer routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/events', () => {
    it('returns auth error when unauthenticated and 400 on invalid payload', async () => {
      (requireRole as jest.Mock).mockResolvedValue({
        ok: false,
        response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      });

      const unauthRes = await createEventPost(
        new NextRequest('http://localhost:3000/api/events', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Test', date: '2026-10-01' }),
        })
      );
      expect(unauthRes.status).toBe(401);

      mockOrganizerAuth();
      const badRes = await createEventPost(
        new NextRequest('http://localhost:3000/api/events', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: '' }),
        })
      );
      expect(badRes.status).toBe(400);
    });

    it('creates an event for an active organizer and returns 201', async () => {
      mockOrganizerAuth();
      (insertEventIntoSupabase as jest.Mock).mockResolvedValue({
        id: EVENT_ID,
        name: 'Autumn Festival',
        date: '2026-10-15',
        status: 'active',
        organizerId: ORG_ID,
      });

      const res = await createEventPost(
        new NextRequest('http://localhost:3000/api/events', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            name: 'Autumn Festival',
            date: '2026-10-15',
            status: 'active',
          }),
        })
      );
      const body = await res.json();

      expect(res.status).toBe(201);
      expect(body.id).toBe(EVENT_ID);
      expect(insertEventIntoSupabase).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Autumn Festival', organizerId: ORG_ID }),
        {}
      );
    });
  });

  describe('PATCH /api/events/[id]', () => {
    it('blocks organizers from editing another organizer event with 403', async () => {
      mockOrganizerAuth(OTHER_ORG_ID);
      (fetchEventFromSupabase as jest.Mock).mockResolvedValue({
        id: EVENT_ID,
        organizerId: ORG_ID,
      });

      const res = await updateEventPatch(
        new NextRequest(`http://localhost:3000/api/events/${EVENT_ID}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Hijacked' }),
        }),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );
      expect(res.status).toBe(403);
    });

    it('updates event fields and saves hashed upload passcode for the owner', async () => {
      mockOrganizerAuth(ORG_ID);
      (createServiceRoleClient as jest.Mock).mockReturnValue({});
      (fetchEventFromSupabase as jest.Mock)
        .mockResolvedValueOnce({ id: EVENT_ID, organizerId: ORG_ID, name: 'Old' })
        .mockResolvedValueOnce({
          id: EVENT_ID,
          organizerId: ORG_ID,
          name: 'Updated Gala',
          uploadPasscodeRequired: true,
        });
      (updateEventInSupabase as jest.Mock).mockResolvedValue({ id: EVENT_ID });
      (setEventUploadPasscodeHash as jest.Mock).mockResolvedValue(true);

      const res = await updateEventPatch(
        new NextRequest(`http://localhost:3000/api/events/${EVENT_ID}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Updated Gala', uploadPasscode: 'secret-pass' }),
        }),
        { params: Promise.resolve({ id: EVENT_ID }) }
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.name).toBe('Updated Gala');
      expect(setEventUploadPasscodeHash).toHaveBeenCalledWith(
        EVENT_ID,
        expect.stringMatching(/^\$2[aby]\$/),
        {}
      );
    });
  });

  describe('organizer read routes and GET /api/uploads', () => {
    it('returns organizer events, claims, and payments while validating query UUIDs', async () => {
      mockOrganizerAuth(ORG_ID);
      (fetchEventsByOrganizerId as jest.Mock).mockResolvedValue([{ id: EVENT_ID }]);
      (fetchClaimsForOrganizer as jest.Mock).mockResolvedValue([{ id: 'claim-1' }]);
      (fetchPaymentsForOrganizer as jest.Mock).mockResolvedValue([{ id: 'pay-1' }]);

      const eventsRes = await organizerEventsGet(
        new NextRequest('http://localhost:3000/api/organizer/events?limit=10&offset=0')
      );
      expect(eventsRes.status).toBe(200);
      expect(await eventsRes.json()).toEqual([{ id: EVENT_ID }]);

      const badClaimRes = await organizerClaimsGet(
        new NextRequest('http://localhost:3000/api/organizer/claims?eventId=not-a-uuid')
      );
      expect(badClaimRes.status).toBe(400);

      const claimsRes = await organizerClaimsGet(
        new NextRequest(`http://localhost:3000/api/organizer/claims?eventId=${EVENT_ID}`)
      );
      expect(claimsRes.status).toBe(200);

      const paymentsRes = await organizerPaymentsGet(
        new NextRequest(`http://localhost:3000/api/organizer/payments?eventId=${EVENT_ID}`)
      );
      expect(paymentsRes.status).toBe(200);
    });

    it('validates eventId / eventIds params on GET /api/uploads', async () => {
      mockOrganizerAuth(ORG_ID);
      (fetchUploadsByEventId as jest.Mock).mockResolvedValue([{ id: 'u1' }]);
      (fetchUploadsForEventIds as jest.Mock).mockResolvedValue([{ id: 'u1' }, { id: 'u2' }]);

      const missingRes = await uploadsGet(new NextRequest('http://localhost:3000/api/uploads'));
      expect(missingRes.status).toBe(400);

      const badRes = await uploadsGet(
        new NextRequest('http://localhost:3000/api/uploads?eventId=bad')
      );
      expect(badRes.status).toBe(400);

      const singleRes = await uploadsGet(
        new NextRequest(`http://localhost:3000/api/uploads?eventId=${EVENT_ID}`)
      );
      expect(singleRes.status).toBe(200);

      const multiRes = await uploadsGet(
        new NextRequest(`http://localhost:3000/api/uploads?eventIds=${EVENT_ID}`)
      );
      expect(multiRes.status).toBe(200);
      expect(await multiRes.json()).toHaveLength(2);
    });
  });
});
