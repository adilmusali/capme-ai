import { postGuestEventSingleFile } from '@/lib/guest-upload-file';

describe('postGuestEventSingleFile', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns ok when the server accepts the upload', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => [{ id: 'u1' }],
    });

    const file = new File(['x'], 'photo.jpg', { type: 'image/jpeg' });
    const result = await postGuestEventSingleFile('evt_test', file, {
      uploaderName: 'A',
      uploaderEmail: 'a@example.com',
    });

    expect(result).toEqual({ ok: true });
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/events/evt_test/uploads',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('returns policy error payload when the API responds with a policy code', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: 'Limit reached',
        code: 'upload_limit_reached',
      }),
    });

    const file = new File(['x'], 'photo.jpg', { type: 'image/jpeg' });
    const result = await postGuestEventSingleFile('evt_test', file, {});

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toBe('Limit reached');
      expect(result.policyError?.code).toBe('upload_limit_reached');
    }
  });
});
