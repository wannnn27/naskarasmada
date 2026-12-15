import PizZip from 'pizzip';

export const PERSON_FIELDS = new Set([
  'nama',
  'nip',
  'jabatan',
  'golongan',
  'ttl',
  'status_pegawai',
  'tmt_golongan',
  'kedudukan',
  'nis',
  'nisn',
  'kelas',
  'jk',
  'agama',
  'mapel_pilihan',
  'index',
  'index0',
  'revindex',
  'revindex0',
]);

const DOCUMENT_PART_RE = /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/;
const MAX_ENTRIES = 1000;
const MAX_UNCOMPRESSED = 20 * 1024 * 1024;

export interface TemplateInspection {
  variables: string[];
  personFields: string[];
  loops: string[];
  conditions: string[];
  hasJinjaControlTags: boolean;
}

export interface DocxStructureIssue {
  field: 'template_file';
  message: string;
}

export class DocxValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocxValidationError';
  }
}

export function openDocx(buffer: Buffer): PizZip {
  if (!buffer || buffer.length === 0) {
    throw new DocxValidationError('file DOCX wajib dipilih');
  }
  let zip: PizZip;
  try {
    zip = new PizZip(buffer);
  } catch {
    throw new DocxValidationError('berkas DOCX tidak valid atau rusak');
  }

  const names = Object.keys(zip.files);
  if (names.length > MAX_ENTRIES) {
    throw new DocxValidationError('jumlah entri DOCX melebihi batas aman');
  }
  if (!names.includes('word/document.xml')) {
    throw new DocxValidationError('struktur DOCX tidak lengkap (word/document.xml tidak ada)');
  }
  if (new Set(names).size !== names.length) {
    throw new DocxValidationError('struktur DOCX memiliki entri duplikat');
  }

  let totalSize = 0;
  for (const name of names) {
    const file = zip.files[name];
    if (!file) continue;
    totalSize += (file as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
    const normalized = name.replace(/\\/g, '/');
    if (name.includes('\\') || normalized.startsWith('/') || normalized.split('/').includes('..')) {
      throw new DocxValidationError('path entri DOCX tidak valid');
    }
    const lower = name.toLowerCase();
    if (
      lower.includes('vbaproject') ||
      lower.startsWith('word/embeddings/') ||
      lower.startsWith('word/activex/')
    ) {
      throw new DocxValidationError('macro atau objek aktif tidak diizinkan');
    }
  }
  if (totalSize > MAX_UNCOMPRESSED) {
    throw new DocxValidationError('isi DOCX terlalu besar setelah diekstrak');
  }

  for (const name of names) {
    if (!name.toLowerCase().endsWith('.rels')) continue;
    const file = zip.files[name];
    if (!file || file.dir) continue;
    const xml = file.asText();
    if (/TargetMode\s*=\s*"External"/i.test(xml)) {
      throw new DocxValidationError('tautan eksternal pada DOCX tidak diizinkan');
    }
  }

  return zip;
}

/**
 * Ekstrak variabel template dari DOCX. Tag di dalam blok `{#people}` dicatat
 * sebagai field personel, bukan field kustom, sehingga form tidak meminta
 * input yang seharusnya berasal dari master data.
 */
export function inspectTemplate(buffer: Buffer): TemplateInspection {
  const zip = openDocx(buffer);
  const variables = new Set<string>();
  const personFields = new Set<string>();
  const loops = new Set<string>();
  const conditions = new Set<string>();
  let hasJinjaControlTags = false;

  for (const name of Object.keys(zip.files)) {
    if (!DOCUMENT_PART_RE.test(name)) continue;
    const file = zip.files[name];
    if (!file || file.dir) continue;
    const xml = file.asText();
    if (/\{%/.test(xml)) hasJinjaControlTags = true;

    let peopleDepth = 0;
    const tagRe = /\{\{\s*([^{}]*?)\s*\}\}/g;
    let match: RegExpExecArray | null;
    while ((match = tagRe.exec(xml)) !== null) {
      const raw = match[1].trim();
      if (!raw) continue;

      if (raw.startsWith('#')) {
        const target = raw.slice(1).trim().split(/\s+/)[0];
        if (!target) continue;
        loops.add(target);
        if (target === 'people' || target === 'students') {
          peopleDepth += 1;
        } else {
          conditions.add(target);
        }
        continue;
      }
      if (raw.startsWith('/')) {
        const target = raw.slice(1).trim().split(/\s+/)[0];
        if (target === 'people' || target === 'students') {
          peopleDepth = Math.max(0, peopleDepth - 1);
        }
        continue;
      }
      if (raw.startsWith('^')) {
        conditions.add(raw.slice(1).trim().split(/\s+/)[0]);
        continue;
      }

      const name_ = raw.split('|')[0].trim().split(/\s+/)[0];
      if (!/^[a-z][a-z0-9_]*$/.test(name_)) continue;
      if (peopleDepth > 0) {
        personFields.add(name_);
      } else {
        variables.add(name_);
      }
    }
  }

  return {
    variables: [...variables].sort(),
    personFields: [...personFields].sort(),
    loops: [...loops].sort(),
    conditions: [...conditions].sort(),
    hasJinjaControlTags,
  };
}
