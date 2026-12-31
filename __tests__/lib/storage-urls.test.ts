import type { SupabaseClient } from '@supabase/supabase-js';
import {
  CLAIM_ARCHIVES_BUCKET,
  EVENT_PREVIEWS_BUCKET,
  EVENT_UPLOADS_BUCKET,
} from '@/lib/storage-buckets';
import {
  resolveUploadStoragePath,
  signClaimArchiveDownloadUrl,
  signOriginalDownloadUrl,
  signOriginalUploadUrls,
  signWatermarkedPreviewUrls,
} from '@/lib/storage-urls';
import type { Database } from '@/lib/supabase';

describe('lib/storage-urls', () => {
  it('resolves explicit storage_path first and falls back safely to legacy file_url', () => {
    expect(
      resolveUploadStoragePath({
        storage_path: 'event-1/photo.jpg',
        file_url: 'https://proj.supabase.co/storage/v1/object/public/event-uploads/other/old.jpg',
      })
    ).toBe('event-1/photo.jpg');

    expect(
      resolveUploadStoragePath({
        storage_path: null,
        file_url:
          'https://proj.supabase.co/storage/v1/object/public/event-uploads/event-1/photo.jpg',
      })
    ).toBe('event-1/photo.jpg');

    expect(
      resolveUploadStoragePath({
        storage_path: '../escape.jpg',
        file_url: 'https://cdn.example.com/other-bucket/photo.jpg',
      })
    ).toBeNull();
  });

  it('batch-signs URLs strictly against the designated bucket', async () => {
    const createSignedUrls = jest.fn(async (paths: string[]) => ({
      data: paths.map((path) => ({ path, signedUrl: `https://signed.test/${path}`, error: null })),
      error: null,
    }));
    const fromMock = jest.fn(() => ({ createSignedUrls }));
    const mockClient = { storage: { from: fromMock } } as unknown as SupabaseClient<Database>;

    const previewMap = await signWatermarkedPreviewUrls(
      ['ev/a.webp', 'ev/a.webp', '  ', 'ev/b.webp'],
      900,
      mockClient
    );
    expect(fromMock).toHaveBeenCalledWith(EVENT_PREVIEWS_BUCKET);
    expect(createSignedUrls).toHaveBeenCalledWith(['ev/a.webp', 'ev/b.webp'], 900);
    expect(previewMap.get('ev/a.webp')).toBe('https://signed.test/ev/a.webp');
    expect(previewMap.get('ev/b.webp')).toBe('https://signed.test/ev/b.webp');

    const origMap = await signOriginalUploadUrls(['ev/orig.jpg'], 3600, mockClient);
    expect(fromMock).toHaveBeenCalledWith(EVENT_UPLOADS_BUCKET);
    expect(origMap.get('ev/orig.jpg')).toBe('https://signed.test/ev/orig.jpg');
  });

  it('signs single download URLs with Content-Disposition attachment filename', async () => {
    const createSignedUrl = jest.fn(async (path: string) => ({
      data: { signedUrl: `https://download.test/${path}` },
      error: null,
    }));
    const fromMock = jest.fn(() => ({ createSignedUrl }));
    const mockClient = { storage: { from: fromMock } } as unknown as SupabaseClient<Database>;

    const origUrl = await signOriginalDownloadUrl('ev/1.jpg', '1.jpg', 120, mockClient);
    expect(fromMock).toHaveBeenCalledWith(EVENT_UPLOADS_BUCKET);
    expect(createSignedUrl).toHaveBeenCalledWith('ev/1.jpg', 120, { download: '1.jpg' });
    expect(origUrl).toBe('https://download.test/ev/1.jpg');

    const zipUrl = await signClaimArchiveDownloadUrl(
      'claim-1/archive.zip',
      'capme-photos.zip',
      300,
      mockClient
    );
    expect(fromMock).toHaveBeenCalledWith(CLAIM_ARCHIVES_BUCKET);
    expect(createSignedUrl).toHaveBeenCalledWith('claim-1/archive.zip', 300, {
      download: 'capme-photos.zip',
    });
    expect(zipUrl).toBe('https://download.test/claim-1/archive.zip');
  });
});
