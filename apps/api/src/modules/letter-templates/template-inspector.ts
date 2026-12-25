import { openDocx } from './docx-archive';
export { DocxValidationError, openDocx } from './docx-archive';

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

export interface TemplateInspection {
  variables: string[];
  personFields: string[];
  loops: string[];
  conditions: string[];
  hasJinjaControlTags: boolean;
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
    const tagRe = /\{\{([^{}]*)\}\}/g;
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

      const fieldName = raw.split('|')[0].trim().split(/\s+/)[0];
      if (!/^[a-z][a-z0-9_]*$/.test(fieldName)) continue;
      if (peopleDepth > 0) {
        personFields.add(fieldName);
      } else {
        variables.add(fieldName);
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
