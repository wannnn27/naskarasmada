import { inflateRawSync } from 'node:zlib';
import PizZip from 'pizzip';
import { SaxesParser } from 'saxes';

const MAX_ENTRIES = 1000;
const MAX_UNCOMPRESSED = 20 * 1024 * 1024;
const ZIP_END = Buffer.from('PK\x05\x06');

export class DocxValidationError extends Error {}

// PizZip 3 menyimpan data terkompresi secara lazy. Periksa ukuran aktual dengan
// batas zlib sebelum asText() atau generate() boleh mengekstrak suatu entri.
interface CompressedEntry {
  compressionMethod: string;
  uncompressedSize: number;
  getCompressedContent(): Uint8Array;
}

function readEntry(file: unknown, remaining: number): Buffer {
  const data = (file as { _data: CompressedEntry })._data;
  if (
    !data ||
    !Number.isSafeInteger(data.uncompressedSize) ||
    data.uncompressedSize < 0 ||
    data.uncompressedSize > remaining
  ) {
    throw new DocxValidationError('isi DOCX terlalu besar atau ukuran tidak valid');
  }
  const compressed = data.getCompressedContent();
  let bytes: Buffer;
  if (data.compressionMethod === '\x08\x00') {
    bytes = inflateRawSync(compressed, { maxOutputLength: Math.max(1, data.uncompressedSize) });
  } else if (data.compressionMethod === '\x00\x00' && compressed.length === data.uncompressedSize) {
    bytes = Buffer.from(compressed);
  } else {
    throw new DocxValidationError('kompresi DOCX tidak valid');
  }
  if (bytes.length !== data.uncompressedSize)
    throw new DocxValidationError('ukuran DOCX tidak valid');
  return bytes;
}

function checkXml(name: string, bytes: Buffer): void {
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml) || xml.includes('\x00')) {
    throw new DocxValidationError('deklarasi XML tidak diizinkan');
  }
  if (!name.endsWith('.rels') && name !== '[content_types].xml') return;
  const parser = new SaxesParser();
  parser.on('opentag', ({ attributes }) => {
    const target = attributes.Target?.trim() ?? '';
    if (
      (attributes.TargetMode && attributes.TargetMode.trim().toLowerCase() !== 'internal') ||
      /^(?:[a-z][\w+.-]*:|\/\/|\\)/i.test(target)
    ) {
      throw new DocxValidationError('tautan eksternal pada DOCX tidak diizinkan');
    }
    if (/macroEnabled|vbaProject|activeX|oleObject/i.test(attributes.ContentType ?? '')) {
      throw new DocxValidationError('macro atau objek aktif tidak diizinkan');
    }
  });
  parser.write(xml).close();
}

export function openDocx(buffer: Buffer): PizZip {
  try {
    const end = buffer.lastIndexOf(ZIP_END);
    if (
      end < 0 ||
      end + 22 > buffer.length ||
      end + 22 + buffer.readUInt16LE(end + 20) !== buffer.length
    ) {
      throw new DocxValidationError('berkas DOCX tidak valid atau rusak');
    }
    const count = buffer.readUInt16LE(end + 10);
    if (count > MAX_ENTRIES) throw new DocxValidationError('jumlah entri DOCX melebihi batas aman');
    const zip = new PizZip(buffer);
    const names = Object.keys(zip.files);
    if (new Set(names.map((name) => name.toLowerCase())).size !== count) {
      throw new DocxValidationError('struktur DOCX memiliki entri duplikat');
    }
    if (!zip.files['word/document.xml'] || zip.files['word/document.xml'].dir) {
      throw new DocxValidationError('struktur DOCX tidak lengkap (word/document.xml tidak ada)');
    }
    if (!zip.files['[Content_Types].xml'])
      throw new DocxValidationError('tipe konten DOCX tidak ada');

    let remaining = MAX_UNCOMPRESSED;
    for (const name of names) {
      if (
        name.startsWith('/') ||
        /[\\:\0]/.test(name) ||
        name.split('/').some((part) => part === '.' || part === '..')
      ) {
        throw new DocxValidationError('path entri DOCX tidak valid');
      }
      const lower = name.toLowerCase();
      if (lower.includes('vbaproject') || /(^|\/)(embeddings|activex)\//.test(lower)) {
        throw new DocxValidationError('macro atau objek aktif tidak diizinkan');
      }
      const file = zip.files[name];
      if (file.dir) continue;
      const bytes = readEntry(file, remaining);
      remaining -= bytes.length;
      if (lower.endsWith('.xml') || lower.endsWith('.rels')) checkXml(lower, bytes);
    }
    return zip;
  } catch (error) {
    if (error instanceof DocxValidationError) throw error;
    throw new DocxValidationError('berkas DOCX tidak valid atau rusak');
  }
}
