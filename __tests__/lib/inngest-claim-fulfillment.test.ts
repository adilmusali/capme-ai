import {
  buildAndStoreClaimArchive,
  invalidateClaimArchive,
} from '@/lib/claim-fulfillment';
import { sendClaimDownloadEmail } from '@/lib/email';
import {
  handleCleanupExpiredClaimArchives,
  handleFulfillPaidClaim,
} from '@/lib/inngest/functions/claim-fulfillment';
import { createServiceRoleClient } from '@/lib/supabase/server';

jest.mock('@/lib/supabase/server', () => ({
  createServiceRoleClient: jest.fn(),
}));

jest.mock('@/lib/claim-fulfillment', () => ({
  ...jest.requireActual('@/lib/claim-fulfillment'),
  buildAndStoreClaimArchive: jest.fn(),
  invalidateClaimArchive: jest.fn(),
}));

jest.mock('@/lib/email', () => ({
  sendClaimDownloadEmail: jest.fn(),
}));

const CLAIM_ID = '11111111-1111-4111-8111-111111111111';
const EVENT_ID = '22222222-2222-4222-8222-222222222222';
const NONCE = '33333333-3333-4333-8333-333333333333';

function createStepRunner() {
  return {
    run: async <T,>(_id: string, fn: () => Promise<T> | T): Promise<T> => fn(),
  };
}

describe('Inngest claim fulfillment workers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('skips refunded or unpaid claims without building archives or sending emails', async () => {
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: CLAIM_ID, event_id: EVENT_ID, payment_status: 'refunded' },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });

    const result = await handleFulfillPaidClaim({
      event: { data: { claimId: CLAIM_ID, eventId: EVENT_ID } },
      step: createStepRunner(),
    });

    expect(result).toEqual({ status: 'skipped', reason: 'not_paid' });
    expect(buildAndStoreClaimArchive).not.toHaveBeenCalled();
    expect(sendClaimDownloadEmail).not.toHaveBeenCalled();
  });

  it('builds archive, sends receipt email once, and records fulfillment_email_sent_at', async () => {
    const emailSentUpdateEq = jest.fn().mockResolvedValue({ error: null });
    const emailSentUpdate = jest.fn().mockReturnValue({ eq: emailSentUpdateEq });

    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn((table: string) => {
        if (table === 'events') {
          return {
            select: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: { name: 'Winter Gala' },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              eq: jest.fn().mockReturnValue({
                maybeSingle: jest.fn().mockResolvedValue({
                  data: {
                    id: CLAIM_ID,
                    event_id: EVENT_ID,
                    user_email: 'guest@example.com',
                    matched_media_ids: ['a', 'b'],
                    payment_status: 'paid',
                    download_token_nonce: NONCE,
                    download_expires_at: '2027-01-07T00:00:00.000Z',
                    archive_path: null,
                    archive_status: 'none',
                    fulfillment_email_sent_at: null,
                  },
                  error: null,
                }),
              }),
            }),
          }),
          update: emailSentUpdate,
        };
      }),
    });

    (buildAndStoreClaimArchive as jest.Mock).mockResolvedValue({
      archivePath: `${CLAIM_ID}/archive.zip`,
      archiveSizeBytes: 1024,
      fileCount: 2,
    });
    (sendClaimDownloadEmail as jest.Mock).mockResolvedValue({ sent: true, id: 'em_1' });

    const result = await handleFulfillPaidClaim({
      event: { data: { claimId: CLAIM_ID, eventId: EVENT_ID } },
      step: createStepRunner(),
    });

    expect(result).toEqual({ status: 'fulfilled', emailSent: true });
    expect(buildAndStoreClaimArchive).toHaveBeenCalledTimes(1);
    expect(sendClaimDownloadEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        claimId: CLAIM_ID,
        to: 'guest@example.com',
        eventName: 'Winter Gala',
        matchCount: 2,
      })
    );
    expect(emailSentUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ fulfillment_email_sent_at: expect.any(String) })
    );
  });

  it('purges expired cached archives in the daily cleanup cron', async () => {
    (createServiceRoleClient as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          not: jest.fn().mockReturnValue({
            lt: jest.fn().mockReturnValue({
              limit: jest.fn().mockResolvedValue({
                data: [{ id: CLAIM_ID, archive_path: `${CLAIM_ID}/archive.zip` }],
                error: null,
              }),
            }),
          }),
        }),
      }),
    });

    const result = await handleCleanupExpiredClaimArchives({ step: createStepRunner() });
    expect(result).toEqual({ cleaned: 1 });
    expect(invalidateClaimArchive).toHaveBeenCalledWith(
      CLAIM_ID,
      `${CLAIM_ID}/archive.zip`,
      expect.anything()
    );
  });
});
