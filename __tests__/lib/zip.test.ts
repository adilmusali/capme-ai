import {
  buildFriendlyEntryName,
  createZipArchive,
  createZipStream,
  type ZipEntry,
} from '@/lib/zip';

async function readStreamToUint8Array(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

describe('lib/zip', () => {
  it('builds friendly, sanitized entry names', () => {
    expect(buildFriendlyEntryName('Summer Gala 2026!', 0, 'JPG')).toBe('summer-gala-2026-001.jpg');
    expect(buildFriendlyEntryName('   ', 11, '.mp4')).toBe('capme-event-012.mp4');
  });

  it('produces identical valid ZIP bytes from createZipArchive and createZipStream', async () => {
    const entries: ZipEntry[] = [
      { name: '../../evil/photo.jpg', data: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01]) },
      { name: 'photo.jpg', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x02, 0x03]) },
    ];

    const buffered = createZipArchive(entries);
    const streamed = await readStreamToUint8Array(createZipStream(entries));

    expect(Buffer.compare(Buffer.from(buffered), Buffer.from(streamed))).toBe(0);

    // Local file header magic: PK\x03\x04
    expect(buffered[0]).toBe(0x50);
    expect(buffered[1]).toBe(0x4b);
    expect(buffered[2]).toBe(0x03);
    expect(buffered[3]).toBe(0x04);

    // End of central directory magic: PK\x05\x06 (last 22 bytes)
    const eocdOffset = buffered.length - 22;
    expect(buffered[eocdOffset]).toBe(0x50);
    expect(buffered[eocdOffset + 1]).toBe(0x4b);
    expect(buffered[eocdOffset + 2]).toBe(0x05);
    expect(buffered[eocdOffset + 3]).toBe(0x06);

    const view = new DataView(buffered.buffer, buffered.byteOffset, buffered.byteLength);
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);
  });
});
