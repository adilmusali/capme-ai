import { escapeHtml, sendClaimDownloadEmail } from '@/lib/email';

const CLAIM_ID = '11111111-1111-4111-8111-111111111111';

describe('lib/email', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('escapes HTML special characters safely', () => {
    expect(escapeHtml('<script>alert("x&y\'")</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&amp;y&#39;&quot;)&lt;/script&gt;'
    );
  });

  it('skips delivery gracefully when Resend is not configured', async () => {
    global.fetch = jest.fn();

    const result = await sendClaimDownloadEmail({
      claimId: CLAIM_ID,
      to: 'guest@example.com',
      eventName: 'Summer Gala',
      matchCount: 5,
      downloadUrl: `https://capme.ai/download/${CLAIM_ID}?token=abc`,
      expiresAt: '2027-01-07T00:00:00.000Z',
      env: { NODE_ENV: 'test' },
    });

    expect(result).toEqual({ sent: false, reason: 'provider_unconfigured' });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('sends an idempotent Resend request with escaped HTML and throws on HTTP errors', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'email_123' }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: async () => 'upstream error',
      });
    global.fetch = fetchMock as unknown as typeof fetch;

    const env: NodeJS.ProcessEnv = {
      NODE_ENV: 'test',
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'Capme AI <photos@capme.ai>',
      EMAIL_REPLY_TO: 'support@capme.ai',
    };

    const ok = await sendClaimDownloadEmail({
      claimId: CLAIM_ID,
      to: 'guest@example.com',
      eventName: 'Gala <VIP> & Co',
      matchCount: 3,
      downloadUrl: `https://capme.ai/download/${CLAIM_ID}?token=abc`,
      expiresAt: '2027-01-07T00:00:00.000Z',
      amountFormatted: '$4.31',
      env,
    });

    expect(ok).toEqual({ sent: true, id: 'email_123' });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer re_test_key',
          'Idempotency-Key': `claim-fulfillment:${CLAIM_ID}`,
        }),
      })
    );
    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sentBody.html).toContain('Gala &lt;VIP&gt; &amp; Co');
    expect(sentBody.reply_to).toBe('support@capme.ai');

    await expect(
      sendClaimDownloadEmail({
        claimId: CLAIM_ID,
        to: 'guest@example.com',
        eventName: 'Gala',
        matchCount: 3,
        downloadUrl: `https://capme.ai/download/${CLAIM_ID}?token=abc`,
        expiresAt: '2027-01-07T00:00:00.000Z',
        env,
      })
    ).rejects.toThrow(/status 500/);
  });
});
