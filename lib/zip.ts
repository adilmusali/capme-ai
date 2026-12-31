export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const MAX_ZIP32_ENTRIES = 65_535;
const MAX_ZIP32_OFFSET = 0xffff_fffe;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sanitizeEntryName(name: string, index: number): string {
  const cleaned = name
    .replace(/\\/g, '/')
    .split('/')
    .pop()
    ?.replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return cleaned && cleaned.length > 0 ? cleaned : `file-${index + 1}`;
}

/**
 * Builds a clean, collision-resistant filename for an archive entry (e.g. "summer-gala-001.jpg").
 */
export function buildFriendlyEntryName(eventName: string, index: number, ext: string): string {
  const slug = eventName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const cleanExt = ext.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin';
  const paddedIndex = String(index + 1).padStart(3, '0');
  return `${slug || 'capme-event'}-${paddedIndex}.${cleanExt}`;
}

/**
 * Incremental store-mode ZIP builder that emits local file headers and file data
 * on the fly while retaining only lightweight central-directory headers in memory.
 */
export class ZipArchiveBuilder {
  private readonly encoder = new TextEncoder();
  private readonly usedNames = new Map<string, number>();
  private readonly centralParts: Uint8Array[] = [];
  private offset = 0;
  private entryCount = 0;

  /**
   * Appends one entry and returns the local header + data chunks to write immediately.
   */
  addEntry(entry: ZipEntry): [Uint8Array, Uint8Array] {
    if (this.entryCount >= MAX_ZIP32_ENTRIES) {
      throw new Error('ZIP archive exceeds maximum entry count');
    }

    const baseName = sanitizeEntryName(entry.name, this.entryCount);
    const seen = this.usedNames.get(baseName) ?? 0;
    this.usedNames.set(baseName, seen + 1);
    const uniqueName = seen === 0 ? baseName : `${seen}-${baseName}`;

    const nameBytes = this.encoder.encode(uniqueName);
    const fileData = entry.data;
    const size = fileData.byteLength;
    const localHeaderLength = 30 + nameBytes.length;

    if (this.offset + localHeaderLength + size > MAX_ZIP32_OFFSET) {
      throw new Error('ZIP archive exceeds maximum supported size');
    }

    const checksum = crc32(fileData);

    const localHeader = new Uint8Array(localHeaderLength);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, 0, true); // store (no compression)
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, size, true);
    localView.setUint32(22, size, true);
    localView.setUint16(26, nameBytes.length, true);
    localView.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, size, true);
    centralView.setUint32(24, size, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, this.offset, true);
    centralHeader.set(nameBytes, 46);

    this.centralParts.push(centralHeader);
    this.offset += localHeaderLength + size;
    this.entryCount += 1;

    return [localHeader, fileData];
  }

  /**
   * Builds the central directory + end-of-central-directory footer chunks.
   */
  finalize(): Uint8Array[] {
    const centralDirSize = this.centralParts.reduce((sum, part) => sum + part.byteLength, 0);
    const endOfCentralDir = new Uint8Array(22);
    const eocdView = new DataView(endOfCentralDir.buffer);
    eocdView.setUint32(0, 0x06054b50, true);
    eocdView.setUint16(4, 0, true);
    eocdView.setUint16(6, 0, true);
    eocdView.setUint16(8, this.entryCount, true);
    eocdView.setUint16(10, this.entryCount, true);
    eocdView.setUint32(12, centralDirSize, true);
    eocdView.setUint32(16, this.offset, true);
    eocdView.setUint16(20, 0, true);

    return [...this.centralParts, endOfCentralDir];
  }
}

/**
 * Streams a store-mode ZIP archive incrementally from an iterable or async iterable of entries.
 */
export function createZipStream(
  entries: AsyncIterable<ZipEntry> | Iterable<ZipEntry>
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const builder = new ZipArchiveBuilder();
      try {
        for await (const entry of entries) {
          const [localHeader, fileData] = builder.addEntry(entry);
          controller.enqueue(localHeader);
          if (fileData.byteLength > 0) {
            controller.enqueue(fileData);
          }
        }
        for (const tailPart of builder.finalize()) {
          controller.enqueue(tailPart);
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });
}

/**
 * Packages binary entries into a standard uncompressed (store-mode) ZIP archive.
 */
export function createZipArchive(entries: readonly ZipEntry[]): Uint8Array {
  const builder = new ZipArchiveBuilder();
  const chunks: Uint8Array[] = [];

  for (const entry of entries) {
    const [localHeader, fileData] = builder.addEntry(entry);
    chunks.push(localHeader, fileData);
  }
  chunks.push(...builder.finalize());

  const totalLength = chunks.reduce((sum, part) => sum + part.byteLength, 0);
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of chunks) {
    output.set(part, cursor);
    cursor += part.byteLength;
  }
  return output;
}
